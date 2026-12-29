import { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type {
  ActivityDayCell, CalendarEvent, ClassroomItem, FocusTimerState, ProjectSummary, Subtask,
  CostLedgerSummary,
  CostRecord,
  HabitItem,
  SeedContext,
  StudySession,
  Task,
  WinEntry,
} from '../src/types/domain';
import { getProject, PROJECTS } from '../src/lib/categories';
import { previewClassroom } from './classroom';
import { normalizeCategory } from './ics';
import { ymdWeekday, addDaysYmd, nowPhnomPenhIso, todayPhnomPenh } from './time';
import { HttpError, syncVaultInboxToDb } from './vault-sync';

export type Body = Record<string, unknown>;

// Keep old Vault captures from returning on sync without retaining deleted task text.
const captureKey = (title: string) => 'inbox:' + createHash('sha256').update(title).digest('hex');

export function latestInterruption(tasks: Task[], today: string) {
  return tasks
    .filter((t) => t.status !== 'done' && t.interruptedAt &&
      (t.isFocus || !t.plannedDate || t.plannedDate <= today))
    .sort((a, b) => b.interruptedAt!.localeCompare(a.interruptedAt!))[0] ?? null;
}

export function string(value: unknown, required = false, max = 50000): string {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || (required && !value.trim()) || value.trim().length > max)
    throw new HttpError(400, 'Invalid or missing text field');
  return value.trim();
}
function url(value: unknown) {
  const s = string(value, false, 4096);
  if (!s) return null;
  if (!/^https?:\/\/[^\s]+$/i.test(s) || !URL.canParse(s))
    throw new HttpError(400, 'Expected an HTTP or HTTPS URL');
  return s;
}
function date(value: unknown) {
  return value === null || value === undefined || value === ''
    ? null
    : addDaysYmd(string(value, true), 0);
}
function project(value: unknown) {
  const slug = string(value) || null;
  if (slug && !getProject(slug)) throw new HttpError(400, 'Unknown project');
  return slug;
}
function oneLine(value: unknown) {
  const title = string(value, true, 240);
  if (/[\r\n]/.test(title)) throw new HttpError(400, 'Expected one line');
  return title;
}
function fields(b: Body) {
  const title = oneLine(b.title);
  const tags = b.tags === undefined ? [] : b.tags;
  if (!Array.isArray(tags)) throw new HttpError(400, 'Expected tags array');
  return {
    title,
    sourceUrl: url(b.sourceUrl),
    projectSlug: project(b.projectSlug),
    tags: tags.map((t) => string(t, true)),
    deadlineDate: date(b.deadlineDate),
    nextStep: string(b.nextStep),
  };
}
export function provider() {
  return process.env.OPENAI_API_KEY ? 'openai' : process.env.GEMINI_API_KEY ? 'gemini' : 'local';
}
const selectTask = `SELECT id,title,source_url sourceUrl,project_slug projectSlug,tags,status,planned_date plannedDate,
 deadline_date deadlineDate,next_step nextStep,is_focus isFocus,resume_note resumeNote,interrupted_at interruptedAt,
 completed_at completedAt,created_at createdAt,subtasks FROM tasks`;
type Row = Omit<Task, 'isFocus' | 'tags' | 'subtasks' | 'plannedEarlier'> & { subtasks: string; isFocus: number; tags: string };
function task(row: Row): Task {
  return { ...row, subtasks: JSON.parse(row.subtasks),
    plannedEarlier: row.status === 'planned' && !!row.plannedDate && row.plannedDate < todayPhnomPenh(),
    isFocus: !!row.isFocus, tags: JSON.parse(row.tags) };
}
export function openDb(dbPath: string, seedPath: string, vaultDir: string) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath, { create: true, strict: true });
  db.exec(`PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,title TEXT NOT NULL,source_url TEXT,project_slug TEXT,
      tags TEXT,status TEXT,planned_date TEXT,deadline_date TEXT,next_step TEXT,is_focus INTEGER,resume_note TEXT,
      interrupted_at TEXT,completed_at TEXT,created_at TEXT,subtasks TEXT NOT NULL DEFAULT '[]');
    CREATE TABLE IF NOT EXISTS custom_events(id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS classroom_items(id TEXT PRIMARY KEY,hash TEXT UNIQUE NOT NULL,data TEXT NOT NULL,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS single_focus ON tasks(is_focus) WHERE is_focus=1;
    CREATE TABLE IF NOT EXISTS study_sessions(id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS habits(id TEXT PRIMARY KEY,title TEXT NOT NULL,area TEXT,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS habit_completions(habit_id TEXT NOT NULL,ymd TEXT NOT NULL,completed_at TEXT NOT NULL,
      PRIMARY KEY(habit_id,ymd),FOREIGN KEY(habit_id) REFERENCES habits(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS reflections(ymd TEXT PRIMARY KEY,content TEXT NOT NULL,updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS wins(id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS calendar_imports(ics TEXT,created_at TEXT);
    CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE IF NOT EXISTS cost_ledger(id TEXT PRIMARY KEY,mode TEXT,provider TEXT,model TEXT,
      inputTokens INTEGER,outputTokens INTEGER,costUsd REAL,createdAt TEXT);
    CREATE TRIGGER IF NOT EXISTS immutable_update BEFORE UPDATE ON cost_ledger BEGIN SELECT RAISE(ABORT,'Immutable ledger'); END;
    CREATE TRIGGER IF NOT EXISTS immutable_delete BEFORE DELETE ON cost_ledger BEGIN SELECT RAISE(ABORT,'Immutable ledger'); END;`);
  if (!db.query("SELECT 1 FROM pragma_table_info('tasks') WHERE name='subtasks'").get())
    db.run("ALTER TABLE tasks ADD COLUMN subtasks TEXT NOT NULL DEFAULT '[]'");
  db.run("INSERT OR IGNORE INTO meta VALUES('epoch_date',?)", [todayPhnomPenh()]);
  const epochDate = () => db.query<{ value: string }, []>("SELECT value FROM meta WHERE key='epoch_date'").get()!.value;
  const seed: Partial<SeedContext> = existsSync(seedPath)
    ? JSON.parse(readFileSync(seedPath, 'utf8'))
    : {};
  function insert(t: Omit<Task, 'subtasks' | 'plannedEarlier'>) {
    db.run('INSERT INTO tasks(id,title,source_url,project_slug,tags,status,planned_date,deadline_date,next_step,is_focus,resume_note,interrupted_at,completed_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [
      t.id,
      t.title,
      t.sourceUrl,
      t.projectSlug,
      JSON.stringify(t.tags),
      t.status,
      t.plannedDate,
      t.deadlineDate,
      t.nextStep,
      +t.isFocus,
      t.resumeNote,
      t.interruptedAt,
      t.completedAt,
      t.createdAt,
    ]);
    return getTask(t.id);
  }
  if (existsSync(seedPath))
    db.transaction(() => {
      if (db.query("SELECT 1 FROM meta WHERE key='seeded_v1'").get()) return;
      const focused = db.query('SELECT 1 FROM tasks WHERE is_focus=1').get();
      for (const t of seed.tasks ?? [])
        insert({
          ...t,
          ...fields(t),
          createdAt: t.createdAt ?? nowPhnomPenhIso(),
          completedAt: t.completedAt ?? null,
          interruptedAt: t.interruptedAt ?? null,
          isFocus: t.isFocus && !focused,
          plannedDate: t.isFocus ? todayPhnomPenh() : t.plannedDate,
        });
      for (const w of seed.wins ?? []) db.run('INSERT INTO wins VALUES(?,?)', [w.id, JSON.stringify(w)]);
      db.run("INSERT INTO meta VALUES('seeded_v1','1')");
    })();
  function getTask(id: string) {
    const row = db.query<Row, [string]>(selectTask + ' WHERE id=?').get(id);
    if (!row) throw new HttpError(404, 'Task not found');
    return task(row);
  }
  const tasks = () =>
    db
      .query<Row, []>(selectTask + ' ORDER BY rowid DESC')
      .all()
      .map(task);
  const createTask = db.transaction((b: Body) => {
    if (b.isFocus !== undefined && typeof b.isFocus !== 'boolean')
      throw new HttpError(400, 'Invalid focus flag');
    const isFocus = b.isFocus === true;
    const plannedDate = date(b.plannedDate) ?? (isFocus ? todayPhnomPenh() : null);
    if (isFocus) db.run('UPDATE tasks SET is_focus=0 WHERE is_focus=1');
    return insert({
      ...fields(b),
      id: crypto.randomUUID(),
      status: plannedDate ? 'planned' : 'inbox',
      plannedDate,
      isFocus,
      resumeNote: null,
      interruptedAt: null,
      completedAt: null,
      createdAt: nowPhnomPenhIso(),
    });
  });
  function rememberCapture(title: string) {
    db.run('INSERT OR IGNORE INTO meta(key) VALUES(?)', [captureKey(title)]);
  }
  const deleteTask = db.transaction((id: string) => {
    rememberCapture(getTask(id).title);
    db.run('DELETE FROM tasks WHERE id=?', [id]);
    return { ok: true };
  });
  const updateTask = db.transaction((id: string, b: Body) => {
    const original = getTask(id);
    // A retired project handle must not prevent edits to unrelated fields.
    const t = fields({ ...original, projectSlug: null, ...b });
    if (t.title !== original.title) rememberCapture(original.title);
    const columns = {
      title: 'title',
      sourceUrl: 'source_url',
      projectSlug: 'project_slug',
      tags: 'tags',
      deadlineDate: 'deadline_date',
      nextStep: 'next_step',
    };
    const keys = (Object.keys(columns) as (keyof typeof columns)[]).filter((key) =>
      Object.hasOwn(b, key),
    );
    if (keys.length) {
      const assignments = keys.map((key) => columns[key] + '=?');
      const values = keys.map((key) => (key === 'tags' ? JSON.stringify(t.tags) : t[key]));
      db.run('UPDATE tasks SET ' + assignments.join(',') + ' WHERE id=?', [...values, id]);
    }
    return getTask(id);
  });
  function active(id: string) {
    const t = getTask(id);
    if (t.status === 'done') throw new HttpError(400, 'Reopen this task first');
    return t;
  }
  const scheduleTask = db.transaction((id: string, b: Body) => {
    const t = active(id);
    if (!('plannedDate' in b) || ('isFocus' in b && typeof b.isFocus !== 'boolean'))
      throw new HttpError(400, 'Invalid schedule');
    const planned = date(b.plannedDate);
    if (!planned && b.isFocus === true) throw new HttpError(400, 'Cannot focus an unscheduled task');
    const nextFocus = planned ? Number(b.isFocus ?? (t.isFocus && planned <= todayPhnomPenh())) : 0;
    if (b.isFocus) db.run('UPDATE tasks SET is_focus=0 WHERE is_focus=1');
    db.run('UPDATE tasks SET planned_date=?,status=?,is_focus=? WHERE id=?', [
      planned,
      planned ? 'planned' : 'inbox',
      nextFocus,
      id,
    ]);
    return getTask(id);
  });
  const setFocusTask = (id: string) =>
    scheduleTask(id, { plannedDate: active(id).plannedDate ?? todayPhnomPenh(), isFocus: true });
  function interruptTask(id: string, note: unknown) {
    active(id);
    if (typeof note !== 'string' || note.length > 220 || /[\r\n]/.test(note))
      throw new HttpError(400, 'Use one line of up to 220 characters');
    const resume = string(note, true, 220);
    db.run('UPDATE tasks SET resume_note=?,interrupted_at=? WHERE id=?', [
      resume,
      nowPhnomPenhIso(),
      id,
    ]);
    return getTask(id);
  }
  const resumeTask = db.transaction((id: string, clearNote = false) => {
    setFocusTask(id);
    db.run(
      'UPDATE tasks SET interrupted_at=NULL,resume_note=CASE WHEN ? THEN NULL ELSE resume_note END WHERE id=?',
      [+clearNote, id],
    );
    return getTask(id);
  });
  function completeTask(id: string) {
    db.run(
      "UPDATE tasks SET status='done',is_focus=0,completed_at=?,interrupted_at=NULL WHERE id=? AND status!='done'",
      [nowPhnomPenhIso(), id],
    );
    return getTask(id);
  }
  function reopenTask(id: string, plannedDate?: unknown) {
    if (getTask(id).status !== 'done') throw new HttpError(409, 'This task is already open');
    const planned = date(plannedDate);
    db.run('UPDATE tasks SET status=?,planned_date=?,completed_at=NULL WHERE id=?', [
      planned ? 'planned' : 'inbox',
      planned,
      id,
    ]);
    return getTask(id);
  }
  const sync = db.transaction(() => {
    const titles = new Set(db.query<{ title: string }, []>('SELECT title FROM tasks').all().map((t) => t.title));
    const skipped = db.query('SELECT 1 FROM meta WHERE key=?');
    const known = (title: string) => titles.has(title) || !!skipped.get(captureKey(title));
    return syncVaultInboxToDb(vaultDir, known).map((b) => createTask(b));
  });
  const study = db.transaction((b: Body) => {
    if (
      typeof b.confidence !== 'number' ||
      !Number.isInteger(b.confidence) ||
      b.confidence < 1 ||
      b.confidence > 5
    )
      throw new HttpError(400, 'Confidence must be 1–5');
    const s: StudySession = {
      id: crypto.randomUUID(),
      createdAt: nowPhnomPenhIso(),
      courseCode: string(b.courseCode, true),
      topic: string(b.topic, true),
      videoUrl: url(b.videoUrl),
      predict: string(b.predict),
      triedCode: string(b.triedCode),
      happened: string(b.happened),
      explainNoHint: string(b.explainNoHint),
      confidence: b.confidence as StudySession['confidence'],
      vaultPath: '',
    };
    db.run('INSERT INTO study_sessions VALUES(?,?)', [s.id, JSON.stringify(s)]);
    return s;
  });
  const win = db.transaction((b: Body) => {
    const w: WinEntry = {
      id: crypto.randomUUID(),
      createdAt: nowPhnomPenhIso(),
      title: string(b.title, true),
      category: string(b.category),
      shipped: string(b.shipped),
      independentSkill: string(b.independentSkill),
      doLessNextWeek: string(b.doLessNextWeek),
      proofUrl: url(b.proofUrl),
      periodLabel: string(b.periodLabel),
    };
    db.run('INSERT INTO wins VALUES(?,?)', [w.id, JSON.stringify(w)]);
    return w;
  });
  const entries = <T>(table: 'study_sessions' | 'wins' | 'custom_events'): T[] =>
    db
      .query<{ data: string }, []>('SELECT data FROM ' + table + ' ORDER BY rowid DESC')
      .all()
      .map((r) => JSON.parse(r.data));
  function recordCost(c: Omit<CostRecord, 'id' | 'createdAt'>) {
    if (![c.inputTokens, c.outputTokens, c.costUsd].every((n) => Number.isFinite(n) && n >= 0))
      throw new Error('Invalid usage');
    db.run('INSERT INTO cost_ledger VALUES(?,?,?,?,?,?,?,?)', [
      crypto.randomUUID(),
      c.mode,
      c.provider,
      c.model,
      c.inputTokens,
      c.outputTokens,
      c.costUsd,
      nowPhnomPenhIso(),
    ]);
  }
  function getCostSummary(): CostLedgerSummary {
    const totals = db
      .query<
        Pick<
          CostLedgerSummary,
          'totalCalls' | 'totalInputTokens' | 'totalOutputTokens' | 'totalCostUsd'
        >,
        []
      >('SELECT count(*) totalCalls,total(inputTokens) totalInputTokens,total(outputTokens) totalOutputTokens,total(costUsd) totalCostUsd FROM cost_ledger')
      .get()!;
    const budgetLimitUsd = 2;
    const overBudget = totals.totalCostUsd >= budgetLimitUsd;
    return {
      ...totals,
      budgetLimitUsd,
      overBudget,
      activeProvider: overBudget ? 'local' : provider(),
      recent: db.query<CostRecord, []>('SELECT * FROM cost_ledger ORDER BY rowid DESC LIMIT 10').all(),
    };
  }
  function habits(ymd = todayPhnomPenh()): HabitItem[] {
    return db.query<Omit<HabitItem, 'completedToday'> & { completedToday: number }, [string]>(
      `SELECT h.id,h.title,h.area,h.created_at createdAt,hc.habit_id IS NOT NULL completedToday
       FROM habits h LEFT JOIN habit_completions hc ON hc.habit_id=h.id AND hc.ymd=?
       ORDER BY h.created_at ASC,h.rowid ASC`,
    ).all(ymd).map((h) => ({ ...h, completedToday: !!h.completedToday }));
  }
  function createHabit(b: Body): HabitItem {
    const title = string(b.title, true, 120);
    if (/[\r\n]/.test(title)) throw new HttpError(400, 'Expected one line');
    const area = string(b.area, false, 64) || null;
    const id = crypto.randomUUID();
    const createdAt = nowPhnomPenhIso();
    db.run('INSERT INTO habits VALUES(?,?,?,?)', [id, title, area, createdAt]);
    return { id, title, area, createdAt, completedToday: false };
  }
  const toggleHabit = db.transaction((id: string, ymdRaw?: unknown): HabitItem => {
    const habit = db.query<Omit<HabitItem, 'completedToday'>, [string]>(
      'SELECT id,title,area,created_at createdAt FROM habits WHERE id=?',
    ).get(id);
    if (!habit) throw new HttpError(404, 'Habit not found');
    const ymd = date(ymdRaw) ?? todayPhnomPenh();
    const removed = db.run('DELETE FROM habit_completions WHERE habit_id=? AND ymd=?', [id, ymd]);
    if (!removed.changes)
      db.run('INSERT INTO habit_completions VALUES(?,?,?)', [id, ymd, nowPhnomPenhIso()]);
    return { ...habit, completedToday: !removed.changes };
  });
  function deleteHabit(id: string): { ok: true } {
    if (!db.run('DELETE FROM habits WHERE id=?', [id]).changes)
      throw new HttpError(404, 'Habit not found');
    return { ok: true };
  }
  function getReflection(ymd = todayPhnomPenh()): string {
    return db.query<{ content: string }, [string]>('SELECT content FROM reflections WHERE ymd=?')
      .get(ymd)?.content ?? '';
  }
  function saveReflection(b: Body) {
    const ymd = date(b.ymd) ?? todayPhnomPenh();
    const content = string(b.content, false, 4000);
    if (!content) db.run('DELETE FROM reflections WHERE ymd=?', [ymd]);
    else db.run(
      `INSERT INTO reflections VALUES(?,?,?)
       ON CONFLICT(ymd) DO UPDATE SET content=excluded.content,updated_at=excluded.updated_at`,
      [ymd, content, nowPhnomPenhIso()],
    );
    return { ymd, content };
  }
  const newSubtask = (title: unknown): Subtask => ({
    id: crypto.randomUUID(), title: oneLine(title), completedAt: null,
  });
  const editSubtasks = db.transaction((id: string, edit: (items: Subtask[]) => void) => {
    const items = getTask(id).subtasks;
    edit(items);
    db.run('UPDATE tasks SET subtasks=? WHERE id=?', [JSON.stringify(items), id]);
    return getTask(id);
  });
  function subIndex(items: Subtask[], subId: string) {
    const i = items.findIndex(s => s.id === subId);
    if (i < 0) throw new HttpError(404, 'Subtask not found');
    return i;
  }
  const addSubtask = (id: string, title: unknown) =>
    editSubtasks(id, items => items.push(newSubtask(title)));
  const toggleSubtask = (id: string, subId: string) => editSubtasks(id, items => {
    const item = items[subIndex(items, subId)];
    item.completedAt = item.completedAt ? null : nowPhnomPenhIso();
  });
  const deleteSubtask = (id: string, subId: string) =>
    editSubtasks(id, items => items.splice(subIndex(items, subId), 1));

  const listCustomEvents = () => entries<CalendarEvent>('custom_events');
  function createCustomEvent(b: Body): CalendarEvent {
    const allDay = b.allDay ?? false;
    if (typeof allDay !== 'boolean') throw new HttpError(400, 'Invalid all-day flag');
    function timestamp(value: unknown) {
      const raw = string(value, true);
      if (allDay) return addDaysYmd(raw, 0);
      const m = /^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?(?:\+07:00)?$/.exec(raw);
      if (!m) throw new HttpError(400, 'Expected Phnom Penh date and time');
      return addDaysYmd(m[1], 0) + 'T' + m[2] + ':' + m[3] + ':' + (m[4] ?? '00') + '+07:00';
    }
    const startAt = timestamp(b.startAt);
    const endAt = timestamp(b.endAt);
    if (endAt <= startAt) throw new HttpError(400, 'End must follow start');
    const category = normalizeCategory(string(b.category, true));
    if (category !== b.category) throw new HttpError(400, 'Invalid calendar category');
    const event: CalendarEvent = {
      id: crypto.randomUUID(), source: 'custom', title: oneLine(b.title), startAt, endAt, allDay,
      category, projectSlug: project(b.projectSlug), location: string(b.location) || null, notes: string(b.notes) || null,
    };
    db.run('INSERT INTO custom_events VALUES(?,?)', [event.id, JSON.stringify(event)]);
    return event;
  }
  function deleteCustomEvent(id: string) {
    if (!db.run('DELETE FROM custom_events WHERE id=?', [id]).changes)
      throw new HttpError(404, 'Custom event not found');
    return { ok: true };
  }

  function getFocusTimer(): FocusTimerState {
    const row = db.query<{ value: string }, []>("SELECT value FROM meta WHERE key='focus_timer'").get();
    if (!row) return { running: false, elapsedSeconds: 0, startedAt: null };
    const timer: FocusTimerState = JSON.parse(row.value);
    if (timer.running && timer.startedAt) {
      const baseElapsedSeconds = timer.elapsedSeconds;
      const deltaMs = Math.max(0, Date.now() - Date.parse(timer.startedAt));
      const runningElapsedMs = baseElapsedSeconds * 1000 + deltaMs;
      const elapsedSeconds = baseElapsedSeconds + Math.floor(deltaMs / 1000);
      return { running: true, elapsedSeconds, baseElapsedSeconds, runningElapsedMs, startedAt: timer.startedAt };
    }
    return { running: false, elapsedSeconds: timer.elapsedSeconds, startedAt: null };
  }
  function saveFocusTimer({ running, elapsedSeconds, pause }: Body): FocusTimerState {
    if (typeof running !== 'boolean' || typeof elapsedSeconds !== 'number' ||
        !Number.isSafeInteger(elapsedSeconds) || elapsedSeconds < 0)
      throw new HttpError(400, 'Expected a running flag and nonnegative whole seconds');
    const current = !running && pause === true ? getFocusTimer() : null;
    const savedElapsed = current?.running ? current.elapsedSeconds : elapsedSeconds;
    const timer: FocusTimerState = {
      running,
      elapsedSeconds: savedElapsed,
      ...(running
        ? { baseElapsedSeconds: savedElapsed, runningElapsedMs: savedElapsed * 1000, startedAt: new Date().toISOString() }
        : { startedAt: null }),
    };
    const stored = { running: timer.running, elapsedSeconds: timer.elapsedSeconds, startedAt: timer.startedAt };
    db.run("INSERT OR REPLACE INTO meta VALUES('focus_timer',?)", [JSON.stringify(stored)]);
    return timer;
  }

  function listClassroomItems(): ClassroomItem[] {
    return db.query<{ data: string; taskId: string | null }, []>(
      'SELECT data,task_id taskId FROM classroom_items ORDER BY rowid DESC',
    ).all().map(row => ({ ...JSON.parse(row.data), taskId: row.taskId }));
  }
  const ingestClassroom = db.transaction((b: Body): ClassroomItem => {
    const preview = previewClassroom(b.rawText);
    const existing = db.query<{ data: string; taskId: string | null }, [string]>(
      'SELECT data,task_id taskId FROM classroom_items WHERE hash=?',
    ).get(preview.contentHash);
    if (existing) return { ...JSON.parse(existing.data), taskId: existing.taskId };
    if ('createTask' in b && typeof b.createTask !== 'boolean') throw new HttpError(400, 'Invalid task flag');
    const subtasks = b.subtasks === undefined ? preview.suggestedSubtasks : b.subtasks;
    if (!Array.isArray(subtasks) || subtasks.length > 10) throw new HttpError(400, 'Expected up to ten subtasks');
    const items = subtasks.map(newSubtask);
    const dueDate = 'dueDate' in b ? date(b.dueDate) : preview.dueDate;
    const item = { ...preview, dueDate, id: crypto.randomUUID(), receivedAt: nowPhnomPenhIso() };
    let taskId = null;
    if (b.createTask) {
      const task = createTask({ title: item.title, projectSlug: 'university', sourceUrl: item.sourceUrl, deadlineDate: dueDate });
      taskId = task.id;
      if (items.length) editSubtasks(task.id, list => list.push(...items));
    }
    db.run('INSERT INTO classroom_items VALUES(?,?,?,?)', [item.id, item.contentHash, JSON.stringify(item), taskId]);
    return { ...item, taskId };
  });
  function deleteClassroomItem(id: string) {
    if (!db.run('DELETE FROM classroom_items WHERE id=?', [id]).changes)
      throw new HttpError(404, 'Classroom item not found');
    return { ok: true };
  }

  function buildActivityGrid(todayDate: string, weeks = 16, all = tasks()): ActivityDayCell[] {
    const sunday = addDaysYmd(todayDate, (7 - ymdWeekday(todayDate)) % 7);
    const first = addDaysYmd(sunday, 1 - 7 * weeks);
    const grid = Array.from({ length: weeks * 7 }, (_, i): ActivityDayCell => ({
      ymd: addDaysYmd(first, i), completedTasks: 0, completedSubtasks: 0, completedHabits: 0,
      plannedTasks: 0, totalPoints: 0, level: 0, state: 'zero',
    }));
    const days = new Map(grid.map(cell => [cell.ymd, cell]));
    let effectiveEpoch = epochDate();
    function count(ymd: string, key: 'completedTasks' | 'completedSubtasks' | 'completedHabits' | 'plannedTasks') {
      if (key !== 'plannedTasks' && ymd < effectiveEpoch) effectiveEpoch = ymd;
      const cell = days.get(ymd);
      if (cell) cell[key]++;
    }
    for (const t of all) {
      if (t.completedAt) count(t.completedAt.slice(0, 10), 'completedTasks');
      if (t.status === 'planned' && t.plannedDate) count(t.plannedDate, 'plannedTasks');
      for (const sub of t.subtasks)
        if (sub.completedAt) count(sub.completedAt.slice(0, 10), 'completedSubtasks');
    }
    for (const row of db.query<{ ymd: string }, []>('SELECT ymd FROM habit_completions').all())
      count(row.ymd, 'completedHabits');
    for (const cell of grid) {
      const n = cell.completedTasks + cell.completedSubtasks + cell.completedHabits;
      cell.totalPoints = n;
      cell.level = n >= 6 ? 4 : n >= 4 ? 3 : n >= 2 ? 2 : n === 1 ? 1 : 0;
      cell.state = cell.ymd < effectiveEpoch ? 'pre_epoch' : n ? 'active'
        : cell.ymd > todayDate && cell.plannedTasks ? 'planned' : 'zero';
    }
    return grid;
  }
  function buildProjectSummaries(all = tasks()): ProjectSummary[] {
    return PROJECTS.map(({ slug }) => {
      const group = all.filter(t => t.projectSlug === slug);
      const open = group.filter(t => t.status !== 'done');
      const subs = group.flatMap(t => t.subtasks);
      return {
        slug, openTasks: open.length, doneTasks: group.length - open.length,
        totalSubtasks: subs.length, doneSubtasks: subs.filter(s => s.completedAt).length,
        nextDeadline: open.flatMap(t => t.deadlineDate ? [t.deadlineDate] : []).sort()[0] ?? null,
      };
    });
  }
  const resetWorkspace = db.transaction(() => {
    db.run('DELETE FROM classroom_items');
    db.run('DELETE FROM custom_events');
    db.run("DELETE FROM meta WHERE key='focus_timer'");
    db.run("UPDATE meta SET value=? WHERE key='epoch_date'", [todayPhnomPenh()]);
    db.run('DELETE FROM tasks');
    db.run("DELETE FROM meta WHERE key LIKE 'inbox:%'");
    db.run('DELETE FROM study_sessions');
    db.run('DELETE FROM wins');
    db.run('DELETE FROM habit_completions');
    db.run('DELETE FROM habits');
    db.run('DELETE FROM reflections');
    db.run('DELETE FROM calendar_imports');
    return { ok: true };
  });
  return {
    db,
    epochDate,
    addSubtask, toggleSubtask, deleteSubtask,
    listCustomEvents, createCustomEvent, deleteCustomEvent,
    getFocusTimer, saveFocusTimer,
    previewClassroom, ingestClassroom, listClassroomItems, deleteClassroomItem,
    buildActivityGrid, buildProjectSummaries,
    seed,
    tasks,
    getTask,
    createTask,
    deleteTask,
    updateTask,
    scheduleTask,
    setFocusTask,
    interruptTask,
    resumeTask,
    completeTask,
    reopenTask,
    habits,
    createHabit,
    toggleHabit,
    deleteHabit,
    getReflection,
    saveReflection,
    resetWorkspace,
    sync,
    study,
    win,
    studySessions: () => entries<StudySession>('study_sessions'),
    wins: () => entries<WinEntry>('wins'),
    recordCost,
    getCostSummary,
  };
}
export type Store = ReturnType<typeof openDb>;
