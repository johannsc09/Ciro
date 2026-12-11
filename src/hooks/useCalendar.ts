"use client";

import { useCallback, useMemo } from "react";
import { useTony } from "@/context/TonyContext";
import type {
  CalendarEvent,
  CalendarEventKind,
  RoutineColorVariant,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from "@/types/domain";

export interface CreateCalendarEventPayload {
  kind: CalendarEventKind;
  title: string;
  eventDate: string; // YYYY-MM-DD
  startTime?: string | null;
  endTime?: string | null;
  allDay?: boolean;
  colorVariant: RoutineColorVariant;
  notes?: string | null;
}

export interface UpdateCalendarEventPayload {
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

export interface CalendarTaskCreatePayload {
  title: string;
  description?: string;
  priority?: TaskPriority;
  dueDate: string | null;
  startTime?: string | null;
  endTime?: string | null;
  statusNote?: string | null;
  isRoutineBreaker?: boolean;
}

export interface CalendarTaskUpdatePayload {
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

export function useCalendar() {
  const {
    data,
    patchData,
    deleteWithUndo,
    refreshRewards,
    showRewardToast,
    setTaskStatusOptimistic,
  } = useTony();

  const events = useMemo<CalendarEvent[]>(
    () => data?.calendarEvents ?? [],
    [data?.calendarEvents]
  );
  const tasks = useMemo<TaskItem[]>(() => data?.tasks ?? [], [data?.tasks]);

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
      if (
        patch.status !== undefined &&
        Object.keys(patch).every((k) => k === "status" || k === "statusNote")
      ) {
        await setTaskStatusOptimistic(taskId, patch.status, patch.statusNote);
        return { ok: true };
      }

      const snapshot = tasks.find((t) => t.id === taskId);
      if (!snapshot) return { ok: false, error: "Tarefa não encontrada." };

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

  return {
    events,
    tasks,
    createEvent,
    updateEvent,
    deleteEvent,
    createCalendarTask,
    updateCalendarTask,
    deleteCalendarTask,
  };
}
