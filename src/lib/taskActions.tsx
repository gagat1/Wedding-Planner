import { createContext, useContext } from 'react';
import type { TaskItem, TaskStatus } from '../types/wedding.ts';

export interface TaskActions {
  /**
   * Sets a task's status immediately in the UI, saves it in the background and
   * rolls back (with an error toast) if the save fails. Resolves to whether the
   * save succeeded.
   */
  setTaskStatus: (taskId: string, status: TaskStatus) => Promise<boolean>;
}

const TaskActionsContext = createContext<TaskActions | null>(null);

export const TaskActionsProvider = TaskActionsContext.Provider;

export function useTaskActions(): TaskActions {
  const ctx = useContext(TaskActionsContext);
  if (!ctx) throw new Error('useTaskActions must be used inside TaskActionsProvider');
  return ctx;
}

export function nextToggleStatus(task: Pick<TaskItem, 'status'>): TaskStatus {
  return task.status === 'Selesai' ? 'Belum dimulai' : 'Selesai';
}
