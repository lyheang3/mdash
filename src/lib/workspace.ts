import { createContext, useContext } from 'react';
import type { DashboardResponse, Task } from '../types/domain';
import type { CreateTaskInput } from './api';

export type Editor = { task?: Task; draft?: Partial<CreateTaskInput>; onCreated?: () => void };

export const Workspace = createContext<{
  data: DashboardResponse;
  edit: (editor: Editor) => void;
  inspect: (task: Task | null) => void;
  inspectedTaskId: string | null;
  openNote: (path: string) => void;
  event: (date: string) => void;
  mutate: (action: () => Promise<unknown>, message?: string) => Promise<boolean>;
  complete: (task: Task) => Promise<boolean>;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
  error: (message: string) => void;
  reset: () => void;
} | null>(null);

export function useWorkspace() {
  return useContext(Workspace)!;
}

export function openTasks(d: DashboardResponse) {
  return [...d.todayTasks, ...d.inboxTasks, ...d.plannedFutureTasks];
}
