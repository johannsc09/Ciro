"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Cake,
  CalendarDays,
  Check,
  CheckSquare,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import {
  ROUTINE_COLOR_META,
  ROUTINE_COLOR_VARIANTS,
  ROUTINE_DAYS,
  type RoutineConflict,
} from "@/lib/routine/helpers";
import { useFormatters } from "@/hooks/useFormatters";
import type {
  CalendarEvent,
  HabitWithStats,
  ResolutionBoard,
  ResolutionNode,
  RoutineBlock,
  RoutineColorVariant,
  RoutineDayOfWeek,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from "@/types/domain";

export type CalendarCreateKind = "task" | "event" | "birthday";

export type CalendarEditingTarget =
  | { source: "routine"; block: RoutineBlock }
  | { source: "event"; event: CalendarEvent }
  | { source: "task"; task: TaskItem };

export interface CalendarModalDefaults {
  dateKey: string;
  startTime: string;
  endTime: string;
  initialKind?: CalendarCreateKind;
}

interface CalendarItemModalProps {
  open: boolean;
  editing: CalendarEditingTarget | null;
  defaults: CalendarModalDefaults;
  habits: HabitWithStats[];
  resolutionNodes: ResolutionNode[];
  resolutionBoards: ResolutionBoard[];
  findRoutineConflicts: (
    daysOfWeek: RoutineDayOfWeek[],
    startTime: string,
    endTime: string,
    excludeBlockId?: string | null
  ) => RoutineConflict[];
  onClose: () => void;
  onCreateRoutine: (payload: {
    daysOfWeek: RoutineDayOfWeek[];
    title: string;
    startTime: string;
    endTime: string;
    colorVariant: RoutineColorVariant;
    notes: string | null;
    linkedHabitId: string | null;
    linkedResolutionId: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateRoutine: (
    blockId: string,
    patch: {
      dayOfWeek: RoutineDayOfWeek;
      title: string;
      startTime: string;
      endTime: string;
      colorVariant: RoutineColorVariant;
      notes: string | null;
      linkedHabitId: string | null;
      linkedResolutionId: string | null;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteRoutine: (block: RoutineBlock) => Promise<void>;
  onCreateEvent: (payload: {
    kind: "event" | "birthday";
    title: string;
    eventDate: string;
    startTime?: string | null;
    endTime?: string | null;
    allDay: boolean;
    colorVariant: RoutineColorVariant;
    notes: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateEvent: (
    eventId: string,
    patch: {
      kind?: "event" | "birthday";
      title?: string;
      eventDate?: string;
      startTime?: string | null;
      endTime?: string | null;
      allDay?: boolean;
      colorVariant?: RoutineColorVariant;
      notes?: string | null;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteEvent: (event: CalendarEvent) => Promise<void>;
  onCreateTask: (payload: {
    title: string;
    description?: string;
    priority: TaskPriority;
    dueDate: string | null;
    startTime: string | null;
    endTime: string | null;
    statusNote: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateTask: (
    taskId: string,
    patch: {
      title?: string;
      description?: string;
      priority?: TaskPriority;
      status?: TaskStatus;
      dueDate?: string | null;
      startTime?: string | null;
      endTime?: string | null;
      statusNote?: string | null;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteTask: (task: TaskItem) => Promise<void>;
}

function getWeekdayFromDateKey(dateKey: string): RoutineDayOfWeek {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() as RoutineDayOfWeek;
}

export function CalendarItemModal(props: CalendarItemModalProps) {
  if (!props.open || typeof document === "undefined") return null;

  const formKey = props.editing
    ? props.editing.source === "routine"
      ? `routine-${props.editing.block.id}`
      : props.editing.source === "event"
        ? `event-${props.editing.event.id}`
        : `task-${props.editing.task.id}`
    : `new-${props.defaults.dateKey}-${props.defaults.startTime}-${props.defaults.initialKind ?? "event"}`;

  return <CalendarItemModalContent key={formKey} {...props} />;
}

function CalendarItemModalContent({
  editing,
  defaults,
  habits,
  resolutionNodes,
  resolutionBoards,
  findRoutineConflicts,
  onClose,
  onCreateRoutine,
  onUpdateRoutine,
  onDeleteRoutine,
  onCreateEvent,
  onUpdateEvent,
  onDeleteEvent,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
}: CalendarItemModalProps) {
  const { formatDate } = useFormatters();
  const isEditing = Boolean(editing);

  const initialKind: CalendarCreateKind = editing
    ? editing.source === "task"
      ? "task"
      : editing.source === "event" && editing.event.kind === "birthday"
        ? "birthday"
        : "event"
    : defaults.initialKind ?? "event";

  const [kind, setKind] = useState<CalendarCreateKind>(initialKind);
  const [title, setTitle] = useState(() => {
    if (!editing) return "";
    if (editing.source === "routine") return editing.block.title;
    if (editing.source === "event") return editing.event.title;
    return editing.task.title;
  });

  const [dateKey, setDateKey] = useState(() => {
    if (!editing) return defaults.dateKey;
    if (editing.source === "event") return editing.event.eventDate;
    if (editing.source === "task") return editing.task.dueDate ?? defaults.dateKey;
    return defaults.dateKey;
  });

  const [hasTime, setHasTime] = useState(() => {
    if (!editing) return initialKind !== "birthday";
    if (editing.source === "routine") return true;
    if (editing.source === "event") return !editing.event.allDay && Boolean(editing.event.startTime);
    return Boolean(editing.task.startTime && editing.task.endTime);
  });

  const [startTime, setStartTime] = useState(() => {
    if (!editing) return defaults.startTime;
    if (editing.source === "routine") return editing.block.startTime;
    if (editing.source === "event") return editing.event.startTime ?? defaults.startTime;
    return editing.task.startTime ?? defaults.startTime;
  });

  const [endTime, setEndTime] = useState(() => {
    if (!editing) return defaults.endTime;
    if (editing.source === "routine") return editing.block.endTime;
    if (editing.source === "event") return editing.event.endTime ?? defaults.endTime;
    return editing.task.endTime ?? defaults.endTime;
  });

  const [repeatWeekly, setRepeatWeekly] = useState(
    () => editing?.source === "routine"
  );
  const [selectedDays, setSelectedDays] = useState<RoutineDayOfWeek[]>(() => {
    if (editing?.source === "routine") return [editing.block.dayOfWeek];
    return [getWeekdayFromDateKey(defaults.dateKey)];
  });

  const [colorVariant, setColorVariant] = useState<RoutineColorVariant>(() => {
    if (editing?.source === "routine") return editing.block.colorVariant;
    if (editing?.source === "event") return editing.event.colorVariant;
    return initialKind === "birthday" ? "lavender" : "peach";
  });

  const [priority, setPriority] = useState<TaskPriority>(() =>
    editing?.source === "task" ? editing.task.priority : "medium"
  );
  const [taskStatus, setTaskStatus] = useState<TaskStatus>(() =>
    editing?.source === "task" ? editing.task.status : "todo"
  );

  const [notes, setNotes] = useState(() => {
    if (!editing) return "";
    if (editing.source === "routine") return editing.block.notes ?? "";
    if (editing.source === "event") return editing.event.notes ?? "";
    return editing.task.statusNote ?? editing.task.description ?? "";
  });

  const [linkedHabitId, setLinkedHabitId] = useState(() =>
    editing?.source === "routine" ? editing.block.linkedHabitId ?? "" : ""
  );
  const [linkedResolutionId, setLinkedResolutionId] = useState(() =>
    editing?.source === "routine" ? editing.block.linkedResolutionId ?? "" : ""
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<RoutineConflict[]>([]);
  const startInputRef = useRef<HTMLInputElement | null>(null);

  const boardTitleById = new Map(resolutionBoards.map((b) => [b.id, b.title]));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saving, onClose]);

  const handleKindChange = (next: CalendarCreateKind) => {
    setKind(next);
    setError(null);
    setConflicts([]);
    if (next === "birthday") {
      setHasTime(false);
      setRepeatWeekly(false);
      setColorVariant("lavender");
    } else if (next === "event") {
      setHasTime(true);
    } else {
      setRepeatWeekly(false);
    }
  };

  const toggleDay = (day: RoutineDayOfWeek) => {
    setConflicts([]);
    setError(null);
    if (editing?.source === "routine") {
      setSelectedDays([day]);
      return;
    }
    setSelectedDays((prev) =>
      prev.includes(day)
        ? prev.length > 1
          ? prev.filter((d) => d !== day)
          : prev
        : [...prev, day].sort((a, b) => a - b)
    );
  };

  const performSave = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Informe um título.");
      return;
    }

    const useTime = kind !== "birthday" && (hasTime || repeatWeekly);
    if (useTime && (!startTime || !endTime || endTime <= startTime)) {
      setError("O horário de término precisa ser maior que o de início.");
      return;
    }

    setSaving(true);
    setError(null);

    let res: { ok: boolean; error?: string };

    if (editing?.source === "routine" || (!isEditing && kind === "event" && repeatWeekly)) {
      if (selectedDays.length === 0) {
        setSaving(false);
        setError("Selecione pelo menos um dia da semana.");
        return;
      }
      if (editing?.source === "routine") {
        res = await onUpdateRoutine(editing.block.id, {
          dayOfWeek: selectedDays[0],
          title: cleanTitle,
          startTime,
          endTime,
          colorVariant,
          notes: notes.trim() ? notes : null,
          linkedHabitId: linkedHabitId || null,
          linkedResolutionId: linkedResolutionId || null,
        });
      } else {
        res = await onCreateRoutine({
          daysOfWeek: selectedDays,
          title: cleanTitle,
          startTime,
          endTime,
          colorVariant,
          notes: notes.trim() ? notes : null,
          linkedHabitId: linkedHabitId || null,
          linkedResolutionId: linkedResolutionId || null,
        });
      }
    } else if (editing?.source === "task" || (!isEditing && kind === "task")) {
      if (editing?.source === "task") {
        res = await onUpdateTask(editing.task.id, {
          title: cleanTitle,
          priority,
          status: taskStatus,
          dueDate: dateKey || null,
          startTime: useTime ? startTime : null,
          endTime: useTime ? endTime : null,
          statusNote: notes.trim() ? notes.trim() : null,
        });
      } else {
        res = await onCreateTask({
          title: cleanTitle,
          priority,
          dueDate: dateKey || null,
          startTime: useTime ? startTime : null,
          endTime: useTime ? endTime : null,
          statusNote: notes.trim() ? notes.trim() : null,
        });
      }
    } else {
      const eventKind = kind === "birthday" ? "birthday" : "event";
      const isAllDay = eventKind === "birthday" || !useTime;
      if (editing?.source === "event") {
        res = await onUpdateEvent(editing.event.id, {
          kind: eventKind,
          title: cleanTitle,
          eventDate: dateKey,
          allDay: isAllDay,
          startTime: isAllDay ? null : startTime,
          endTime: isAllDay ? null : endTime,
          colorVariant,
          notes: notes.trim() ? notes : null,
        });
      } else {
        res = await onCreateEvent({
          kind: eventKind,
          title: cleanTitle,
          eventDate: dateKey,
          allDay: isAllDay,
          startTime: isAllDay ? null : startTime,
          endTime: isAllDay ? null : endTime,
          colorVariant,
          notes: notes.trim() ? notes : null,
        });
      }
    }

    setSaving(false);
    if (!res.ok) {
      setError(res.error || "Não foi possível salvar.");
      return;
    }
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (
      (editing?.source === "routine" || (!isEditing && kind === "event" && repeatWeekly)) &&
      startTime &&
      endTime &&
      endTime > startTime
    ) {
      const found = findRoutineConflicts(
        selectedDays,
        startTime,
        endTime,
        editing?.source === "routine" ? editing.block.id : null
      );
      if (found.length > 0) {
        setConflicts(found);
        return;
      }
    }

    await performSave();
  };

  const handleDelete = async () => {
    if (!editing) return;
    setSaving(true);
    if (editing.source === "routine") {
      await onDeleteRoutine(editing.block);
    } else if (editing.source === "event") {
      await onDeleteEvent(editing.event);
    } else {
      await onDeleteTask(editing.task);
    }
    setSaving(false);
    onClose();
  };

  const modalTitle = isEditing
    ? editing?.source === "task"
      ? "Editar tarefa"
      : editing?.source === "event" && editing.event.kind === "birthday"
        ? "Editar aniversário"
        : editing?.source === "routine"
          ? "Editar bloco recorrente"
          : "Editar evento"
    : "Adicionar ao Calendário";

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={modalTitle}
        onClick={(e) => e.stopPropagation()}
        className="animate-msg-in flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-popover)] sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-editorial text-lg font-medium text-[var(--ink-primary)] sm:text-xl">
              {modalTitle}
            </h2>
            <p className="mt-0.5 text-xs tabular-nums text-[var(--ink-secondary)]">
              {repeatWeekly
                ? "Bloco recorrente na sua rotina semanal"
                : `Data: ${formatDate(dateKey)}`}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label={`Fechar ${modalTitle}`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] disabled:opacity-40"
          >
            <X aria-hidden={true} className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
            {/* Seletor de tipo estilo Google Agenda (apenas na criacao) */}
            {!isEditing && (
              <div
                role="tablist"
                aria-label="Tipo de item"
                className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1 text-xs"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={kind === "task"}
                  onClick={() => handleKindChange("task")}
                  className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg font-semibold transition ${
                    kind === "task"
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <CheckSquare aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Tarefa</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={kind === "event"}
                  onClick={() => handleKindChange("event")}
                  className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg font-semibold transition ${
                    kind === "event"
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <CalendarDays aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Evento</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={kind === "birthday"}
                  onClick={() => handleKindChange("birthday")}
                  className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg font-semibold transition ${
                    kind === "birthday"
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Cake aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Aniversário</span>
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--clay-ink)]"
              >
                {error}
              </div>
            )}

            {/* Alerta de conflito de horario */}
            {conflicts.length > 0 && (
              <div
                role="alert"
                className="space-y-3 rounded-2xl border border-[var(--honey-border)] bg-[var(--honey-bg)] p-3.5 text-xs text-[var(--honey-ink)]"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    aria-hidden={true}
                    className="mt-0.5 h-4 w-4 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-semibold">Conflito de horário</p>
                    <p className="leading-relaxed">
                      Colide com{" "}
                      <strong>
                        {conflicts[0].block.title} ({conflicts[0].dayShort},{" "}
                        {conflicts[0].block.startTime} -{" "}
                        {conflicts[0].block.endTime})
                      </strong>
                      {conflicts.length > 1
                        ? ` e mais ${conflicts.length - 1}`
                        : ""}
                      .
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setConflicts([]);
                      startInputRef.current?.focus();
                    }}
                    className="min-h-[36px] flex-1 rounded-xl border border-[var(--honey-border)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)]"
                  >
                    Ajustar horário
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void performSave()}
                    className="min-h-[36px] flex-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-ink)]"
                  >
                    Sobrepor mesmo assim
                  </button>
                </div>
              </div>
            )}

            {/* Titulo */}
            <div className="space-y-1">
              <label
                htmlFor="cal-item-title"
                className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                {kind === "birthday"
                  ? "Nome / Aniversário"
                  : kind === "task"
                    ? "Título da tarefa"
                    : "Título do evento"}
              </label>
              <input
                id="cal-item-title"
                type="text"
                required
                maxLength={160}
                placeholder={
                  kind === "birthday"
                    ? "Ex.: Aniversário da Ana"
                    : kind === "task"
                      ? "Ex.: Enviar relatório"
                      : "Ex.: Trabalho focado"
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
            </div>

            {/* Data (para itens nao recorrentes) */}
            {!repeatWeekly && (
              <div className="space-y-1">
                <label
                  htmlFor="cal-item-date"
                  className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                >
                  Data
                </label>
                <input
                  id="cal-item-date"
                  type="date"
                  required={kind !== "task"}
                  value={dateKey}
                  onChange={(e) => setDateKey(e.target.value)}
                  className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                />
              </div>
            )}

            {/* Toggle de horario opcional para Tarefa ou Evento pontual */}
            {kind !== "birthday" && !repeatWeekly && (
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs font-medium text-[var(--ink-primary)]">
                <input
                  type="checkbox"
                  checked={hasTime}
                  onChange={(e) => setHasTime(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>
                  {kind === "task"
                    ? "Definir horário na grade do dia"
                    : "Definir horário específico (desmarque para dia inteiro)"}
                </span>
              </label>
            )}

            {/* Horarios Inicio e Fim */}
            {kind !== "birthday" && (hasTime || repeatWeekly) && (
              <div className="grid min-w-0 grid-cols-2 gap-3">
                <div className="min-w-0 space-y-1">
                  <label
                    htmlFor="cal-start-time"
                    className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Início
                  </label>
                  <input
                    ref={startInputRef}
                    id="cal-start-time"
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => {
                      setStartTime(e.target.value);
                      setConflicts([]);
                    }}
                    className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs tabular-nums text-[var(--ink-primary)]"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <label
                    htmlFor="cal-end-time"
                    className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Término
                  </label>
                  <input
                    id="cal-end-time"
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => {
                      setEndTime(e.target.value);
                      setConflicts([]);
                    }}
                    className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs tabular-nums text-[var(--ink-primary)]"
                  />
                </div>
              </div>
            )}

            {/* Recorrencia semanal (Evento novo) */}
            {!isEditing && kind === "event" && (
              <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[var(--ink-primary)]">
                  <input
                    type="checkbox"
                    checked={repeatWeekly}
                    onChange={(e) => {
                      setRepeatWeekly(e.target.checked);
                      if (e.target.checked) setHasTime(true);
                      setConflicts([]);
                    }}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  <span>Repetir toda semana (Rotina Semanal)</span>
                </label>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Aparece automaticamente em todas as semanas e meses futuros no Calendário sem poluir a Lista.
                </p>
              </div>
            )}

            {/* Dias da semana (se recorrente) */}
            {repeatWeekly && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                    {editing?.source === "routine"
                      ? "Dia da semana"
                      : "Repetir nos dias"}
                  </span>
                  {editing?.source !== "routine" && (
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedDays([1, 2, 3, 4, 5])}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]"
                      >
                        Seg a Sex
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDays([0, 1, 2, 3, 4, 5, 6])}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]"
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDays([0, 6])}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]"
                      >
                        Fim de sem.
                      </button>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {ROUTINE_DAYS.map((d) => {
                    const active = selectedDays.includes(d.day);
                    return (
                      <button
                        key={d.day}
                        type="button"
                        onClick={() => toggleDay(d.day)}
                        aria-pressed={active}
                        className={`flex min-h-[36px] items-center justify-center rounded-xl border text-[11px] font-semibold transition ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Prioridade e Status (Tarefa) */}
            {kind === "task" && (
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-1">
                  <label
                    htmlFor="cal-task-priority"
                    className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Prioridade
                  </label>
                  <select
                    id="cal-task-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                  >
                    <option value="low">Baixa</option>
                    <option value="medium">Média</option>
                    <option value="high">Alta</option>
                  </select>
                </div>

                {editing?.source === "task" && (
                  <div className="min-w-0 space-y-1">
                    <label
                      htmlFor="cal-task-status"
                      className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Status
                    </label>
                    <select
                      id="cal-task-status"
                      value={taskStatus}
                      onChange={(e) => setTaskStatus(e.target.value as TaskStatus)}
                      className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                    >
                      <option value="todo">A fazer</option>
                      <option value="in_progress">Em andamento</option>
                      <option value="done">Concluída</option>
                      <option value="not_done">Não concluída</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Aviso de repeticao anual para Aniversario */}
            {kind === "birthday" && (
              <div
                style={{
                  backgroundColor: "var(--routine-lavender-bg)",
                  borderColor: "var(--routine-lavender-border)",
                  color: "var(--routine-lavender-ink)",
                }}
                className="rounded-xl border px-3.5 py-2.5 text-xs font-medium"
              >
                Aniversários ficam destacados no topo do dia e se repetem automaticamente todo ano na mesma data.
              </div>
            )}

            {/* Seletor de Cor (Evento e Aniversario) */}
            {kind !== "task" && (
              <div className="space-y-1.5">
                <span className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                  Cor
                </span>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {ROUTINE_COLOR_VARIANTS.map((variant) => {
                    const meta = ROUTINE_COLOR_META[variant];
                    const active = colorVariant === variant;
                    return (
                      <button
                        key={variant}
                        type="button"
                        onClick={() => setColorVariant(variant)}
                        aria-pressed={active}
                        style={{
                          backgroundColor: meta.bgVar,
                          borderColor: active ? meta.barVar : meta.borderVar,
                          color: meta.inkVar,
                        }}
                        className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-semibold transition ${
                          active ? "ring-1 ring-[var(--accent)]" : "opacity-85"
                        }`}
                      >
                        <span
                          aria-hidden={true}
                          style={{ backgroundColor: meta.barVar }}
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                        />
                        <span className="truncate">{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Vinculos opcionais (blocos recorrentes) */}
            {repeatWeekly && (
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-1">
                  <label
                    htmlFor="cal-linked-habit"
                    className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Vincular a um Hábito
                  </label>
                  <select
                    id="cal-linked-habit"
                    value={linkedHabitId}
                    onChange={(e) => setLinkedHabitId(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                  >
                    <option value="">Nenhum</option>
                    {habits.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0 space-y-1">
                  <label
                    htmlFor="cal-linked-res"
                    className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Vincular a uma Resolução
                  </label>
                  <select
                    id="cal-linked-res"
                    value={linkedResolutionId}
                    onChange={(e) => setLinkedResolutionId(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                  >
                    <option value="">Nenhuma</option>
                    {resolutionNodes.map((n) => {
                      const bName = boardTitleById.get(n.boardId);
                      return (
                        <option key={n.id} value={n.id}>
                          {n.title}
                          {bName ? ` (${bName})` : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
            )}

            {/* Observacoes */}
            <div className="space-y-1">
              <label
                htmlFor="cal-item-notes"
                className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                {kind === "task" && taskStatus === "not_done"
                  ? "Motivo / Observação (Não concluída)"
                  : "Observações (opcional)"}
              </label>
              <textarea
                id="cal-item-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  kind === "birthday"
                    ? "Ideia de presente..."
                    : "Detalhes ou anotação..."
                }
                className="w-full min-w-0 resize-y rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 sm:px-6">
            <div>
              {isEditing && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDelete()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--clay-ink)] transition hover:bg-[var(--clay-bg)] disabled:opacity-40"
                >
                  <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Excluir</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--ink-secondary)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 aria-hidden={true} className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check aria-hidden={true} className="h-3.5 w-3.5" />
                )}
                <span>{saving ? "Salvando..." : "Salvar"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
