import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { resolve, sep } from 'node:path';
import type { DashboardResponse, SystemInfo } from '../src/types/domain';
import { agentTurn } from './agent';
import { type Body, latestInterruption, openDb, string } from './db';
import { expandEventsInRange, findNextCommitment, parseIcsEvents } from './ics';
import { addDaysYmd, daysUntilPhnomPenh, nowPhnomPenhIso, todayPhnomPenh } from './time';
import { HttpError, listVaultFiles, readVaultFile, writeVaultFile } from './vault-sync';

interface Options {
  dbPath?: string;
  seedPath?: string;
  vaultDir?: string;
  icsPath?: string;
  port?: number;
}
const root = resolve(import.meta.dir, '..');
const lanAddresses = () =>
  Object.values(networkInterfaces()).flatMap((list) =>
    (list ?? []).filter((item) => !item.internal && item.family === 'IPv4').map((item) => item.address),
  );

async function body(req: Request): Promise<Body> {
  if (!['POST', 'PUT', 'PATCH'].includes(req.method)) return {};
  const raw = await req.text();
  if (!raw) return {};
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? ''))
    throw new HttpError(400, 'Expected JSON');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new HttpError(400, 'Expected JSON object');
  return parsed;
}
function frontend(path: string) {
  const dist = resolve(root, 'dist');
  let file = resolve(dist, '.' + decodeURIComponent(path));
  if (file !== dist && !file.startsWith(dist + sep)) throw new HttpError(403, 'Forbidden');
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) file = resolve(dist, 'index.html');
  if (!existsSync(file)) throw new HttpError(404, 'Run bun run build to create the frontend');
  if (!realpathSync(file).startsWith(realpathSync(dist) + sep)) throw new HttpError(403, 'Forbidden');
  const asset = Bun.file(file);
  const headers = new Headers({ 'Content-Type': asset.type });
  if (/\/(index\.html|sw\.js)$/.test(file)) headers.set('Cache-Control', 'no-cache');
  return new Response(asset, { headers });
}

export function createApp(options: Options = {}) {
  const port = options.port ?? Number(process.env.PORT ?? 4777);
  const hostname = process.env.LIFEOS_HOST === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1';
  const lan = () => hostname === '0.0.0.0' ? lanAddresses() : [];
  const vaultDir = resolve(options.vaultDir ?? process.env.LIFEOS_VAULT_PATH ?? resolve(root, 'myvault'));
  const explicitIcsPath = options.icsPath ?? process.env.LIFEOS_ICS_PATH;
  const icsPath = explicitIcsPath === undefined ? resolve(root, 'data/camtech-2026-2027.ics')
    : explicitIcsPath ? resolve(explicitIcsPath) : '';
  const bracketPath = resolve(root, 'data/decision-bracket.json');
  const decisionBracket = existsSync(bracketPath) ? JSON.parse(readFileSync(bracketPath, 'utf8')) : null;
  const store = openDb(
    options.dbPath ?? process.env.LIFEOS_DB_PATH ?? resolve(root, 'data/lifeos.sqlite'),
    options.seedPath ?? process.env.LIFEOS_SEED_PATH ?? resolve(root, 'data/seed-context.json'),
    vaultDir,
  );
  const { db, seed } = store;
  function calendar() {
    const imported = db.query<{ ics: string }, []>('SELECT ics FROM calendar_imports ORDER BY rowid DESC LIMIT 1').get();
    if (imported) return imported.ics;
    if (!icsPath) return;
    try {
      return readFileSync(icsPath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw new RangeError('Could not read calendar file');
    }
  }
  function calendarInfo() {
    try {
      const ics = calendar();
      const calendarEventCount = parseIcsEvents(ics ?? '').length;
      const calendarStatus = ics === undefined ? 'disabled' : calendarEventCount ? 'loaded' : 'empty';
      return { ics: ics ?? '', calendarEventCount, calendarStatus } as const;
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return { ics: '', calendarEventCount: 0, calendarStatus: 'error', calendarError: error.message } as const;
    }
  }
  function system({ calendarEventCount, calendarError } = calendarInfo()): SystemInfo {
    return {
      port,
      lanUrls: lan().map((ip) => 'http://' + ip + ':' + port),
      localhostUrl: 'http://localhost:' + port,
      obsidianVaultPath: vaultDir,
      icsPath,
      calendarEventCount,
      calendarError,
      aiProvidersConfigured: {
        openai: !!process.env.OPENAI_API_KEY,
        gemini: !!process.env.GEMINI_API_KEY,
        local: true,
      },
    };
  }
  function eventsInRange(ics: string, start: string, end: string) {
    const events = expandEventsInRange(ics, start, end);
    for (const event of events) event.source = 'camtech';
    for (const event of store.listCustomEvents()) {
      if (event.startAt.slice(0, 10) <= end && event.endAt > (event.allDay ? start : start + 'T00:00:00+07:00'))
        events.push(event);
    }
    return events.sort((a, b) => a.startAt.localeCompare(b.startAt));
  }
  function dashboard(): DashboardResponse {
    const now = new Date();
    const todayDate = todayPhnomPenh(now);
    const source = calendarInfo();
    const events = eventsInRange(source.ics, todayDate, addDaysYmd(todayDate, 30));
    const tasks = store.tasks();
    const planned = tasks.filter((t) => t.status === 'planned');
    const allVault = listVaultFiles(vaultDir);
    const publicVault = allVault.filter((f) => f.visibility !== 'private');
    return {
      todayDate,
      epochDate: store.epochDate(),
      activityGrid: store.buildActivityGrid(todayDate, 16, tasks),
      projectSummaries: store.buildProjectSummaries(tasks),
      focusTimer: store.getFocusTimer(),
      classroomItems: store.listClassroomItems(),
      classroomSyncMode: 'manual_webhook',
      decisionBracket,
      plannedEarlierTasks: planned.filter(t => t.plannedEarlier),
      vaultFiles: publicVault,
      vaultStats: {
        total: allVault.length,
        normal: publicVault.length,
        private: allVault.length - publicVault.length,
      },
      nowPhnomPenh: nowPhnomPenhIso(now),
      timezone: 'Asia/Phnom_Penh',
      nextCommitment: findNextCommitment(events, now),
      todayEvents: events.filter((e) => e.startAt.slice(0, 10) <= todayDate),
      upcomingEvents: events.filter((e) => e.startAt.slice(0, 10) > todayDate),
      focusTask: tasks.find((t) => t.status !== 'done' && t.isFocus) ?? null,
      interruptedTask: latestInterruption(tasks, todayDate),
      todayTasks: planned.filter((t) => t.plannedDate! <= todayDate),
      plannedFutureTasks: planned
        .filter((t) => t.plannedDate! > todayDate)
        .sort((a, b) => a.plannedDate!.localeCompare(b.plannedDate!)),
      inboxTasks: tasks.filter((t) => t.status === 'inbox'),
      doneTasks: tasks.filter((t) => t.status === 'done'),
      projects: seed.projects ?? [],
      wins: store.wins(),
      habits: store.habits(todayDate),
      todayReflection: store.getReflection(todayDate),
      studySessions: store.studySessions(),
      drills: seed.drills ?? [],
      countdowns: (seed.countdowns ?? []).map((c) => ({
        ...c,
        daysRemaining: daysUntilPhnomPenh(c.targetDate, now),
      })),
      notionLinks: seed.notionLinks ?? [],
      unconfirmedFlags: seed.unconfirmedFlags ?? [],
      cost: store.getCostSummary(),
      calendarStatus: source.calendarStatus,
      system: system(source),
    };
  }
  async function api(req: Request, url: URL) {
    const b = await body(req);
    const query = url.searchParams;
    const route = req.method + ' ' + url.pathname.slice(5);
    switch (route) {
      case 'GET health':
        return { ok: true };
      case 'GET dashboard':
        return dashboard();
      case 'POST habits':
        return store.createHabit(b);
      case 'PUT reflections':
        return store.saveReflection(b);
      case 'GET tasks':
        return store.tasks();
      case 'POST tasks':
        return store.createTask(b);
      case 'POST reset':
        return store.resetWorkspace();
      case 'POST calendar/events':
        return store.createCustomEvent(b);
      case 'PUT focus-timer':
        return store.saveFocusTimer(b);
      case 'POST classroom/preview':
        return store.previewClassroom(b.rawText);
      case 'POST classroom/ingest':
        return store.ingestClassroom(b);
      case 'GET calendar':
        return eventsInRange(
          calendar() ?? '',
          string(query.get('start'), true),
          string(query.get('end'), true),
        );
      case 'POST calendar/import-ics': {
        const ics = string(b.icsText, true, 1000000);
        const importedCount = parseIcsEvents(ics).length;
        if (!importedCount) throw new HttpError(400, 'No events found');
        expandEventsInRange(ics, todayPhnomPenh(), todayPhnomPenh());
        db.transaction(() => {
          db.run('DELETE FROM calendar_imports');
          db.run('INSERT INTO calendar_imports VALUES(?,?)', [ics, nowPhnomPenhIso()]);
        })();
        return { importedCount };
      }
      case 'GET study-sessions':
        return store.studySessions();
      case 'POST study-sessions':
        return store.study(b);
      case 'GET wins':
        return store.wins();
      case 'POST wins':
        return store.win(b);
      case 'GET vault/files':
        return listVaultFiles(vaultDir);
      case 'GET vault/file':
        return readVaultFile(vaultDir, string(query.get('path'), true));
      case 'PUT vault/file':
        return writeVaultFile(vaultDir, string(b.path, true), b.content, b.baseRevision);
      case 'POST vault/sync': {
        const imported = store.sync().length;
        return { ok: true, imported, message: 'Imported ' + imported + ' inbox tasks.' };
      }
      case 'POST agent/turn':
        return agentTurn(store, b);
      case 'GET cost':
        return store.getCostSummary();
      case 'GET system/info':
        return system();
    }
    const removal = /^DELETE (calendar\/events|classroom)\/([^/]+)$/.exec(route);
    if (removal) {
      const id = decodeURIComponent(removal[2]);
      return removal[1] === 'classroom' ? store.deleteClassroomItem(id) : store.deleteCustomEvent(id);
    }
    const sub = /^\/api\/tasks\/([^/]+)\/subtasks\/([^/]+)(\/toggle)?$/.exec(url.pathname);
    if (sub) {
      const id = decodeURIComponent(sub[1]);
      const subId = decodeURIComponent(sub[2]);
      if (req.method === 'POST' && sub[3]) return store.toggleSubtask(id, subId);
      if (req.method === 'DELETE' && !sub[3]) return store.deleteSubtask(id, subId);
    }
    const habit = /^\/api\/habits\/([^/]+)(?:\/([^/]+))?$/.exec(url.pathname);
    if (habit) {
      const id = decodeURIComponent(habit[1]);
      if (req.method === 'POST' && habit[2] === 'toggle') return store.toggleHabit(id, b.ymd);
      if (req.method === 'DELETE' && !habit[2]) return store.deleteHabit(id);
    }
    const match = /^\/api\/tasks\/([^/]+)(?:\/([^/]+))?$/.exec(url.pathname);
    if (match) {
      const id = decodeURIComponent(match[1]);
      switch (req.method + ' ' + (match[2] ?? '')) {
        case 'PATCH ':
          return store.updateTask(id, b);
        case 'PATCH schedule':
          return store.scheduleTask(id, b);
        case 'POST subtasks':
          return store.addSubtask(id, b.title);
        case 'POST focus':
          return store.setFocusTask(id);
        case 'POST interrupt':
          return store.interruptTask(id, b.resumeNote);
        case 'POST resume':
          if ('clearNote' in b && typeof b.clearNote !== 'boolean')
            throw new HttpError(400, 'Invalid clearNote');
          return store.resumeTask(id, b.clearNote === true);
        case 'POST complete':
          return store.completeTask(id);
        case 'POST reopen':
          return store.reopenTask(id, b.plannedDate);
        case 'DELETE ':
          return store.deleteTask(id);
      }
    }
    throw new HttpError(404, 'Route not found');
  }
  async function fetch(req: Request) {
    const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
    try {
      const url = new URL(req.url);
      if (!url.pathname.startsWith('/api/')) return frontend(url.pathname);
      const origin = req.headers.get('origin');
      if (origin) {
        if (!URL.canParse(origin)) throw new HttpError(403, 'Origin denied');
        const source = new URL(origin);
        if (
          !['http:', 'https:'].includes(source.protocol) ||
          !['localhost', '127.0.0.1', '[::1]', ...lan()].includes(source.hostname)
        )
          throw new HttpError(403, 'Origin denied');
        headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Access-Control-Allow-Headers', 'Content-Type');
        headers.set('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
      }
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
      const result = await api(req, url);
      const created = req.method === 'POST' && /^\/api\/(tasks|tasks\/[^/]+\/subtasks|calendar\/events|study-sessions|wins|habits)$/.test(url.pathname);
      return Response.json(result, { headers, status: created ? 201 : 200 });
    } catch (error) {
      const status =
        error instanceof HttpError
          ? error.status
          : error instanceof RangeError || error instanceof URIError
            ? 400
            : 500;
      if (status >= 500) console.error(error);
      return Response.json(
        { error: status === 500 ? 'Internal server error' : (error as Error).message },
        { status, headers },
      );
    }
  }
  return { fetch, store, hostname, port, close: () => db.close() };
}
if (import.meta.main) {
  const app = createApp();
  Bun.serve({ hostname: app.hostname, port: app.port, fetch: app.fetch, maxRequestBodySize: 4_000_000 });
}
