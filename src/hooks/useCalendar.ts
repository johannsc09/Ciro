"use client";

import { useCallback, useMemo } from "react";
import { useTony } from "@/context/TonyContext";
import {
  countOccurrencesBeforeDate,
  getCalendarEventRule,
  getTaskRule,
  isTaskRecurring,
  shiftDateKey,
} from "@/lib/recurrence";
import type {
  CalendarEvent,
  CalendarEventKind,
  RecurrenceDeleteScope,
  RecurrenceEditScope,
  RecurrenceFields,
  RoutineColorVariant,
  TaskItem,
  TaskOccurrenceLog,
  TaskPriority,
  TaskStatus,
} from "@/types/domain";

export interface CreateCalendarEventPayload extends Partial<RecurrenceFields> {
  kind: CalendarEventKind;
  title: string;
  eventDate: string; // YYYY-MM-DD
  startTime?: string | null;
  endTime?: string | null;
  allDay?: boolean;
  colorVariant: RoutineColorVariant;
  notes?: string | null;
}

export interface UpdateCalendarEventPayload extends Partial<RecurrenceFields> {
  kind?: CalendarEventKind;
  title?: string;
  eventDate?: string;
  startTime?: string | null;
  endTime?: string | null;
  allDay?: boolean;
  colorVariant?: RoutineColorVariant;
  notes?: string | null;
  completed?: boolean;
}

export interface CalendarTaskCreatePayload extends Partial<RecurrenceFields> {
  title: string;
  description?: string;
  priority?: TaskPriority;
  dueDate: string | null;
  startTime?: string | null;
  endTime?: string | null;
  statusNote?: string | null;
  isRoutineBreaker?: boolean;
}

export interface CalendarTaskUpdatePayload extends Partial<RecurrenceFields> {
  title?: string;
  description?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  dueDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  statusNote?: string | null;
  archived?: boolean;
}

function extractEventRecSnapshot(e: CalendarEvent): Partial<RecurrenceFields> {
  return {
    seriesId: e.seriesId ?? null,
    recurrenceFrequency:
      e.recurrenceFrequency ?? (e.kind === "birthday" ? "yearly" : "none"),
    recurrenceInterval: e.recurrenceInterval ?? 1,
    recurrenceWeekdays: e.recurrenceWeekdays ?? null,
    recurrenceStartDate: e.recurrenceStartDate ?? null,
    recurrenceEndType: e.recurrenceEndType ?? "never",
    recurrenceEndDate: e.recurrenceEndDate ?? null,
    recurrenceCount: e.recurrenceCount ?? null,
    recurrenceDurationValue: e.recurrenceDurationValue ?? null,
    recurrenceDurationUnit: e.recurrenceDurationUnit ?? null,
    recurrenceExcludedDates: [...(e.recurrenceExcludedDates ?? [])],
  };
}

function extractTaskRecSnapshot(t: TaskItem): Partial<RecurrenceFields> {
  return {
    seriesId: t.seriesId ?? null,
    recurrenceFrequency: t.recurrenceFrequency ?? "none",
    recurrenceInterval: t.recurrenceInterval ?? 1,
    recurrenceWeekdays: t.recurrenceWeekdays ?? null,
    recurrenceStartDate: t.recurrenceStartDate ?? null,
    recurrenceEndType: t.recurrenceEndType ?? "never",
    recurrenceEndDate: t.recurrenceEndDate ?? null,
    recurrenceCount: t.recurrenceCount ?? null,
    recurrenceDurationValue: t.recurrenceDurationValue ?? null,
    recurrenceDurationUnit: t.recurrenceDurationUnit ?? null,
    recurrenceExcludedDates: [...(t.recurrenceExcludedDates ?? [])],
  };
}

export function useCalendar() {
  const {
    data,
    patchData,
    deleteWithUndo,
    showUndoAction,
    refreshRewards,
    showRewardToast,
    setTaskStatusOptimistic,
    setTaskOccurrenceStatusOptimistic,
  } = useTony();

  const events = useMemo<CalendarEvent[]>(
    () => data?.calendarEvents ?? [],
    [data?.calendarEvents]
  );
  const tasks = useMemo<TaskItem[]>(() => data?.tasks ?? [], [data?.tasks]);
  const taskOccurrenceLogs = useMemo<TaskOccurrenceLog[]>(
    () => data?.taskOccurrenceLogs ?? [],
    [data?.taskOccurrenceLogs]
  );

  const occurrenceLogMap = useMemo(() => {
    const map = new Map<string, TaskOccurrenceLog>();
    for (const log of taskOccurrenceLogs) {
      map.set(`${log.taskId}::${log.date}`, log);
    }
    return map;
  }, [taskOccurrenceLogs]);

  const getTaskStatusOnDate = useCallback(
    (task: TaskItem, dateKey: string): TaskStatus => {
      if (!isTaskRecurring(task)) return task.status;
      return occurrenceLogMap.get(`${task.id}::${dateKey}`)?.status ?? "todo";
    },
    [occurrenceLogMap]
  );

  const getTaskNoteOnDate = useCallback(
    (task: TaskItem, dateKey: string): string | null => {
      if (!isTaskRecurring(task)) {
        return task.statusNote ?? (task.description || null);
      }
      const occ = occurrenceLogMap.get(`${task.id}::${dateKey}`);
      return occ?.statusNote ?? task.statusNote ?? (task.description || null);
    },
    [occurrenceLogMap]
  );

  const setTaskStatusForDate = useCallback(
    async (
      task: TaskItem,
      dateKey: string,
      status: TaskStatus,
      statusNote?: string | null
    ): Promise<void> => {
      if (isTaskRecurring(task)) {
        await setTaskOccurrenceStatusOptimistic(
          task.id,
          dateKey,
          status,
          statusNote
        );
      } else {
        await setTaskStatusOptimistic(task.id, status, statusNote);
      }
    },
    [setTaskOccurrenceStatusOptimistic, setTaskStatusOptimistic]
  );

  const createEvent = useCallback(
    async (
      payload: CreateCalendarEventPayload
    ): Promise<{ ok: boolean; error?: string }> => {
      const cleanTitle = payload.title.trim();
      if (!cleanTitle) return { ok: false, error: "Informe um título." };

      const nowIso = new Date().toISOString();
      const tempId = `__tmp_cal_${Date.now()}`;
      const isBirthday = payload.kind === "birthday";
      const allDay = isBirthday ? true : Boolean(payload.allDay || !payload.startTime);

      const optimistic: CalendarEvent = {
        id: tempId,
        userId: data?.profile.userId ?? "local",
        kind: payload.kind,
        title: cleanTitle,
        eventDate: payload.eventDate,
        startTime: allDay ? null : payload.startTime ?? null,
        endTime: allDay ? null : payload.endTime ?? null,
        allDay,
        colorVariant: payload.colorVariant,
        notes: payload.notes?.trim() ? payload.notes : null,
        completed: false,
        pointsAwarded: 0,
        recurrenceFrequency:
          payload.recurrenceFrequency ?? (isBirthday ? "yearly" : "none"),
        recurrenceInterval: payload.recurrenceInterval ?? 1,
        recurrenceWeekdays: payload.recurrenceWeekdays ?? null,
        recurrenceStartDate: payload.recurrenceStartDate ?? null,
        recurrenceEndType: payload.recurrenceEndType ?? "never",
        recurrenceEndDate: payload.recurrenceEndDate ?? null,
        recurrenceCount: payload.recurrenceCount ?? null,
        recurrenceDurationValue: payload.recurrenceDurationValue ?? null,
        recurrenceDurationUnit: payload.recurrenceDurationUnit ?? null,
        recurrenceExcludedDates: payload.recurrenceExcludedDates ?? [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      patchData((prev) => ({
        ...prev,
        calendarEvents: [...(prev.calendarEvents ?? []), optimistic],
      }));

      try {
        const res = await fetch("/api/calendar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const body = (await res.json()) as CalendarEvent & { error?: string };
        if (!res.ok) {
          throw new Error(body.error || "Não foi possível salvar.");
        }
        patchData((prev) => ({
          ...prev,
          calendarEvents: (prev.calendarEvents ?? []).map((e) =>
            e.id === tempId ? body : e
          ),
        }));
        return { ok: true };
      } catch (err) {
        patchData((prev) => ({
          ...prev,
          calendarEvents: (prev.calendarEvents ?? []).filter(
            (e) => e.id !== tempId
          ),
        }));
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : "Não foi possível salvar.",
        };
      }
    },
    [data?.profile.userId, patchData]
  );

  const updateEvent = useCallback(
    async (
      eventId: string,
      patch: UpdateCalendarEventPayload
    ): Promise<{ ok: boolean; error?: string }> => {
      const snapshot = events.find((e) => e.id === eventId);
      if (!snapshot) return { ok: false, error: "Evento não encontrado." };

      patchData((prev) => ({
        ...prev,
        calendarEvents: (prev.calendarEvents ?? []).map((e) =>
          e.id === eventId ? { ...e, ...patch } : e
        ),
      }));

      try {
        const res = await fetch(`/api/calendar/${eventId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const body = (await res.json()) as {
          event?: CalendarEvent;
          pointsDelta?: number;
          error?: string;
        };
        if (!res.ok || !body.event) {
          throw new Error(body.error || "Não foi possível atualizar.");
        }
        const savedEvent = body.event;
        const delta = body.pointsDelta ?? 0;

        patchData((prev) => ({
          ...prev,
          calendarEvents: (prev.calendarEvents ?? []).map((e) =>
            e.id === eventId ? savedEvent : e
          ),
          rewards:
            delta !== 0
              ? {
                  ...prev.rewards,
                  summary: {
                    ...prev.rewards.summary,
                    availablePoints: Math.max(
                      0,
                      prev.rewards.summary.availablePoints + delta
                    ),
                  },
                }
              : prev.rewards,
        }));

        if (delta > 0) {
          showRewardToast({
            kind: "points",
            pointsDelta: delta,
            title: savedEvent.title,
            subtitle: "Evento concluído no seu ritmo.",
          });
        }
        if (delta !== 0) {
          void refreshRewards();
        }
        return { ok: true };
      } catch (err) {
        patchData((prev) => ({
          ...prev,
          calendarEvents: (prev.calendarEvents ?? []).map((e) =>
            e.id === eventId ? snapshot : e
          ),
        }));
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : "Não foi possível atualizar.",
        };
      }
    },
    [events, patchData, refreshRewards, showRewardToast]
  );

  const deleteEvent = useCallback(
    async (event: CalendarEvent) => {
      await deleteWithUndo({ type: "calendar_event", item: event });
    },
    [deleteWithUndo]
  );

  const deleteEventWithScope = useCallback(
    async (
      event: CalendarEvent,
      occurrenceDate: string,
      scope: RecurrenceDeleteScope
    ): Promise<void> => {
      if (scope === "all") {
        await deleteWithUndo({ type: "calendar_event", item: event });
        return;
      }

      const prevRec = extractEventRecSnapshot(event);

      if (scope === "single") {
        const nextExcluded = Array.from(
          new Set([...(event.recurrenceExcludedDates ?? []), occurrenceDate])
        ).sort();
        await updateEvent(event.id, { recurrenceExcludedDates: nextExcluded });
        showUndoAction(`Ocorrência removida: ${event.title}`, async () => {
          await updateEvent(event.id, prevRec);
        });
        return;
      }

      if (scope === "this_and_future") {
        const startRef = event.recurrenceStartDate ?? event.eventDate;
        if (event.kind !== "birthday" && occurrenceDate <= startRef) {
          await deleteWithUndo({ type: "calendar_event", item: event });
          return;
        }
        await updateEvent(event.id, {
          recurrenceEndType: "until",
          recurrenceEndDate: shiftDateKey(occurrenceDate, -1),
          recurrenceCount: null,
          recurrenceDurationValue: null,
          recurrenceDurationUnit: null,
        });
        showUndoAction(
          `Série encerrada a partir desta data: ${event.title}`,
          async () => {
            await updateEvent(event.id, prevRec);
          }
        );
        return;
      }

      if (scope === "future_only") {
        await updateEvent(event.id, {
          recurrenceEndType: "until",
          recurrenceEndDate: occurrenceDate,
          recurrenceCount: null,
          recurrenceDurationValue: null,
          recurrenceDurationUnit: null,
        });
        showUndoAction(
          `Futuras removidas (hoje mantido): ${event.title}`,
          async () => {
            await updateEvent(event.id, prevRec);
          }
        );
        return;
      }

      // scope === "past_only"
      const rule = getCalendarEventRule(event);
      const removedCount =
        rule.endType === "count" && rule.maxOccurrences
          ? countOccurrencesBeforeDate(rule, occurrenceDate)
          : 0;
      const nextCount =
        rule.endType === "count" && rule.maxOccurrences
          ? Math.max(1, rule.maxOccurrences - removedCount)
          : event.recurrenceCount ?? null;
      const nextExcluded = (event.recurrenceExcludedDates ?? []).filter(
        (d) => d >= occurrenceDate
      );

      await updateEvent(event.id, {
        recurrenceStartDate: occurrenceDate,
        recurrenceCount: nextCount,
        recurrenceExcludedDates: nextExcluded,
      });
      showUndoAction(
        `Histórico anterior removido: ${event.title}`,
        async () => {
          await updateEvent(event.id, prevRec);
        }
      );
    },
    [deleteWithUndo, showUndoAction, updateEvent]
  );

  const updateEventWithScope = useCallback(
    async (
      event: CalendarEvent,
      occurrenceDate: string,
      scope: RecurrenceEditScope,
      patch: UpdateCalendarEventPayload
    ): Promise<{ ok: boolean; error?: string }> => {
      if (scope === "all") {
        return updateEvent(event.id, patch);
      }

      if (scope === "single") {
        const nextExcluded = Array.from(
          new Set([...(event.recurrenceExcludedDates ?? []), occurrenceDate])
        ).sort();
        const exRes = await updateEvent(event.id, {
          recurrenceExcludedDates: nextExcluded,
        });
        if (!exRes.ok) return exRes;

        return createEvent({
          kind: patch.kind ?? event.kind,
          title: patch.title ?? event.title,
          eventDate: occurrenceDate,
          startTime:
            patch.startTime !== undefined ? patch.startTime : event.startTime,
          endTime: patch.endTime !== undefined ? patch.endTime : event.endTime,
          allDay: patch.allDay !== undefined ? patch.allDay : event.allDay,
          colorVariant: patch.colorVariant ?? event.colorVariant,
          notes: patch.notes !== undefined ? patch.notes : event.notes ?? null,
          recurrenceFrequency: "none",
        });
      }

      // scope === "this_and_future"
      const startRef = event.recurrenceStartDate ?? event.eventDate;
      if (event.kind !== "birthday" && occurrenceDate <= startRef) {
        return updateEvent(event.id, patch);
      }

      const cutRes = await updateEvent(event.id, {
        recurrenceEndType: "until",
        recurrenceEndDate: shiftDateKey(occurrenceDate, -1),
        recurrenceCount: null,
        recurrenceDurationValue: null,
        recurrenceDurationUnit: null,
      });
      if (!cutRes.ok) return cutRes;

      return createEvent({
        kind: patch.kind ?? event.kind,
        title: patch.title ?? event.title,
        eventDate: occurrenceDate,
        startTime:
          patch.startTime !== undefined ? patch.startTime : event.startTime,
        endTime: patch.endTime !== undefined ? patch.endTime : event.endTime,
        allDay: patch.allDay !== undefined ? patch.allDay : event.allDay,
        colorVariant: patch.colorVariant ?? event.colorVariant,
        notes: patch.notes !== undefined ? patch.notes : event.notes ?? null,
        recurrenceFrequency:
          patch.recurrenceFrequency ?? event.recurrenceFrequency ?? "none",
        recurrenceInterval:
          patch.recurrenceInterval ?? event.recurrenceInterval ?? 1,
        recurrenceWeekdays:
          patch.recurrenceWeekdays !== undefined
            ? patch.recurrenceWeekdays
            : event.recurrenceWeekdays ?? null,
        recurrenceStartDate: occurrenceDate,
        recurrenceEndType:
          patch.recurrenceEndType ?? event.recurrenceEndType ?? "never",
        recurrenceEndDate:
          patch.recurrenceEndDate !== undefined
            ? patch.recurrenceEndDate
            : event.recurrenceEndDate ?? null,
        recurrenceCount:
          patch.recurrenceCount !== undefined
            ? patch.recurrenceCount
            : event.recurrenceCount ?? null,
        recurrenceDurationValue:
          patch.recurrenceDurationValue !== undefined
            ? patch.recurrenceDurationValue
            : event.recurrenceDurationValue ?? null,
        recurrenceDurationUnit:
          patch.recurrenceDurationUnit !== undefined
            ? patch.recurrenceDurationUnit
            : event.recurrenceDurationUnit ?? null,
      });
    },
    [createEvent, updateEvent]
  );

  const createCalendarTask = useCallback(
    async (
      payload: CalendarTaskCreatePayload
    ): Promise<{ ok: boolean; task?: TaskItem; error?: string }> => {
      const cleanTitle = payload.title.trim();
      if (!cleanTitle) return { ok: false, error: "Informe um título." };

      const tempId = `__tmp_task_${Date.now()}`;
      const nowIso = new Date().toISOString();
      const optimistic: TaskItem = {
        id: tempId,
        userId: data?.profile.userId ?? "local",
        title: cleanTitle,
        description: payload.description ?? "",
        status: "todo",
        priority: payload.priority ?? "medium",
        dueDate: payload.dueDate ?? null,
        startTime: payload.startTime ?? null,
        endTime: payload.endTime ?? null,
        statusNote: payload.statusNote ?? null,
        archived: false,
        isRoutineBreaker: Boolean(payload.isRoutineBreaker),
        recurrenceFrequency: payload.recurrenceFrequency ?? "none",
        recurrenceInterval: payload.recurrenceInterval ?? 1,
        recurrenceWeekdays: payload.recurrenceWeekdays ?? null,
        recurrenceStartDate: payload.recurrenceStartDate ?? null,
        recurrenceEndType: payload.recurrenceEndType ?? "never",
        recurrenceEndDate: payload.recurrenceEndDate ?? null,
        recurrenceCount: payload.recurrenceCount ?? null,
        recurrenceDurationValue: payload.recurrenceDurationValue ?? null,
        recurrenceDurationUnit: payload.recurrenceDurationUnit ?? null,
        recurrenceExcludedDates: payload.recurrenceExcludedDates ?? [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      patchData((prev) => ({
        ...prev,
        tasks: [optimistic, ...prev.tasks],
      }));

      try {
        const res = await fetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const body = (await res.json()) as TaskItem & { error?: string };
        if (!res.ok) {
          throw new Error(body.error || "Não foi possível criar tarefa.");
        }
        patchData((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === tempId ? body : t)),
        }));
        return { ok: true, task: body };
      } catch (err) {
        patchData((prev) => ({
          ...prev,
          tasks: prev.tasks.filter((t) => t.id !== tempId),
        }));
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : "Não foi possível criar tarefa.",
        };
      }
    },
    [data?.profile.userId, patchData]
  );

  const updateCalendarTask = useCallback(
    async (
      taskId: string,
      patch: CalendarTaskUpdatePayload
    ): Promise<{ ok: boolean; error?: string }> => {
      const snapshot = tasks.find((t) => t.id === taskId);
      if (!snapshot) return { ok: false, error: "Tarefa não encontrada." };

      if (
        !isTaskRecurring(snapshot) &&
        patch.status !== undefined &&
        Object.keys(patch).every((k) => k === "status" || k === "statusNote")
      ) {
        await setTaskStatusOptimistic(taskId, patch.status, patch.statusNote);
        return { ok: true };
      }

      patchData((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? { ...t, ...patch, updatedAt: new Date().toISOString() }
            : t
        ),
      }));

      try {
        const res = await fetch(`/api/tasks/${taskId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const body = (await res.json()) as TaskItem & { error?: string };
        if (!res.ok) {
          throw new Error(body.error || "Não foi possível atualizar tarefa.");
        }
        patchData((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === taskId ? body : t)),
        }));
        if (patch.status !== undefined || patch.priority !== undefined) {
          void refreshRewards();
        }
        return { ok: true };
      } catch (err) {
        patchData((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === taskId ? snapshot : t)),
        }));
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Não foi possível atualizar tarefa.",
        };
      }
    },
    [patchData, refreshRewards, setTaskStatusOptimistic, tasks]
  );

  const deleteCalendarTask = useCallback(
    async (task: TaskItem) => {
      await deleteWithUndo({ type: "task", item: task });
    },
    [deleteWithUndo]
  );

  const deleteTaskWithScope = useCallback(
    async (
      task: TaskItem,
      occurrenceDate: string,
      scope: RecurrenceDeleteScope
    ): Promise<void> => {
      if (scope === "all" || !isTaskRecurring(task)) {
        await deleteWithUndo({ type: "task", item: task });
        return;
      }

      const prevRec = extractTaskRecSnapshot(task);

      if (scope === "single") {
        const nextExcluded = Array.from(
          new Set([...(task.recurrenceExcludedDates ?? []), occurrenceDate])
        ).sort();
        await updateCalendarTask(task.id, {
          recurrenceExcludedDates: nextExcluded,
        });
        showUndoAction(`Ocorrência removida: ${task.title}`, async () => {
          await updateCalendarTask(task.id, prevRec);
        });
        return;
      }

      if (scope === "this_and_future") {
        const startRef = task.recurrenceStartDate ?? task.dueDate;
        if (startRef && occurrenceDate <= startRef) {
          await deleteWithUndo({ type: "task", item: task });
          return;
        }
        await updateCalendarTask(task.id, {
          recurrenceEndType: "until",
          recurrenceEndDate: shiftDateKey(occurrenceDate, -1),
          recurrenceCount: null,
          recurrenceDurationValue: null,
          recurrenceDurationUnit: null,
        });
        showUndoAction(
          `Recorrência encerrada a partir desta data: ${task.title}`,
          async () => {
            await updateCalendarTask(task.id, prevRec);
          }
        );
        return;
      }

      if (scope === "future_only") {
        await updateCalendarTask(task.id, {
          recurrenceEndType: "until",
          recurrenceEndDate: occurrenceDate,
          recurrenceCount: null,
          recurrenceDurationValue: null,
          recurrenceDurationUnit: null,
        });
        showUndoAction(
          `Futuras removidas (esta data mantida): ${task.title}`,
          async () => {
            await updateCalendarTask(task.id, prevRec);
          }
        );
        return;
      }

      // scope === "past_only"
      const rule = getTaskRule(task);
      const removedCount =
        rule.endType === "count" && rule.maxOccurrences
          ? countOccurrencesBeforeDate(rule, occurrenceDate)
          : 0;
      const nextCount =
        rule.endType === "count" && rule.maxOccurrences
          ? Math.max(1, rule.maxOccurrences - removedCount)
          : task.recurrenceCount ?? null;
      const nextExcluded = (task.recurrenceExcludedDates ?? []).filter(
        (d) => d >= occurrenceDate
      );

      await updateCalendarTask(task.id, {
        recurrenceStartDate: occurrenceDate,
        dueDate: occurrenceDate,
        recurrenceCount: nextCount,
        recurrenceExcludedDates: nextExcluded,
      });
      showUndoAction(
        `Histórico anterior removido: ${task.title}`,
        async () => {
          await updateCalendarTask(task.id, {
            ...prevRec,
            dueDate: task.dueDate ?? null,
          });
        }
      );
    },
    [deleteWithUndo, showUndoAction, updateCalendarTask]
  );

  const updateTaskWithScope = useCallback(
    async (
      task: TaskItem,
      occurrenceDate: string,
      scope: RecurrenceEditScope,
      patch: CalendarTaskUpdatePayload
    ): Promise<{ ok: boolean; error?: string }> => {
      if (scope === "all" || !isTaskRecurring(task)) {
        return updateCalendarTask(task.id, patch);
      }

      if (scope === "single") {
        const nextExcluded = Array.from(
          new Set([...(task.recurrenceExcludedDates ?? []), occurrenceDate])
        ).sort();
        const exRes = await updateCalendarTask(task.id, {
          recurrenceExcludedDates: nextExcluded,
        });
        if (!exRes.ok) return exRes;

        const created = await createCalendarTask({
          title: patch.title ?? task.title,
          description: patch.description ?? task.description,
          priority: patch.priority ?? task.priority,
          dueDate: occurrenceDate,
          startTime:
            patch.startTime !== undefined ? patch.startTime : task.startTime,
          endTime: patch.endTime !== undefined ? patch.endTime : task.endTime,
          statusNote:
            patch.statusNote !== undefined ? patch.statusNote : task.statusNote,
          isRoutineBreaker: task.isRoutineBreaker,
          recurrenceFrequency: "none",
        });
        return { ok: created.ok, error: created.error };
      }

      // scope === "this_and_future"
      const startRef = task.recurrenceStartDate ?? task.dueDate;
      if (startRef && occurrenceDate <= startRef) {
        return updateCalendarTask(task.id, patch);
      }

      const cutRes = await updateCalendarTask(task.id, {
        recurrenceEndType: "until",
        recurrenceEndDate: shiftDateKey(occurrenceDate, -1),
        recurrenceCount: null,
        recurrenceDurationValue: null,
        recurrenceDurationUnit: null,
      });
      if (!cutRes.ok) return cutRes;

      const created = await createCalendarTask({
        title: patch.title ?? task.title,
        description: patch.description ?? task.description,
        priority: patch.priority ?? task.priority,
        dueDate: occurrenceDate,
        startTime:
          patch.startTime !== undefined ? patch.startTime : task.startTime,
        endTime: patch.endTime !== undefined ? patch.endTime : task.endTime,
        statusNote:
          patch.statusNote !== undefined ? patch.statusNote : task.statusNote,
        isRoutineBreaker: task.isRoutineBreaker,
        recurrenceFrequency:
          patch.recurrenceFrequency ?? task.recurrenceFrequency ?? "none",
        recurrenceInterval:
          patch.recurrenceInterval ?? task.recurrenceInterval ?? 1,
        recurrenceWeekdays:
          patch.recurrenceWeekdays !== undefined
            ? patch.recurrenceWeekdays
            : task.recurrenceWeekdays ?? null,
        recurrenceStartDate: occurrenceDate,
        recurrenceEndType:
          patch.recurrenceEndType ?? task.recurrenceEndType ?? "never",
        recurrenceEndDate:
          patch.recurrenceEndDate !== undefined
            ? patch.recurrenceEndDate
            : task.recurrenceEndDate ?? null,
        recurrenceCount:
          patch.recurrenceCount !== undefined
            ? patch.recurrenceCount
            : task.recurrenceCount ?? null,
        recurrenceDurationValue:
          patch.recurrenceDurationValue !== undefined
            ? patch.recurrenceDurationValue
            : task.recurrenceDurationValue ?? null,
        recurrenceDurationUnit:
          patch.recurrenceDurationUnit !== undefined
            ? patch.recurrenceDurationUnit
            : task.recurrenceDurationUnit ?? null,
      });
      return { ok: created.ok, error: created.error };
    },
    [createCalendarTask, updateCalendarTask]
  );

  return {
    events,
    tasks,
    taskOccurrenceLogs,
    getTaskStatusOnDate,
    getTaskNoteOnDate,
    setTaskStatusForDate,
    createEvent,
    updateEvent,
    updateEventWithScope,
    deleteEvent,
    deleteEventWithScope,
    createCalendarTask,
    updateCalendarTask,
    updateTaskWithScope,
    deleteCalendarTask,
    deleteTaskWithScope,
  };
}
