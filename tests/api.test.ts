import { afterEach, beforeEach, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { agentTurn } from '../server/agent';
import { createApp } from '../server/index';
import { expandEventsInRange, findNextCommitment, parseIcsEvents } from '../server/ics';
import {
  addDaysYmd,
  daysUntilPhnomPenh,
  nowPhnomPenhIso,
  todayPhnomPenh,
  ymdWeekday,
} from '../server/time';
import { dueBadgeTone, eventCoversYmd, extractYouTubeEmbedUrl, shiftMonthYmd } from '../src/lib/date';
import { parseQuickTaskInput, CAMTECH_COURSES } from '../src/lib/categories';
import { previewClassroom } from '../server/classroom';
import type { Task, CalendarEvent, DashboardResponse } from '../src/types/domain';

const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
DTSTART;TZID=Asia/Phnom_Penh:20261222T083000
DTEND;TZID=Asia/Phnom_Penh:20261222T103000
SUMMARY:FECO201
CATEGORIES:CLASS
RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270105T165959Z
EXDATE;TZID=Asia/Phnom_Penh:20261229T083000,20270105T133000
END:VEVENT
BEGIN:VEVENT
DTSTART;VALUE=DATE:20261229
DTEND;VALUE=DATE:20261230
SUMMARY:Day of Peace in Cam
 bodia
CATEGORIES:HOLIDAY
END:VEVENT
BEGIN:VEVENT
DTSTART:20261230T013000Z
DTEND:20261230T033000Z
SUMMARY:FESE207
LOCATION:Lab
DESCRIPTION:First\\nSecond
END:VEVENT
BEGIN:VEVENT
DTSTART:20261225T083000
SUMMARY:FECO205
RRULE:FREQ=WEEKLY;BYDAY=FR
EXDATE;VALUE=DATE:20270101,20270108
END:VEVENT
END:VCALENDAR`.replaceAll('\n', '\r\n');

let dir: string;
let app: ReturnType<typeof createApp>;
const paths = () => ({
  dbPath: join(dir, 'lifeos.sqlite'),
  seedPath: join(dir, 'seed.json'),
  vaultDir: join(dir, 'vault'),
  icsPath: join(dir, 'test.ics'),
});
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lifeos-'));
  writeFileSync(paths().icsPath, ics);
  app = createApp(paths());
});
afterEach(() => {
  app.close();
  rmSync(dir, { recursive: true, force: true });
});
async function request(path: string, method = 'GET', body?: unknown, status?: number) {
  const res = await app.fetch(
    new Request('http://localhost/api/' + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
  const result = await res.json();
  if (status) expect(res.status).toBe(status);
  else if (!res.ok) throw new Error(JSON.stringify(result));
  return result;
}
const post = (path: string, body: unknown = {}) => request(path, 'POST', body);

test('Phnom Penh dates roll over at 17:00 UTC', () => {
  const now = new Date('2026-12-28T17:30:00Z');
  expect(todayPhnomPenh(now)).toBe('2026-12-29');
  expect(nowPhnomPenhIso(now)).toBe('2026-12-29T00:30:00+07:00');
  expect(ymdWeekday('2026-12-29')).toBe(2);
  expect(daysUntilPhnomPenh('2027-01-01', now)).toBe(3);
  expect(addDaysYmd('2028-02-28', 1)).toBe('2028-02-29');
  expect(() => addDaysYmd('2027-02-29', 0)).toThrow();
});

test('month navigation keeps a selected day within the target month', () => {
  expect(shiftMonthYmd('2028-01-31', 1)).toBe('2028-02-29');
  expect(shiftMonthYmd('2027-03-30', -1)).toBe('2027-02-28');
  expect(shiftMonthYmd('2026-12-24', 1)).toBe('2027-01-24');
});

test('all-day spans exclude the end date and deadlines turn rose at seven days', () => {
  const event = { ...parseIcsEvents(ics)[1], endAt: '2027-01-01' };
  expect(eventCoversYmd(event, '2026-12-31')).toBe(true);
  expect(eventCoversYmd(event, event.endAt)).toBe(false);
  expect(eventCoversYmd({ ...event, endAt: event.startAt }, event.startAt)).toBe(true);
  expect(eventCoversYmd({ ...event, allDay: false }, '2026-12-31')).toBe(false);
  expect(dueBadgeTone('2027-01-07', '2026-12-31')).toBe('rose');
  expect(dueBadgeTone('2027-01-08', '2026-12-31')).toBe('amber');
  expect(dueBadgeTone('2026-12-30', '2026-12-31')).toBe('rose');
});

test('weekly expansion respects dates, exact local exclusions, UTC and folded lines', () => {
  expect(parseIcsEvents(ics)).toHaveLength(4);
  const events = expandEventsInRange(ics, '2026-12-22', '2027-01-12');
  expect(events.filter((e) => e.title === 'FECO201').map((e) => e.startAt.slice(0, 10))).toEqual([
    '2026-12-22',
    '2027-01-05',
  ]);
  expect(events.filter((e) => e.title === 'FECO205')).toHaveLength(1);
  expect(events.filter((e) => e.startAt.startsWith('2026-12-29')).map((e) => e.title)).toEqual([
    'Day of Peace in Cambodia',
  ]);
  expect(events.find((e) => e.title === 'FESE207')).toMatchObject({
    startAt: '2026-12-30T08:30:00+07:00',
    location: 'Lab',
    notes: 'First\nSecond',
  });
  expect(findNextCommitment(events, new Date('2026-12-29T01:00Z'))?.title).toBe('FESE207');
  expect(findNextCommitment(events, new Date('2026-12-30T02:00Z'))?.title).toBe('FESE207');
  expect(findNextCommitment(events, new Date('2026-12-30T03:30Z'))?.title).toBe('FECO201');
  expect(
    findNextCommitment(
      events.filter((e) => e.allDay),
      new Date('2026-12-29T01:00Z'),
    )?.category,
  ).toBe('HOLIDAY');
});
test('the server binds to loopback and hides LAN URLs unless explicitly enabled', async () => {
  const original = process.env.LIFEOS_HOST;
  try {
    delete process.env.LIFEOS_HOST;
    app.close();
    app = createApp(paths());
    expect(app.hostname).toBe('127.0.0.1');
    expect((await request('dashboard')).system.lanUrls).toEqual([]);
    process.env.LIFEOS_HOST = '0.0.0.0';
    app.close();
    app = createApp(paths());
    expect(app.hostname).toBe('0.0.0.0');
  } finally {
    if (original === undefined) delete process.env.LIFEOS_HOST;
    else process.env.LIFEOS_HOST = original;
  }
});

test('dashboard distinguishes a missing ICS file, an empty source, events and read failures', async () => {
  const { icsPath } = paths();
  rmSync(icsPath);
  expect(await request('dashboard')).toMatchObject({ calendarStatus: 'disabled', system: { calendarEventCount: 0 } });
  for (const content of ['', 'BEGIN:VCALENDAR\nVERSION:2.0\nEND:VCALENDAR']) {
    writeFileSync(icsPath, content);
    const empty = await request('dashboard');
    expect(empty).toMatchObject({ calendarStatus: 'empty', system: { calendarEventCount: 0 } });
    expect(empty.system.calendarError).toBeUndefined();
  }
  writeFileSync(icsPath, ics);
  expect(await request('dashboard')).toMatchObject({ calendarStatus: 'loaded', system: { calendarEventCount: 4 } });
  writeFileSync(icsPath, 'This is not an ICS file');
  expect(await request('dashboard')).toMatchObject({ calendarStatus: 'error', system: { calendarError: 'Invalid calendar file' } });
  rmSync(icsPath);
  mkdirSync(icsPath);
  expect(await request('dashboard')).toMatchObject({
    calendarStatus: 'error', system: { calendarEventCount: 0, calendarError: 'Could not read calendar file' },
  });
});

test('POST /api/reset clears tasks, study sessions, wins, and imported calendars', async () => {
  const cleanApp = createApp({
    dbPath: join(dir, 'clean.sqlite'),
    icsPath: '',
    seedPath: join(dir, 'clean-seed.json'),
    vaultDir: join(dir, 'clean-vault'),
  });
  const call = async (path: string, method = 'POST', body: unknown = {}) => {
    const res = await cleanApp.fetch(
      new Request('http://localhost/api/' + path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify(body),
      }),
    );
    expect(res.ok).toBe(true);
    return res.json();
  };
  try {
    const t = await call('tasks', 'POST', { title: 'Temp task' });
    await call('calendar/import-ics', 'POST', { icsText: ics });
    await call('study-sessions', 'POST', { courseCode: 'FECO205', topic: 'Temp', predict: 'P', triedCode: 'C', happened: 'H', explainNoHint: 'E', confidence: 3 });
    await call('wins', 'POST', { title: 'Temp win', category: 'Study' });
    expect(t.id).toBeTruthy();
    expect(await call('dashboard', 'GET')).toMatchObject({ calendarStatus: 'loaded', system: { calendarEventCount: 4 } });
    expect((await call('reset')).ok).toBe(true);
    const d = await call('dashboard', 'GET');
    expect(d.inboxTasks).toEqual([]);
    expect(d.todayTasks).toEqual([]);
    expect(d.wins).toEqual([]);
    expect(d.studySessions).toEqual([]);
    expect(d.system.calendarEventCount).toBe(0);
    expect(d.calendarStatus).toBe('disabled');
  } finally {
    cleanApp.close();
  }
});

test('calendar import persists and invalid replacements leave it intact', async () => {
  expect(
    (await post('calendar/import-ics', { icsText: ics.replace('FESE207', 'SWE') })).importedCount,
  ).toBe(4);
  await request('calendar/import-ics', 'POST', { icsText: 'bad' }, 400);
  expect((await request('calendar?start=2026-12-30&end=2026-12-30'))[0].title).toBe('SWE');
});

test('a malformed stored calendar leaves tasks available and can be replaced', async () => {
  await post('tasks', { title: 'Prepare for class' });
  writeFileSync(paths().icsPath, ics.slice(0, ics.lastIndexOf('END:VEVENT')));
  const state = await request('dashboard');
  expect(state.calendarStatus).toBe('error');
  expect(state.system.calendarError).toContain('Incomplete calendar');
  expect(state.inboxTasks[0].title).toBe('Prepare for class');
  await post('calendar/import-ics', { icsText: ics });
  const repaired = await request('dashboard');
  expect(repaired.calendarStatus).toBe('loaded');
  expect(repaired.system.calendarError).toBeUndefined();
});
test('seed runs once even if files arrive after first boot', async () => {
  expect((await request('dashboard')).focusTask).toBeNull();
  const t = await post('tasks', { title: 'Example' });
  await request('tasks/' + t.id, 'DELETE');
  writeFileSync(
    paths().seedPath,
    JSON.stringify({
      tasks: [
        {
          ...t,
          id: 'first',
          isFocus: true,
          status: 'planned',
          plannedDate: '2026-01-01',
          deadlineDate: '2027-01-25',
        },
      ],
    }),
  );
  app.close();
  app = createApp(paths());
  expect((await request('dashboard')).focusTask).toMatchObject({
    plannedDate: todayPhnomPenh(),
    deadlineDate: '2027-01-25',
  });
  await post('tasks/first/complete');
  app.close();
  app = createApp(paths());
  expect((await request('dashboard')).doneTasks).toHaveLength(1);
});
test('resume notes allow abbreviations and require one nonempty line up to 220 characters', async () => {
  const task = await post('tasks', { title: 'Follow up' });
  const path = 'tasks/' + task.id + '/interrupt';
  const resumeNote = 'Ask Mr. Taing Tomeng for FECO202 link';
  expect((await post(path, { resumeNote })).resumeNote).toBe(resumeNote);
  for (const invalid of [' ', 'a\nb', 'a\r', 'x'.repeat(221)]) {
    await request(path, 'POST', { resumeNote: invalid }, 400);
  }
  expect((await request('dashboard')).interruptedTask.resumeNote).toBe(resumeNote);
});

test('capture, plan, focus, interrupt, resume, complete and reopen preserve deadline', async () => {
  const deadlineDate = '2027-01-25';
  const plannedDate = todayPhnomPenh();
  const resumeNote = 'Run the linked-list deletion test with an empty list';
  const t = await post('tasks', { title: '  Delete node  ', deadlineDate });
  expect(t).toMatchObject({ status: 'inbox', plannedDate: null, title: 'Delete node' });
  expect((await request('dashboard')).inboxTasks).toEqual([t]);
  const path = 'tasks/' + t.id;
  expect(await request(path + '/schedule', 'PATCH', { plannedDate, deadlineDate: null })).toMatchObject({
    plannedDate,
    deadlineDate,
    status: 'planned',
  });
  await post(path + '/focus');
  await post(path + '/interrupt', { resumeNote });
  const dashboard = await request('dashboard');
  expect(dashboard.interruptedTask.resumeNote).toBe(resumeNote);
  expect(dashboard.focusTask).toMatchObject({ id: t.id, plannedDate, deadlineDate });
  expect(await post(path + '/resume')).toMatchObject({ resumeNote, isFocus: true, interruptedAt: null });
  await post(path + '/complete');
  expect(await request('dashboard')).toMatchObject({
    todayTasks: [],
    focusTask: null,
    interruptedTask: null,
  });
  expect(await post(path + '/reopen', { plannedDate })).toMatchObject({
    status: 'planned',
    plannedDate,
    deadlineDate,
    completedAt: null,
  });
  expect((await request('dashboard')).todayTasks).toHaveLength(1);
});
test('unscheduling clears focus and inbox tasks cannot be focused without a date', async () => {
  const task = await post('tasks', { title: 'Focus', isFocus: true });
  expect(task.isFocus).toBe(true);
  const path = `tasks/${task.id}/schedule`;
  expect(await request(path, 'PATCH', { plannedDate: null })).toMatchObject({ isFocus: false, status: 'inbox' });
  expect((await request('dashboard')).focusTask).toBeNull();
  await request(path, 'PATCH', { plannedDate: null, isFocus: true }, 400);
});

test('Today and Assistant resume the same interrupted task, skipping postponed work', async () => {
  const a = await post('tasks', { title: 'First task', isFocus: true });
  await post('tasks/' + a.id + '/interrupt', { resumeNote: 'Test the first case' });
  const b = await post('tasks', { title: 'Other task', isFocus: true });
  await post('tasks/' + b.id + '/interrupt', { resumeNote: 'Repeat the second case' });
  await request('tasks/' + b.id + '/schedule', 'PATCH', { plannedDate: addDaysYmd(todayPhnomPenh(), 1) });
  const c = await post('tasks', { title: 'New focus', isFocus: true });
  expect((await request('dashboard')).interruptedTask.id).toBe(a.id);
  const resumed = await post('agent/turn', { mode: 'action', message: 'Resume' });
  expect(resumed.actions[0].taskId).toBe(a.id);
  expect((await request('dashboard')).interruptedTask).toBeNull();
  expect(app.store.getTask(b.id).resumeNote).toBe('Repeat the second case');
  expect(app.store.getTask(c.id).isFocus).toBe(false);
});

test('moving to a later day releases focus, preserves the deadline and resists stale Undo', async () => {
  const today = todayPhnomPenh();
  const plannedDate = addDaysYmd(today, 1);
  const deadlineDate = addDaysYmd(today, 3);
  const t = await post('tasks', { title: 'Trace a test', isFocus: true, deadlineDate });
  const path = 'tasks/' + t.id;
  await post(path + '/complete');
  await post(path + '/reopen', { plannedDate: today });
  await post(path + '/focus');
  expect(await request(path + '/schedule', 'PATCH', { plannedDate })).toMatchObject({
    isFocus: false, plannedDate, deadlineDate,
  });
  await request(path + '/reopen', 'POST', { plannedDate: today }, 409);
  expect(app.store.getTask(t.id)).toMatchObject({ plannedDate, deadlineDate });
  expect((await request('dashboard')).focusTask).toBeNull();
});

test('editing and deleting keep original Vault captures intact without importing them again', async () => {
  const t = await post('tasks', { title: 'First title', nextStep: 'Run the test', isFocus: true });
  const path = 'tasks/' + t.id;
  const vault = 'vault/file?path=Work.md';
  await request('vault/file', 'PUT', { path: 'Work.md', content: '- [ ] First title #inbox\n- [ ] Second task #inbox' });
  const original = (await request(vault)).content;
  expect(await request(path, 'PATCH', { title: 'Revised title' })).toMatchObject({
    title: 'Revised title', nextStep: 'Run the test', isFocus: true,
  });
  const other = await post('tasks', { title: 'Second task' });
  expect((await post('vault/sync')).imported).toBe(0);
  await request(path, 'DELETE');
  await request('tasks/' + other.id, 'DELETE');
  expect((await request(vault)).content.startsWith(original)).toBe(true);
  expect((await post('vault/sync')).imported).toBe(0);
  expect(await request('tasks')).toEqual([]);
  await post('reset');
  expect((await post('vault/sync')).imported).toBe(2);
});

test('YouTube embeds accept only HTTPS YouTube links with a valid ID', () => {
  for (const path of ['youtu.be/abc-12', 'm.youtube.com/watch?v=abc-12', 'www.youtube.com/embed/abc-12?x=1'])
    expect(extractYouTubeEmbedUrl('https://' + path)).toBe('https://www.youtube-nocookie.com/embed/abc-12');
  for (const url of ['http://youtu.be/abc-12', 'https://youtube.com.example/embed/abc-12', 'https://youtu.be/abc-12/x'])
    expect(extractYouTubeEmbedUrl(url)).toBeNull();
});

test('focus is unique, invalid updates leave it intact', async () => {
  const a = await post('tasks', { title: 'a' });
  const b = await post('tasks', { title: 'b' });
  await post('tasks/' + a.id + '/focus');
  await request('tasks/' + b.id + '/schedule', 'PATCH', {
    plannedDate: todayPhnomPenh(),
    isFocus: true,
  });
  await request('tasks/missing/focus', 'POST', {}, 404);
  const changed = await request('tasks/' + b.id, 'PATCH', {
    tags: ['one'],
    status: 'done',
    isFocus: false,
  });
  expect(changed).toMatchObject({ isFocus: true, status: 'planned', tags: ['one'] });
  expect((await request('tasks')).filter((t: Task) => t.isFocus)).toEqual([changed]);
});
test('invalid task data and external origins rejected', async () => {
  for (const b of [
    { title: ' ' },
    { title: 'a'.repeat(241) },
    { title: 'bad', sourceUrl: 'javascript:alert(1)' },
    { title: 'bad', deadlineDate: '2027-13-01' },
  ])
    await request('tasks', 'POST', b, 400);
  expect(
    (
      await app.fetch(
        new Request('http://localhost/api/dashboard', { headers: { Origin: 'https://example.org' } }),
      )
    ).status,
  ).toBe(403);
});
test('vault rejects traversal and links before creating parents', async () => {
  await request('vault/file?path=../package.json', 'GET', undefined, 400);
  const vault = paths().vaultDir;
  mkdirSync(vault);
  symlinkSync(dir, join(vault, 'out'));
  await request('vault/file', 'PUT', { path: 'out/unsafe/a.md', content: 'bad' }, 403);
  await request('vault/file', 'PUT', { path: '/tmp/a.md', content: 'bad' }, 400);
  expect(existsSync(join(dir, 'unsafe'))).toBe(false);
});
test('Vault editor cannot overwrite a newer external edit or recreate a removed note', async () => {
  const path = 'Work/Notes.md';
  const opened = await request('vault/file', 'PUT', { path, content: 'Draft' });
  const save = (baseRevision: unknown, status: number) =>
    request('vault/file', 'PUT', { path, content: 'Revised', baseRevision }, status);
  await save(null, 400);
  const saved = await save(opened.revision, 200);
  expect(saved.revision).not.toBe(opened.revision);
  writeFileSync(join(paths().vaultDir, path), 'Revised\n- [ ] Study trees #inbox\n');
  await save(undefined, 409);
  await save(saved.revision, 409);
  const latest = await request('vault/file?path=' + path);
  expect(latest.content).toBe('Revised\n- [ ] Study trees #inbox\n');
  const file = join(paths().vaultDir, path);
  rmSync(file);
  await save(latest.revision, 404);
  expect(existsSync(file)).toBe(false);
});
test('study and wins persist without creating notes', async () => {
  const s = await post('study-sessions', {
    courseCode: 'FECO205',
    topic: 'Delete',
    predict: 'empty',
    triedCode: 'deleteNode()',
    happened: 'null',
    explainNoHint: 'no nodes',
    confidence: 4,
  });
  expect(s.vaultPath).toBe('');
  const w = await post('wins', { title: 'Passed tests', shipped: 'Fix' });
  expect(await request('wins')).toEqual([w]);
  expect(await request('study-sessions')).toEqual([s]);
  expect(await request('vault/files')).toHaveLength(0);
});
test('explicit sync imports only tagged open entries and skips private notes', async () => {
  const path = 'Work/Notes.md';
  await post('tasks', { title: 'Existing' });
  expect(existsSync(paths().vaultDir)).toBe(false);
  const privateNote = await request('vault/file', 'PUT', {
    path: 'Private.md', content: '---\nvisibility: private\n---\n# Personal\n- [ ] Secret #inbox',
  });
  expect(privateNote).toMatchObject({ title: 'Personal', visibility: 'private' });
  expect((await request('vault/files'))[0]).toMatchObject({ title: 'Personal', visibility: 'private' });
  const dash = await request('dashboard');
  expect(dash.vaultFiles).toEqual([]);
  expect(dash.vaultStats).toEqual({ total: 1, normal: 0, private: 1 });
  const original = '- [ ] Existing #inbox\n- [ ] Untagged\n';
  await request('vault/file', 'PUT', {
    path,
    content: original + '- [ ] New https://example.org #inbox\n- [ ] New #inbox\n- [x] Checked',
  });
  expect((await post('vault/sync')).imported).toBe(1);
  expect((await post('vault/sync')).imported).toBe(0);
  expect((await request('tasks'))[0]).toMatchObject({ title: 'New', sourceUrl: 'https://example.org' });
});

test('local agent acts on tasks, tutors briefly, logs immutable usage and respects budget', async () => {
  const original = {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };
  try {
    delete process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const turn = (message: string, mode = 'action') => post('agent/turn', { message, mode });
    const captured = await turn('add task Test the queue');
    expect((await request('tasks'))[0].id).toBe(captured.actions[0].taskId);
    for (const command of [
      'schedule queue today',
      'pick 1 task',
      'interrupt Check an empty queue',
      'resume',
      'done',
    ])
      expect((await turn(command)).actions).toHaveLength(1);
    expect((await request('dashboard')).doneTasks).toHaveLength(1);
    const tutor = await turn('DSA linked list', 'socratic');
    expect(tutor.reply.split(/\s+/).length).toBeLessThan(55);
    expect(tutor.reply).toContain('Predict');
    expect((await turn('Because there are no nodes', 'socratic')).score).toEqual({
      explanation: 4,
      practice: 1,
    });
    expect((await turn('Login freezes', 'bug-triage')).reply.split('\n')).toHaveLength(4);
    const cost = await request('cost');
    expect(cost.totalCalls).toBe(9);
    expect(cost.recent.at(-1)).toEqual(captured.cost.recent[0]);
    expect(() => app.store.db.run('UPDATE cost_ledger SET costUsd=5')).toThrow();
    expect(() => app.store.db.run('DELETE FROM cost_ledger')).toThrow();
    app.store.recordCost({
      mode: 'socratic',
      provider: 'openai',
      model: 'test',
      inputTokens: 1,
      outputTokens: 1,
      costUsd: 2,
    });
    process.env.OPENAI_API_KEY = 'unused';
    const capped = await turn('DSA', 'socratic');
    expect(capped.provider).toBe('local');
    expect(capped.cost.overBudget).toBe(true);
    expect(capped.cost.recent).toHaveLength(10);
  } finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('mocked model requests retry transient failures, fail fast and charge by tier', async () => {
  const original = process.env.OPENAI_API_KEY;
  const oldFetch = globalThis.fetch;
  const models: string[] = [];
  const statuses = [429, 503, 200, 200, 401];
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    models.push(JSON.parse(String(init.body)).model);
    const status = statuses.shift();
    return Response.json(
      {
        usage: { prompt_tokens: 100, completion_tokens: 10 },
        choices: [{ message: { content: 'What would you predict?' } }],
      },
      { status },
    );
  }) as typeof fetch;
  try {
    process.env.OPENAI_API_KEY = 'mock';
    const body = { mode: 'socratic', message: 'Queue' };
    const normal = await post('agent/turn', body);
    expect(normal.reply).toBe('What would you predict?');
    expect(normal.cost.totalCostUsd).toBeCloseTo(0.000021, 9);
    const complex = await post('agent/turn', { ...body, message: 'Trace this code' });
    expect(complex.model).toBe('gpt-4o');
    expect(complex.cost.totalCalls).toBe(2);
    await expect(agentTurn(app.store, body)).rejects.toThrow('Model request failed (401)');
    expect(models).toEqual(['gpt-4o-mini', 'gpt-4o-mini', 'gpt-4o-mini', 'gpt-4o', 'gpt-4o-mini']);
    expect(statuses).toHaveLength(0);
  } finally {
    globalThis.fetch = oldFetch;
    if (original === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = original;
  }
});

test('habits track each date independently and deletion removes completions', async () => {
  await request('habits', 'POST', { title: 'a\nb' }, 400);
  const h = await request('habits', 'POST', { title: 'Test', area: 'kappy' }, 201);
  expect(h).toMatchObject({ title: 'Test', area: 'kappy', completedToday: false });
  const path = 'habits/' + h.id;
  expect((await request('dashboard')).habits).toEqual([h]);
  expect(await post(path + '/toggle')).toEqual({ ...h, completedToday: true });
  expect((await request('dashboard')).habits[0].completedToday).toBe(true);
  expect(await post(path + '/toggle')).toEqual(h);
  expect((await post(path + '/toggle', { ymd: addDaysYmd(todayPhnomPenh(), -1) })).completedToday).toBe(true);
  expect((await request('dashboard')).habits).toEqual([h]);
  expect(await request(path, 'DELETE')).toEqual({ ok: true });
  expect((await request('dashboard')).habits).toEqual([]);
  expect(app.store.db.query('SELECT * FROM habit_completions').all()).toEqual([]);
  await request(path + '/toggle', 'POST', {}, 404);
  await request(path, 'DELETE', undefined, 404);
});

test('daily reflection can be replaced and cleared', async () => {
  const ymd = todayPhnomPenh();
  expect(await request('reflections', 'PUT', { content: 'First' })).toEqual({ ymd, content: 'First' });
  await request('reflections', 'PUT', { ymd, content: 'Updated' });
  expect((await request('dashboard')).todayReflection).toBe('Updated');
  await request('reflections', 'PUT', { content: '' });
  expect((await request('dashboard')).todayReflection).toBe('');
  expect(app.store.db.query('SELECT * FROM reflections').all()).toEqual([]);
});

test('task capture can plan and replace focus independently of deadlines', async () => {
  const plannedDate = addDaysYmd(todayPhnomPenh(), 1);
  const deadlineDate = addDaysYmd(plannedDate, 2);
  const input = { title: 'Test', deadlineDate };
  expect(await post('tasks', input)).toMatchObject({
    status: 'inbox', plannedDate: null, isFocus: false, deadlineDate,
  });
  expect(await post('tasks', { ...input, plannedDate })).toMatchObject({
    status: 'planned', plannedDate, isFocus: false, deadlineDate,
  });
  const first = await post('tasks', { ...input, isFocus: true });
  expect(first).toMatchObject({ plannedDate: todayPhnomPenh(), isFocus: true, deadlineDate });
  const next = await post('tasks', { ...input, plannedDate, isFocus: true });
  expect(next).toMatchObject({ status: 'planned', plannedDate, isFocus: true, deadlineDate });
  await request('tasks', 'POST', { ...input, isFocus: 1 }, 400);
  expect(app.store.getTask(first.id).isFocus).toBe(false);
  expect((await request('dashboard')).focusTask).toEqual(next);
});

test('reset removes habits, completions and reflections', async () => {
  const h = await post('habits', { title: 'Test' });
  await post('habits/' + h.id + '/toggle');
  await request('reflections', 'PUT', { content: 'Test' });
  await post('reset');
  expect(await request('dashboard')).toMatchObject({ habits: [], todayReflection: '' });
  expect(app.store.db.query('SELECT * FROM habit_completions').all()).toEqual([]);
  expect(app.store.db.query('SELECT * FROM reflections').all()).toEqual([]);
});

test('default CamTech calendar has five real classes and excludes holiday classes', async () => {
  app.close();
  app = createApp({ ...paths(), icsPath: undefined });
  const events: CalendarEvent[] = await request('calendar?start=2026-10-20&end=2027-09-30');
  for (const course of CAMTECH_COURSES)
    expect(events.some(e => e.category === 'CLASS' && e.title.includes(course.code))).toBe(true);
  for (const [day, title] of [['2026-12-29', 'Day of Peace'], ['2027-01-01', 'New Year Holiday'], ['2027-01-07', 'Victory Day']]) {
    const holiday = events.filter(e => e.startAt.startsWith(day));
    expect(holiday.some(e => e.category === 'HOLIDAY' && e.title.includes(title))).toBe(true);
    expect(holiday.some(e => e.category === 'CLASS')).toBe(false);
  }
  expect(events.filter(e => e.category === 'REVIEW')).toHaveLength(0);
});

test('capture parses handles and local dates without stripping unknown tokens', () => {
  const parse = (s: string) => parseQuickTaskInput(s, '2026-12-31');
  expect(parse('Read /university @today')).toEqual({ title: 'Read', projectSlug: 'university', plannedDate: '2026-12-31' });
  expect(parse('/cashew-s3 Run tests @tomorrow')).toEqual({ title: 'Run tests', projectSlug: 'cashew-s3', plannedDate: '2027-01-01' });
  expect(parse('Apply @2027-01-14').plannedDate).toBe('2027-01-14');
  expect(parse('/unknown @2027-02-29').title).toBe('/unknown @2027-02-29');
});

test('subtasks count independently of the parent and reflect project progress', async () => {
  const today = todayPhnomPenh();
  const task = await post('tasks', { title: 'Lab', projectSlug: 'university', deadlineDate: today, plannedDate: addDaysYmd(today, -1) });
  const path = 'tasks/' + task.id + '/subtasks';
  const sub = (await post(path, { title: 'Run' })).subtasks[0];
  const item = path + '/' + sub.id;
  const toggled = await post(item + '/toggle');
  expect(toggled).toMatchObject({ status: 'planned', completedAt: null, plannedEarlier: true });
  const d: DashboardResponse = await request('dashboard');
  expect(d.plannedEarlierTasks).toEqual([toggled]);
  expect(d.activityGrid.find(c => c.ymd === today)).toMatchObject({
    state: 'active', totalPoints: 1, completedTasks: 0, completedSubtasks: 1, level: 1,
  });
  expect(d.projectSummaries[0]).toMatchObject({ openTasks: 1, totalSubtasks: 1, doneSubtasks: 1, nextDeadline: today });
  await post('tasks/' + task.id + '/complete');
  const habit = await post('habits', { title: 'Read' });
  await post('habits/' + habit.id + '/toggle');
  expect(app.store.buildActivityGrid(today).find(c => c.ymd === today)).toMatchObject({ totalPoints: 3, level: 2 });
  expect((await post(item + '/toggle')).subtasks[0].completedAt).toBeNull();
  expect((await request(item, 'DELETE')).subtasks).toEqual([]);
  await request(item, 'DELETE', undefined, 404);
});

test('activity grid spans full weeks and distinguishes missing, zero and planned days', async () => {
  app.store.db.run("UPDATE meta SET value='2026-12-29' WHERE key='epoch_date'");
  await post('tasks', { title: 'Plan', plannedDate: '2026-12-30' });
  const grid = app.store.buildActivityGrid('2026-12-29');
  expect(grid).toHaveLength(112);
  expect(ymdWeekday(grid[0].ymd)).toBe(1);
  expect(grid.at(-1)?.ymd).toBe('2027-01-03');
  expect(grid.slice(-7, -4).map(c => c.state)).toEqual(['pre_epoch', 'zero', 'planned']);
});

test('custom events merge chronologically with campus dates and validate input', async () => {
  const input = { title: 'Demo', category: 'ACADEMIC', projectSlug: 'cashew-s3', startAt: '2026-12-30T07:00', endAt: '2026-12-30T08:00' };
  const event = await post('calendar/events', input);
  const range = 'calendar?start=2026-12-30&end=2026-12-30';
  expect(await request(range)).toMatchObject([{ source: 'custom', title: 'Demo' }, { source: 'camtech', title: 'FESE207' }]);
  for (const bad of [{ category: 'junk' }, { projectSlug: 'unknown' }, { endAt: input.startAt }, { startAt: '2026-12-30T25:00' }])
    await request('calendar/events', 'POST', { ...input, ...bad }, 400);
  await request('calendar/events/' + event.id, 'DELETE');
  expect(await request(range)).toHaveLength(1);
});

test('timer advances across restart, pauses and resets', async () => {
  await request('focus-timer', 'PUT', { running: true, elapsedSeconds: 7 });
  app.close();
  await Bun.sleep(1010);
  app = createApp(paths());
  expect((await request('dashboard')).focusTimer.elapsedSeconds).toBeGreaterThanOrEqual(8);
  await request('focus-timer', 'PUT', { running: false, elapsedSeconds: 8 });
  expect(app.store.getFocusTimer()).toEqual({ running: false, elapsedSeconds: 8, startedAt: null });
  await post('reset');
  expect(app.store.getFocusTimer().elapsedSeconds).toBe(0);
});

test('Classroom preview and import deduplicate notices and link one task', async () => {
  const rawText = 'From: Mr. Chorn Sopheaktra\r\nSubject: FECO205 lab\r\nDate: 2026-12-29\r\n\r\nDue 2027-01-14\nhttps://example.org/lab\n- Trace\n* Test\n• Submit';
  const preview = await post('classroom/preview', { rawText });
  expect(preview).toMatchObject({ courseCode: 'FECO205', title: 'FECO205 lab', sender: 'Mr. Chorn Sopheaktra',
    dueDate: '2027-01-14', sourceUrl: 'https://example.org/lab', suggestedSubtasks: ['Trace', 'Test', 'Submit'] });
  expect(preview.contentHash).toHaveLength(64);
  for (const month of ['Jan', 'January'])
    expect(previewClassroom('Due ' + month + ' 14', '2026-12-29').dueDate).toBe('2027-01-14');
  expect((await request('dashboard')).classroomItems).toEqual([]);
  const input = { rawText, createTask: true };
  const item = await post('classroom/ingest', input);
  expect(await post('classroom/ingest', input)).toEqual(item);
  const tasks = await request('tasks');
  expect(tasks).toHaveLength(1);
  expect(tasks[0]).toMatchObject({ id: item.taskId, deadlineDate: preview.dueDate, projectSlug: 'university' });
  expect(tasks[0].subtasks.map((s: { title: string }) => s.title)).toEqual(preview.suggestedSubtasks);
  await request('classroom/' + item.id, 'DELETE');
  expect((await request('dashboard')).classroomItems).toEqual([]);
  expect(await request('tasks')).toEqual(tasks);
});

test('decision scores match the weights on the dashboard', async () => {
  const { decisionBracket: bracket }: DashboardResponse = await request('dashboard');
  expect(bracket?.champion).toBe('83');
  for (const c of bracket!.contenders)
    expect(c.weightedPercent).toBeCloseTo(c.scores.reduce((sum, n, i) => sum + n * bracket!.criteria[i].weight / 5, 0), 8);
});

test('upgrading an existing tasks table preserves rows and supports subtask edits', async () => {
  const task = await post('tasks', { title: 'Existing' });
  app.store.db.run('ALTER TABLE tasks DROP COLUMN subtasks');
  app.store.db.run("UPDATE tasks SET project_slug='retired'");
  app.close();
  app = createApp(paths());
  expect(app.store.getTask(task.id)).toEqual({ ...task, projectSlug: 'retired' });
  expect(app.store.updateTask(task.id, { title: 'Updated' }).projectSlug).toBe('retired');
  expect(app.store.addSubtask(task.id, 'Step').subtasks).toHaveLength(1);
});

test('reset removes Classroom and custom events, restores the epoch and preserves notes', async () => {
  const path = 'Notes.md';
  const note = await request('vault/file', 'PUT', { path, content: '# Keep' });
  const today = todayPhnomPenh();
  const event = await post('calendar/events', {
    title: 'Today', category: 'ACADEMIC', allDay: true, startAt: today, endAt: addDaysYmd(today, 1),
  });
  const item = await post('classroom/ingest', { rawText: 'Notice', createTask: true });
  await request('tasks/' + item.taskId, 'DELETE');
  expect(app.store.listClassroomItems()[0].taskId).toBeNull();
  expect((await request('dashboard')).todayEvents).toContainEqual(event);
  app.store.db.run("UPDATE meta SET value='2020-01-01' WHERE key='epoch_date'");
  await post('reset');
  expect(app.store.listCustomEvents()).toEqual([]);
  expect(await request('dashboard')).toMatchObject({ classroomItems: [], epochDate: today });
  expect(await request('vault/file?path=' + path)).toEqual(note);
});
