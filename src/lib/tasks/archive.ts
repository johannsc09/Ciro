import type { TaskItem } from "@/types/domain";
import { extractDateKey } from "@/lib/formatters";
import { diffDaysBetweenKeys, isTaskRecurring } from "@/lib/recurrence";

export const ARCHIVED_TASK_RETENTION_DAYS = 30;

export function isTaskFinishedInPastDay(
  task: TaskItem,
  todayKey: string
): boolean {
  if (isTaskRecurring(task)) return false;
  if (task.status !== "done" && task.status !== "not_done") return false;
  if (task.dueDate && task.dueDate < todayKey) return true;
  const updatedKey = extractDateKey(task.updatedAt);
  if (updatedKey && updatedKey < todayKey) return true;
  return false;
}

export function isTaskInArchive(
  task: TaskItem,
  autoArchive: boolean,
  todayKey: string
): boolean {
  if (isTaskRecurring(task)) return false;
  return (
    Boolean(task.archived) ||
    (autoArchive && isTaskFinishedInPastDay(task, todayKey))
  );
}

export function getTaskArchiveReferenceDate(task: TaskItem): string | null {
  return (
    extractDateKey(task.updatedAt) ??
    task.dueDate ??
    extractDateKey(task.createdAt) ??
    null
  );
}

export function getArchivedTaskDaysRemaining(
  task: TaskItem,
  todayKey: string
): number {
  const refDate = getTaskArchiveReferenceDate(task);
  if (!refDate) return ARCHIVED_TASK_RETENTION_DAYS;
  const ageDays = Math.max(0, diffDaysBetweenKeys(refDate, todayKey));
  return ARCHIVED_TASK_RETENTION_DAYS - ageDays;
}

/**
 * Retorna true quando a tarefa arquivada ultrapassou 30 dias na aba de Arquivo.
 */
export function isArchivedTaskExpired(
  task: TaskItem,
  autoArchive: boolean,
  todayKey: string
): boolean {
  if (!isTaskInArchive(task, autoArchive, todayKey)) return false;
  return getArchivedTaskDaysRemaining(task, todayKey) < 0;
}
