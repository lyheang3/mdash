export type TaskStatus = 'inbox' | 'planned' | 'done';

export interface Task {
  subtasks: Subtask[];
  plannedEarlier: boolean;
  id: string;
  title: string;
  sourceUrl: string | null;
  projectSlug: string | null;
  tags: string[];
  status: TaskStatus;
  plannedDate: string | null; // YYYY-MM-DD in Asia/Phnom_Penh
  deadlineDate: string | null; // YYYY-MM-DD in Asia/Phnom_Penh — independent of plannedDate
  nextStep: string;
  isFocus: boolean;
  resumeNote: string | null;
  interruptedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export type CalendarCategory =
  | 'CLASS'
  | 'EXAM'
  | 'HOLIDAY'
  | 'INTERNSHIP'
  | 'ACADEMIC'
  | 'REVIEW';

export interface CalendarEvent {
  source?: 'camtech' | 'custom';
  projectSlug?: string | null;
  id: string;
  title: string;
  startAt: string; // ISO string with +07:00 or YYYY-MM-DD for all-day
  endAt: string;
  allDay: boolean;
  category: CalendarCategory;
  location: string | null;
  notes: string | null;
}

export interface StudySession {
  id: string;
  courseCode: string;
  topic: string;
  videoUrl: string | null;
  predict: string;
  triedCode: string;
  happened: string;
  explainNoHint: string;
  confidence: 1 | 2 | 3 | 4 | 5;
  createdAt: string;
  vaultPath: string;
}

export interface StudyDrillTestCase {
  name: string;
  input: string;
  expected: string;
}

export interface StudyDrill {
  id: string;
  courseCode: string;
  title: string;
  prompt: string;
  starterCode: string;
  testCases: StudyDrillTestCase[];
  hint: string;
  solutionOutline: string;
  defaultVideoUrl: string | null;
}

export interface WinEntry {
  id: string;
  title: string;
  category: string;
  shipped: string;
  independentSkill: string;
  doLessNextWeek: string;
  proofUrl: string | null;
  periodLabel: string;
  createdAt: string;
}

export type AccentColor = 'amber' | 'emerald' | 'sky' | 'rose' | 'slate';

export interface ProjectCard {
  slug: string;
  title: string;
  badge: string;
  icon: string;
  accent: AccentColor;
  nextMilestone: string;
  externalUrl: string | null;
  vaultPath: string;
  statusNote: string;
  category: 'study' | 'work' | 'project' | 'goal';
}

export interface CountdownItem {
  id: string;
  label: string;
  targetDate: string; // YYYY-MM-DD in Asia/Phnom_Penh
  daysRemaining?: number;
  accent: AccentColor;
  confirmed: boolean;
}

export interface NotionLink {
  label: string;
  url: string;
}

export interface UnconfirmedFlag {
  id: string;
  label: string;
  detail: string;
}

export type AgentMode = 'action' | 'socratic' | 'bug-triage';

export interface CostRecord {
  id: string;
  mode: AgentMode;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  createdAt: string;
}

export interface CostLedgerSummary {
  totalCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number;
  budgetLimitUsd: number;
  overBudget: boolean;
  activeProvider: string;
  recent: CostRecord[];
}

export interface AgentTurnRequest {
  mode: AgentMode;
  message: string;
  courseCode?: string;
  topic?: string;
  taskId?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface AgentActionResult {
  tool: string;
  summary: string;
  taskId?: string;
  data?: Record<string, unknown>;
}

export interface AgentTurnResponse {
  reply: string;
  mode: AgentMode;
  provider: string;
  model: string;
  actions: AgentActionResult[];
  suggestedPrompts: string[];
  score?: { explanation: number; practice: number } | null;
  cost: CostLedgerSummary;
}

export interface VaultFileSummary {
  title: string;
  visibility: 'private' | 'normal';
  path: string;
  name: string;
  folder: string;
  updatedAt: string;
  sizeBytes: number;
}

export interface VaultFileContent {
  title: string;
  visibility: 'private' | 'normal';
  path: string;
  content: string;
  updatedAt: string;
  revision: string;
}

export interface SystemInfo {
  port: number;
  lanUrls: string[];
  localhostUrl: string;
  obsidianVaultPath: string;
  aiProvidersConfigured: {
    openai: boolean;
    gemini: boolean;
    local: boolean;
  };
  icsPath: string;
  calendarEventCount: number;
  calendarError?: string;
}

export interface HabitItem {
  id: string;
  title: string;
  area: string | null;
  completedToday: boolean;
  createdAt: string;
}

export interface DashboardResponse {
  epochDate: string;
  activityGrid: ActivityDayCell[];
  projectSummaries: ProjectSummary[];
  focusTimer: FocusTimerState;
  classroomItems: ClassroomItem[];
  classroomSyncMode: 'manual_webhook';
  decisionBracket: DecisionBracket | null;
  plannedEarlierTasks: Task[];
  vaultFiles: VaultFileSummary[];
  vaultStats: { total: number; normal: number; private: number };
  habits: HabitItem[];
  todayReflection: string;
  nowPhnomPenh: string;
  todayDate: string; // YYYY-MM-DD in Asia/Phnom_Penh
  timezone: 'Asia/Phnom_Penh';
  calendarStatus: 'disabled' | 'empty' | 'loaded' | 'error';
  nextCommitment: CalendarEvent | null;
  todayEvents: CalendarEvent[];
  upcomingEvents: CalendarEvent[];
  focusTask: Task | null;
  interruptedTask: Task | null;
  todayTasks: Task[];
  inboxTasks: Task[];
  plannedFutureTasks: Task[];
  doneTasks: Task[];
  projects: ProjectCard[];
  wins: WinEntry[];
  studySessions: StudySession[];
  drills: StudyDrill[];
  countdowns: CountdownItem[];
  notionLinks: NotionLink[];
  unconfirmedFlags: UnconfirmedFlag[];
  cost: CostLedgerSummary;
  system: SystemInfo;
}

export interface SeedContext {
  tasks: Array<Omit<Task, 'subtasks' | 'plannedEarlier' | 'createdAt' | 'completedAt' | 'interruptedAt'> & {
    createdAt?: string;
    completedAt?: string | null;
    interruptedAt?: string | null;
  }>;
  projects: ProjectCard[];
  wins: WinEntry[];
  drills: StudyDrill[];
  countdowns: CountdownItem[];
  notionLinks: NotionLink[];
  unconfirmedFlags: UnconfirmedFlag[];
}

export interface Subtask {
  id: string;
  title: string;
  completedAt: string | null;
}

export interface ActivityDayCell {
  ymd: string;
  completedTasks: number;
  completedSubtasks: number;
  completedHabits: number;
  plannedTasks: number;
  totalPoints: number;
  level: 0 | 1 | 2 | 3 | 4;
  state: 'pre_epoch' | 'zero' | 'active' | 'planned';
}

export interface FocusTimerState {
  running: boolean;
  elapsedSeconds: number;
  baseElapsedSeconds?: number;
  runningElapsedMs?: number;
  startedAt: string | null;
}

export interface ClassroomPreview {
  courseCode: string;
  sender: string | null;
  title: string;
  sourceUrl: string | null;
  dueDate: string | null;
  suggestedSubtasks: string[];
  contentHash: string;
}

export interface ClassroomItem extends ClassroomPreview {
  id: string;
  receivedAt: string;
  taskId: string | null;
}

export interface ProjectSummary {
  slug: string;
  openTasks: number;
  doneTasks: number;
  totalSubtasks: number;
  doneSubtasks: number;
  nextDeadline: string | null;
}

export interface DecisionBracket {
  evaluatedAt: string;
  champion: string;
  criteria: Array<{ label: string; weight: number }>;
  contenders: Array<{
    id: string;
    model: string;
    lens: string;
    scores: number[];
    weightedPercent: number;
    summary: string;
    biggestRisk: string;
    keyInsight: string;
  }>;
  rounds: Array<{ round: string; pair: string[]; winner: string }>;
  synthesizedRules: string[];
  references: string[];
}
