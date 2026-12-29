import type {
  AgentTurnRequest,
  AgentTurnResponse,
  CalendarEvent,
  ClassroomItem,
  ClassroomPreview,
  FocusTimerState,
  DashboardResponse,
  HabitItem,
  StudySession,
  Task,
  VaultFileContent,
  VaultFileSummary,
  WinEntry,
} from '../types/domain';

export interface CreateTaskInput {
  title: string;
  sourceUrl?: string | null;
  deadlineDate?: string | null;
  plannedDate?: string | null;
  isFocus?: boolean;
  projectSlug?: string | null;
  tags?: string[];
  nextStep?: string;
}

export type CreateStudySessionInput = Omit<StudySession, 'id' | 'createdAt' | 'vaultPath'>;
export type CreateWinInput = Omit<WinEntry, 'id' | 'createdAt'>;

// Views own loading and empty states. Network and response errors surface here.
async function requestJson<T>(path: string, method = 'GET', body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      cache: 'no-store',
      ...(body === undefined ? {} : {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Network connection failed';
    throw new Error(`Homeserver unreachable: ${detail}`);
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
      throw new Error(data.error);
    }
    throw new Error(`Homeserver returned HTTP ${response.status}`);
  }
  if (data === null || typeof data !== 'object') throw new Error('Homeserver returned invalid JSON');
  return data as T;
}

const task = (id: string) => `/tasks/${encodeURIComponent(id)}`;
const taskAction = (id: string, action: string, body = {}) => requestJson<Task>(`${task(id)}/${action}`, 'POST', body);

export const api = {
  addSubtask: (id: string, title: string) => taskAction(id, 'subtasks', { title }),
  toggleSubtask: (id: string, subId: string) => taskAction(id, `subtasks/${encodeURIComponent(subId)}/toggle`),
  deleteSubtask: (id: string, subId: string) =>
    requestJson<Task>(`${task(id)}/subtasks/${encodeURIComponent(subId)}`, 'DELETE'),
  createCalendarEvent: (input: Omit<CalendarEvent, 'id' | 'source'>) =>
    requestJson<CalendarEvent>('/calendar/events', 'POST', input),
  deleteCalendarEvent: (id: string) => requestJson<{ ok: true }>(`/calendar/events/${encodeURIComponent(id)}`, 'DELETE'),
  saveFocusTimer: (input: Pick<FocusTimerState, 'running' | 'elapsedSeconds'> & { pause?: boolean }) =>
    requestJson<FocusTimerState>('/focus-timer', 'PUT', input),
  previewClassroom: (rawText: string) => requestJson<ClassroomPreview>('/classroom/preview', 'POST', { rawText }),
  ingestClassroom: (input: { rawText: string; createTask?: boolean; subtasks?: string[]; dueDate?: string | null }) =>
    requestJson<ClassroomItem>('/classroom/ingest', 'POST', input),
  deleteClassroom: (id: string) => requestJson<{ ok: true }>(`/classroom/${encodeURIComponent(id)}`, 'DELETE'),
  resetWorkspace: () => requestJson<{ ok: true }>('/reset', 'POST'),
  getDashboard: () => requestJson<DashboardResponse>('/dashboard'),
  createHabit: (input: { title: string; area?: string | null }) =>
    requestJson<HabitItem>('/habits', 'POST', input),
  toggleHabit: (id: string, ymd?: string) =>
    requestJson<HabitItem>(`/habits/${encodeURIComponent(id)}/toggle`, 'POST', ymd ? { ymd } : {}),
  deleteHabit: (id: string) => requestJson<{ ok: true }>(`/habits/${encodeURIComponent(id)}`, 'DELETE'),
  saveReflection: (input: { ymd?: string; content: string }) =>
    requestJson<{ ymd: string; content: string }>('/reflections', 'PUT', input),
  createTask: (input: CreateTaskInput) => requestJson<Task>('/tasks', 'POST', input),
  updateTask: (id: string, changes: Partial<CreateTaskInput>) =>
    requestJson<Task>(task(id), 'PATCH', changes),
  deleteTask: (id: string) => requestJson<{ ok: true }>(task(id), 'DELETE'),
  scheduleTask: (id: string, input: { plannedDate: string | null; isFocus?: boolean }) =>
    requestJson<Task>(`${task(id)}/schedule`, 'PATCH', input),
  focusTask: (id: string) => taskAction(id, 'focus'),
  interruptTask: (id: string, resumeNote: string) => taskAction(id, 'interrupt', { resumeNote }),
  resumeTask: (id: string, input?: { clearNote?: boolean }) => taskAction(id, 'resume', input),
  completeTask: (id: string) => taskAction(id, 'complete'),
  reopenTask: (id: string, input?: { plannedDate?: string | null }) => taskAction(id, 'reopen', input),
  getCalendar: (start: string, end: string) =>
    requestJson<CalendarEvent[]>(`/calendar?${new URLSearchParams({ start, end })}`),
  importIcs: (icsText: string) => requestJson<{ importedCount: number }>('/calendar/import-ics', 'POST', { icsText }),
  createStudySession: (input: CreateStudySessionInput) => requestJson<StudySession>('/study-sessions', 'POST', input),
  createWin: (input: CreateWinInput) => requestJson<WinEntry>('/wins', 'POST', input),
  getVaultFiles: () => requestJson<VaultFileSummary[]>('/vault/files'),
  getVaultFile: (path: string) => requestJson<VaultFileContent>(`/vault/file?${new URLSearchParams({ path })}`),
  saveVaultFile: (path: string, content: string, baseRevision: string) =>
    requestJson<VaultFileContent>('/vault/file', 'PUT', { path, content, baseRevision }),
  syncVault: () => requestJson<{ ok: boolean; imported: number; message: string }>('/vault/sync', 'POST', {}),
  agentTurn: (input: AgentTurnRequest) => requestJson<AgentTurnResponse>('/agent/turn', 'POST', input),
};
