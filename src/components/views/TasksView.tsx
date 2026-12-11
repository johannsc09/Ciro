"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Columns3,
  FileText,
  GripVertical,
  List,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { useCalendar } from "@/hooks/useCalendar";
import { useRoutine } from "@/hooks/useRoutine";
import { useFormatters } from "@/hooks/useFormatters";
import { getSaoPauloNowInfo, ROUTINE_DAYS } from "@/lib/routine/helpers";
import {
  ARCHIVED_TASK_RETENTION_DAYS,
  getArchivedTaskDaysRemaining,
  isArchivedTaskExpired,
  isTaskFinishedInPastDay,
  isTaskInArchive,
} from "@/lib/tasks/archive";
import {
  formatRecurrenceSummary,
  getNextOccurrenceOnOrAfter,
  getTaskRule,
  getWeekdayForDateKey,
  isTaskActiveOnDate,
  isTaskRecurring,
  shiftDateKey,
} from "@/lib/recurrence";
import { UnifiedCalendarPanel } from "@/components/tasks/UnifiedCalendarPanel";
import {
  CalendarItemModal,
  type CalendarEditingTarget,
} from "@/components/tasks/CalendarItemModal";
import { RecurrenceScopeModal } from "@/components/tasks/RecurrenceScopeModal";
import type { TaskItem, TaskPriority, TaskStatus } from "@/types/domain";

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  high: "bg-[var(--clay-bg)] text-[var(--clay-ink)] border-[var(--clay-border)]",
  medium:
    "bg-[var(--honey-bg)] text-[var(--honey-ink)] border-[var(--honey-border)]",
  low: "bg-[var(--mist-bg)] text-[var(--mist-ink)] border-[var(--mist-border)]",
};

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  high: "Alta",
  medium: "Média",
  low: "Baixa",
};

type TaskDateFilterMode = "day" | "week" | "all" | "undated";

interface TaskDisplayEntry {
  key: string;
  task: TaskItem;
  occurrenceDate: string | null;
  effectiveStatus: TaskStatus;
  effectiveNote: string | null;
  isRecurring: boolean;
}

function isFinishedInPastDay(task: TaskItem, todayKey: string): boolean {
  return isTaskFinishedInPastDay(task, todayKey);
}

export function TasksView() {
  const {
    data,
    patchData,
    archiveTasksOptimistic,
    deleteTasksBatchOptimistic,
    tasksSubTab,
    setTasksSubTab,
  } = useTony();
  const {
    habits,
    resolutionNodes,
    resolutionBoards,
    findConflicts,
    createBlocks,
    updateBlockWithScope,
    deleteBlockWithScope,
  } = useRoutine();
  const {
    tasks: allTasks,
    getTaskStatusOnDate,
    getTaskNoteOnDate,
    setTaskStatusForDate,
    createEvent,
    updateEventWithScope,
    deleteEventWithScope,
    createCalendarTask,
    updateTaskWithScope,
    deleteCalendarTask,
    deleteTaskWithScope,
  } = useCalendar();
  const { formatDate, formatTimeRange } = useFormatters();
  const viewMode = tasksSubTab;
  const setViewMode = setTasksSubTab;

  const todayKey = useMemo(() => getSaoPauloNowInfo().dateKey, []);
  const tomorrowKey = useMemo(() => shiftDateKey(todayKey, 1), [todayKey]);
  const yesterdayKey = useMemo(() => shiftDateKey(todayKey, -1), [todayKey]);

  // Navegacao multi-dia compartilhada entre Lista e Kanban (padrao: Todas, mostrando automaticamente tarefas de todos os dias do calendario)
  const [filterMode, setFilterMode] = useState<TaskDateFilterMode>("all");
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);

  // Formulario rapido
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [customDueDate, setCustomDueDate] = useState<string | null>(null);

  // Drag-and-drop Kanban (somente no PC)
  const [isDesktopPointer, setIsDesktopPointer] = useState(false);
  const [draggedEntryKey, setDraggedEntryKey] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

  // Gaveta escondida de Arquivo / Historico (retencao maxima de 30 dias + selecao em lote)
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveFilter, setArchiveFilter] = useState<
    "all" | "done" | "not_done"
  >("all");
  const [selectedArchivedIds, setSelectedArchivedIds] = useState<string[]>([]);

  // Modal rapido para marcar "Nao concluida" com observacao
  const [notDoneTarget, setNotDoneTarget] = useState<TaskDisplayEntry | null>(
    null
  );
  const [notDoneNote, setNotDoneNote] = useState("");

  // Modal de escopo ao excluir tarefa recorrente na Lista/Kanban
  const [pendingDeleteEntry, setPendingDeleteEntry] =
    useState<TaskDisplayEntry | null>(null);

  // Modal completo (para criar/editar tarefa com horario e recorrencia)
  const [fullModalOpen, setFullModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] =
    useState<CalendarEditingTarget | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(pointer: fine) and (min-width: 768px)");
    const sync = () => setIsDesktopPointer(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const autoArchive = data?.profile.autoArchiveTasks ?? true;

  // Separa atrasadas em aberto, arquivadas e contador de sem data
  const { overdueOpenTasks, archivedTasks, undatedCount } = useMemo(() => {
    const overdue: TaskItem[] = [];
    const archived: TaskItem[] = [];
    let undated = 0;

    for (const t of allTasks) {
      const recurring = isTaskRecurring(t);
      if (isArchivedTaskExpired(t, autoArchive, todayKey)) {
        continue;
      }
      if (isTaskInArchive(t, autoArchive, todayKey)) {
        archived.push(t);
        continue;
      }
      if (
        !recurring &&
        (t.status === "todo" || t.status === "in_progress") &&
        t.dueDate &&
        t.dueDate < todayKey
      ) {
        overdue.push(t);
      }
      if (!recurring && !t.dueDate) {
        undated += 1;
      }
    }

    return {
      overdueOpenTasks: overdue,
      archivedTasks: archived,
      undatedCount: undated,
    };
  }, [allTasks, autoArchive, todayKey]);

  // Monta as entradas exibidas na Lista e no Kanban conforme o modo de data selecionado
  const visibleEntries = useMemo<TaskDisplayEntry[]>(() => {
    const entries: TaskDisplayEntry[] = [];

    if (filterMode === "day") {
      const isPastDay = selectedDate < todayKey;
      for (const t of allTasks) {
        const recurring = isTaskRecurring(t);
        if (isArchivedTaskExpired(t, autoArchive, todayKey)) continue;
        if (!isPastDay && t.archived) continue;
        if (!isTaskActiveOnDate(t, selectedDate)) continue;
        entries.push({
          key: `${t.id}::${selectedDate}`,
          task: t,
          occurrenceDate: selectedDate,
          effectiveStatus: getTaskStatusOnDate(t, selectedDate),
          effectiveNote: getTaskNoteOnDate(t, selectedDate),
          isRecurring: recurring,
        });
      }
      return entries;
    }

    if (filterMode === "week") {
      const weekDates = Array.from({ length: 7 }, (_, i) =>
        shiftDateKey(todayKey, i)
      );
      for (const dk of weekDates) {
        for (const t of allTasks) {
          if (t.archived) continue;
          if (!isTaskActiveOnDate(t, dk)) continue;
          entries.push({
            key: `${t.id}::${dk}`,
            task: t,
            occurrenceDate: dk,
            effectiveStatus: getTaskStatusOnDate(t, dk),
            effectiveNote: getTaskNoteOnDate(t, dk),
            isRecurring: isTaskRecurring(t),
          });
        }
      }
      return entries;
    }

    if (filterMode === "undated") {
      for (const t of allTasks) {
        if (t.archived) continue;
        if (isTaskRecurring(t)) continue;
        if (t.dueDate) continue;
        if (autoArchive && isFinishedInPastDay(t, todayKey)) continue;
        entries.push({
          key: `${t.id}::none`,
          task: t,
          occurrenceDate: null,
          effectiveStatus: t.status,
          effectiveNote: t.statusNote ?? (t.description || null),
          isRecurring: false,
        });
      }
      return entries;
    }

    // filterMode === "all"
    for (const t of allTasks) {
      const recurring = isTaskRecurring(t);
      if (isArchivedTaskExpired(t, autoArchive, todayKey)) continue;
      if (isTaskInArchive(t, autoArchive, todayKey)) continue;
      if (recurring) {
        const nextDate = getNextOccurrenceOnOrAfter(getTaskRule(t), todayKey);
        if (!nextDate) continue;
        entries.push({
          key: `${t.id}::${nextDate}`,
          task: t,
          occurrenceDate: nextDate,
          effectiveStatus: getTaskStatusOnDate(t, nextDate),
          effectiveNote: getTaskNoteOnDate(t, nextDate),
          isRecurring: true,
        });
      } else {
        entries.push({
          key: `${t.id}::${t.dueDate ?? "none"}`,
          task: t,
          occurrenceDate: t.dueDate ?? null,
          effectiveStatus: t.status,
          effectiveNote: t.statusNote ?? (t.description || null),
          isRecurring: false,
        });
      }
    }

    return entries.sort((a, b) => {
      if (a.occurrenceDate && b.occurrenceDate) {
        return a.occurrenceDate.localeCompare(b.occurrenceDate);
      }
      if (a.occurrenceDate) return -1;
      if (b.occurrenceDate) return 1;
      return b.task.createdAt.localeCompare(a.task.createdAt);
    });
  }, [
    allTasks,
    autoArchive,
    filterMode,
    getTaskNoteOnDate,
    getTaskStatusOnDate,
    selectedDate,
    todayKey,
  ]);

  const finishedArchivableIds = useMemo(() => {
    const ids = new Set<string>();
    for (const e of visibleEntries) {
      if (
        !e.isRecurring &&
        !e.task.archived &&
        (e.effectiveStatus === "done" || e.effectiveStatus === "not_done")
      ) {
        ids.add(e.task.id);
      }
    }
    return Array.from(ids);
  }, [visibleEntries]);

  const filteredArchivedTasks = useMemo(() => {
    if (archiveFilter === "all") return archivedTasks;
    return archivedTasks.filter((t) => t.status === archiveFilter);
  }, [archiveFilter, archivedTasks]);

  const validSelectedArchivedIdSet = useMemo(() => {
    const visibleIds = new Set(filteredArchivedTasks.map((t) => t.id));
    return new Set(selectedArchivedIds.filter((id) => visibleIds.has(id)));
  }, [filteredArchivedTasks, selectedArchivedIds]);

  const allFilteredArchivedSelected =
    filteredArchivedTasks.length > 0 &&
    validSelectedArchivedIdSet.size === filteredArchivedTasks.length;

  const toggleArchiveSelection = (taskId: string) => {
    setSelectedArchivedIds((prev) =>
      prev.includes(taskId)
        ? prev.filter((id) => id !== taskId)
        : [...prev, taskId]
    );
  };

  const toggleSelectAllArchived = () => {
    if (allFilteredArchivedSelected) {
      setSelectedArchivedIds([]);
    } else {
      setSelectedArchivedIds(filteredArchivedTasks.map((t) => t.id));
    }
  };

  const handleDeleteSelectedArchived = async () => {
    if (validSelectedArchivedIdSet.size === 0) return;
    const targets = filteredArchivedTasks.filter((t) =>
      validSelectedArchivedIdSet.has(t.id)
    );
    setSelectedArchivedIds([]);
    await deleteTasksBatchOptimistic(targets);
  };

  // Agrupamento por data para os modos "Esta semana" e "Todas" na Lista
  const groupedListSections = useMemo(() => {
    const overdueIdSet = new Set(overdueOpenTasks.map((t) => t.id));
    const baseEntries =
      filterMode === "all"
        ? visibleEntries.filter(
            (e) => e.isRecurring || !overdueIdSet.has(e.task.id)
          )
        : visibleEntries;

    if (filterMode === "day" || filterMode === "undated") {
      return [{ groupKey: "single", label: null as string | null, items: baseEntries }];
    }

    const groups = new Map<string, TaskDisplayEntry[]>();
    for (const entry of baseEntries) {
      const gk = entry.occurrenceDate ?? "__undated__";
      const list = groups.get(gk) ?? [];
      list.push(entry);
      groups.set(gk, list);
    }

    const sortedKeys = Array.from(groups.keys()).sort((a, b) => {
      if (a === "__undated__") return 1;
      if (b === "__undated__") return -1;
      return a.localeCompare(b);
    });

    return sortedKeys.map((gk) => {
      let label: string;
      if (gk === "__undated__") {
        label = "Sem data definida";
      } else {
        const wd = ROUTINE_DAYS[getWeekdayForDateKey(gk)]?.full ?? "";
        const rel =
          gk === todayKey
            ? "Hoje"
            : gk === tomorrowKey
              ? "Amanhã"
              : gk === yesterdayKey
                ? "Ontem"
                : wd;
        label = `${rel} · ${formatDate(gk)}`;
      }
      return {
        groupKey: gk,
        label,
        items: groups.get(gk) ?? [],
      };
    });
  }, [
    filterMode,
    formatDate,
    overdueOpenTasks,
    todayKey,
    tomorrowKey,
    visibleEntries,
    yesterdayKey,
  ]);

  const formDueDateValue =
    customDueDate !== null
      ? customDueDate
      : filterMode === "day"
        ? selectedDate
        : "";

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const due = formDueDateValue || null;
    setTitle("");
    setCustomDueDate(null);
    await createCalendarTask({
      title: cleanTitle,
      priority,
      dueDate: due,
    });
  };

  const setEntryStatus = (
    entry: TaskDisplayEntry,
    status: TaskStatus,
    statusNote?: string | null
  ) => {
    void setTaskStatusForDate(
      entry.task,
      entry.occurrenceDate ?? todayKey,
      status,
      statusNote
    );
  };

  const rescheduleTaskToToday = async (task: TaskItem) => {
    patchData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === task.id
          ? { ...t, dueDate: todayKey, updatedAt: new Date().toISOString() }
          : t
      ),
    }));
    await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dueDate: todayKey }),
    });
  };

  const restoreArchivedTask = async (task: TaskItem) => {
    const needsDateLift = task.dueDate && task.dueDate < todayKey;
    patchData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === task.id
          ? {
              ...t,
              archived: false,
              status: "todo",
              dueDate: needsDateLift ? todayKey : t.dueDate,
              updatedAt: new Date().toISOString(),
            }
          : t
      ),
    }));
    await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        archived: false,
        status: "todo",
        ...(needsDateLift ? { dueDate: todayKey } : {}),
      }),
    });
  };

  const handleDeleteEntry = (entry: TaskDisplayEntry) => {
    if (entry.isRecurring) {
      setPendingDeleteEntry(entry);
    } else {
      void deleteCalendarTask(entry.task);
    }
  };

  const openNotDoneModal = (entry: TaskDisplayEntry) => {
    setNotDoneTarget(entry);
    setNotDoneNote(entry.effectiveNote ?? "");
  };

  const confirmNotDone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!notDoneTarget) return;
    const clean = notDoneNote.trim() || null;
    setEntryStatus(notDoneTarget, "not_done", clean);
    setNotDoneTarget(null);
    setNotDoneNote("");
  };

  const handleOrganizeFinished = () => {
    if (finishedArchivableIds.length === 0) return;
    void archiveTasksOptimistic(finishedArchivableIds, true);
  };

  const selectedDayLabel = useMemo(() => {
    if (selectedDate === todayKey) return `Hoje · ${formatDate(selectedDate)}`;
    if (selectedDate === tomorrowKey) {
      return `Amanhã · ${formatDate(selectedDate)}`;
    }
    if (selectedDate === yesterdayKey) {
      return `Ontem · ${formatDate(selectedDate)}`;
    }
    const wd = ROUTINE_DAYS[getWeekdayForDateKey(selectedDate)]?.short ?? "";
    return `${wd} · ${formatDate(selectedDate)}`;
  }, [formatDate, selectedDate, todayKey, tomorrowKey, yesterdayKey]);

  const showOverdueBlock =
    overdueOpenTasks.length > 0 &&
    ((filterMode === "day" && selectedDate === todayKey) ||
      filterMode === "all");

  return (
    <div className="h-full overflow-x-hidden overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Cabecalho: Agenda (Calendario em 1o lugar!) */}
        <div className="ciro-reveal ciro-reveal-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              Agenda
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Calendário unificado com rotina, eventos, aniversários, Lista e Kanban.
            </p>
          </div>
          <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                viewMode === "calendar"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Calendar aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Calendário</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                viewMode === "list"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <List aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Lista</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                viewMode === "kanban"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Columns3 aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Kanban</span>
            </button>
          </div>
        </div>

        {/* Sub-aba Calendario Unificado */}
        {viewMode === "calendar" && <UnifiedCalendarPanel />}

        {/* Sub-abas Lista e Kanban */}
        {viewMode !== "calendar" && (
          <>
            {/* Barra de navegacao por datas e periodos (multi-dia) */}
            <div className="ciro-reveal ciro-reveal-2 flex w-full min-w-0 flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              {/* Seletor de dia especifico (< data >) */}
              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setFilterMode("day");
                    setSelectedDate((prev) => shiftDateKey(prev, -1));
                    setCustomDueDate(null);
                  }}
                  aria-label="Dia anterior"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] transition hover:border-[var(--border-strong)]"
                >
                  <ChevronLeft aria-hidden={true} className="h-4 w-4" />
                </button>

                <div className="relative min-w-0 flex-1 sm:w-44 sm:flex-none">
                  <input
                    aria-label="Escolher data para visualizar tarefas"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      setSelectedDate(e.target.value);
                      setFilterMode("day");
                      setCustomDueDate(null);
                    }}
                    className="block min-h-[36px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-semibold tabular-nums text-[var(--ink-primary)]"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setFilterMode("day");
                    setSelectedDate((prev) => shiftDateKey(prev, 1));
                    setCustomDueDate(null);
                  }}
                  aria-label="Próximo dia"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] transition hover:border-[var(--border-strong)]"
                >
                  <ChevronRight aria-hidden={true} className="h-4 w-4" />
                </button>
              </div>

              {/* Chips rapidos: Todas | Hoje | Esta semana | Sem data */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setFilterMode("all");
                    setCustomDueDate(null);
                  }}
                  className={`min-h-[34px] rounded-xl border px-3 py-1 font-semibold transition ${
                    filterMode === "all"
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Todas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(todayKey);
                    setFilterMode("day");
                    setCustomDueDate(null);
                  }}
                  className={`min-h-[34px] rounded-xl border px-3 py-1 font-semibold transition ${
                    filterMode === "day" && selectedDate === todayKey
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Hoje
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFilterMode("week");
                    setCustomDueDate(null);
                  }}
                  className={`min-h-[34px] rounded-xl border px-3 py-1 font-semibold transition ${
                    filterMode === "week"
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Esta semana
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFilterMode("undated");
                    setCustomDueDate("");
                  }}
                  className={`min-h-[34px] rounded-xl border px-3 py-1 font-semibold transition ${
                    filterMode === "undated"
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Sem data{undatedCount > 0 ? ` (${undatedCount})` : ""}
                </button>
              </div>
            </div>

            {/* Formulario de criacao rapida de tarefa */}
            <form
              onSubmit={handleAdd}
              className="ciro-reveal ciro-reveal-2 w-full min-w-0 space-y-2.5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            >
              <div className="grid min-w-0 items-end gap-2.5 sm:grid-cols-6">
                <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
                  <label
                    htmlFor="task-title"
                    className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Tarefa
                  </label>
                  <input
                    id="task-title"
                    type="text"
                    required
                    placeholder="Ex.: Enviar relatório"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                  <label
                    htmlFor="task-priority"
                    className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Prioridade
                  </label>
                  <select
                    id="task-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                  >
                    <option value="low">Baixa</option>
                    <option value="medium">Média</option>
                    <option value="high">Alta</option>
                  </select>
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                  <label
                    htmlFor="task-due-date"
                    className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Prazo (opcional)
                  </label>
                  <input
                    id="task-due-date"
                    type="date"
                    value={formDueDateValue}
                    onChange={(e) => setCustomDueDate(e.target.value)}
                    className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                  />
                </div>

                <button
                  type="submit"
                  className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Criar Tarefa</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingTarget(null);
                    setFullModalOpen(true);
                  }}
                  className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <Repeat aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Recorrente</span>
                </button>
              </div>
            </form>

            {/* Barra de Contexto + Organizacao + Botao da Aba Escondida (Arquivo) */}
            <div className="ciro-reveal ciro-reveal-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[11px] text-[var(--ink-secondary)]">
                {filterMode === "day" ? (
                  <>
                    <strong className="text-[var(--ink-primary)]">
                      {selectedDayLabel}
                    </strong>{" "}
                    · {visibleEntries.length}{" "}
                    {visibleEntries.length === 1 ? "tarefa" : "tarefas"}
                    {selectedDate < todayKey && " (incluindo histórico do dia)"}
                  </>
                ) : filterMode === "week" ? (
                  <>
                    <strong className="text-[var(--ink-primary)]">
                      Próximos 7 dias
                    </strong>{" "}
                    · {visibleEntries.length}{" "}
                    {visibleEntries.length === 1 ? "tarefa" : "tarefas"}
                  </>
                ) : filterMode === "undated" ? (
                  <>
                    <strong className="text-[var(--ink-primary)]">
                      Sem data
                    </strong>{" "}
                    · {visibleEntries.length}{" "}
                    {visibleEntries.length === 1 ? "tarefa" : "tarefas"}
                  </>
                ) : (
                  <>
                    Mostrando{" "}
                    <strong className="text-[var(--ink-primary)]">
                      {visibleEntries.length}
                    </strong>{" "}
                    {visibleEntries.length === 1
                      ? "tarefa ativa"
                      : "tarefas ativas"}
                    {autoArchive &&
                      " · Finalizadas de dias anteriores arquivam automaticamente"}
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {finishedArchivableIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleOrganizeFinished}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    <Archive aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>
                      Organizar finalizadas ({finishedArchivableIds.length})
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setArchiveOpen((prev) => !prev)}
                  aria-expanded={archiveOpen}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                    archiveOpen
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Archive aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Arquivo ({archivedTasks.length})</span>
                </button>
              </div>
            </div>

            {/* Bloco compacto de Atrasadas em aberto com acoes rapidas */}
            {showOverdueBlock && (
              <section
                aria-label="Tarefas atrasadas"
                className="ciro-reveal ciro-reveal-2 w-full min-w-0 space-y-2.5 overflow-hidden rounded-2xl border border-[var(--honey-border)] bg-[var(--honey-bg)] p-4 text-[var(--honey-ink)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <AlertCircle aria-hidden={true} className="h-4 w-4 shrink-0" />
                    <span>
                      Atrasadas em aberto ({overdueOpenTasks.length})
                    </span>
                  </div>
                  <span className="text-[11px] opacity-85">
                    Reagende para hoje, marque como Não concluída ou arquive.
                  </span>
                </div>

                <div className="space-y-2">
                  {overdueOpenTasks.map((t) => {
                    const entry: TaskDisplayEntry = {
                      key: `${t.id}::${t.dueDate ?? todayKey}`,
                      task: t,
                      occurrenceDate: t.dueDate ?? todayKey,
                      effectiveStatus: t.status,
                      effectiveNote: t.statusNote ?? (t.description || null),
                      isRecurring: false,
                    };
                    return (
                      <div
                        key={t.id}
                        className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--honey-border)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[var(--ink-primary)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="break-words text-xs font-semibold [overflow-wrap:anywhere]">
                            {t.title}
                          </div>
                          {t.dueDate && (
                            <div className="text-[11px] tabular-nums text-[var(--ink-secondary)]">
                              Prazo: {formatDate(t.dueDate)}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void rescheduleTaskToToday(t)}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                          >
                            <CalendarClock aria-hidden={true} className="h-3 w-3" />
                            <span>Mover p/ hoje</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEntryStatus(entry, "done")}
                            className="min-h-[30px] rounded-lg border border-[var(--sage-border)] bg-[var(--sage-bg)] px-2.5 text-[11px] font-semibold text-[var(--sage-ink)]"
                          >
                            Concluir
                          </button>
                          <button
                            type="button"
                            onClick={() => openNotDoneModal(entry)}
                            className="min-h-[30px] rounded-lg border border-[var(--clay-border)] bg-[var(--clay-bg)] px-2.5 text-[11px] font-semibold text-[var(--clay-ink)]"
                          >
                            Não concluída
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void archiveTasksOptimistic([t.id], true)
                            }
                            aria-label={`Arquivar ${t.title}`}
                            className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                          >
                            <Archive aria-hidden={true} className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Gaveta escondida: Arquivo / Historico (retencao max 30 dias + selecao em lote) */}
            {archiveOpen && (
              <section
                aria-label="Arquivo de tarefas"
                className="w-full min-w-0 space-y-3 overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                  <div>
                    <h2 className="font-editorial text-base font-medium text-[var(--ink-primary)]">
                      Arquivo e Histórico
                    </h2>
                    <p className="text-[11px] text-[var(--ink-secondary)]">
                      Itens arquivados permanecem aqui por até {ARCHIVED_TASK_RETENTION_DAYS} dias e são excluídos automaticamente depois desse prazo.
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11px]">
                    {(
                      [
                        ["all", "Todas"],
                        ["done", "Concluídas"],
                        ["not_done", "Não concluídas"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setArchiveFilter(key)}
                        className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                          archiveFilter === key
                            ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "text-[var(--ink-secondary)]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Barra de selecao em lote no Arquivo */}
                {filteredArchivedTasks.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={toggleSelectAllArchived}
                        className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      >
                        <span>
                          {allFilteredArchivedSelected
                            ? "Desmarcar tudo"
                            : `Selecionar tudo (${filteredArchivedTasks.length})`}
                        </span>
                      </button>
                      {validSelectedArchivedIdSet.size > 0 && (
                        <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                          {validSelectedArchivedIdSet.size}{" "}
                          {validSelectedArchivedIdSet.size === 1
                            ? "selecionada"
                            : "selecionadas"}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={validSelectedArchivedIdSet.size === 0}
                      onClick={() => void handleDeleteSelectedArchived()}
                      className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-[var(--clay-border)] bg-[var(--clay-bg)] px-2.5 text-[11px] font-semibold text-[var(--clay-ink)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                      <span>
                        Excluir selecionadas
                        {validSelectedArchivedIdSet.size > 0
                          ? ` (${validSelectedArchivedIdSet.size})`
                          : ""}
                      </span>
                    </button>
                  </div>
                )}

                {filteredArchivedTasks.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--ink-muted)]">
                    Nenhuma tarefa neste filtro do arquivo.
                  </p>
                ) : (
                  <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                    {filteredArchivedTasks.map((t) => {
                      const isSelected = validSelectedArchivedIdSet.has(t.id);
                      const daysLeft = getArchivedTaskDaysRemaining(t, todayKey);
                      const expiryLabel =
                        daysLeft <= 0
                          ? "Expira hoje"
                          : daysLeft === 1
                            ? "Expira em 1 dia"
                            : `Expira em ${daysLeft} dias`;
                      return (
                        <div
                          key={t.id}
                          className={`flex w-full min-w-0 flex-wrap items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 transition ${
                            isSelected
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]/30"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleArchiveSelection(t.id)}
                              aria-label={`Selecionar tarefa arquivada ${t.title}`}
                              className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded accent-[var(--accent)]"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                    t.status === "done"
                                      ? "bg-[var(--sage-bg)] text-[var(--sage-ink)]"
                                      : t.status === "not_done"
                                        ? "bg-[var(--clay-bg)] text-[var(--clay-ink)]"
                                        : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                                  }`}
                                >
                                  {t.status === "done"
                                    ? "Concluída"
                                    : t.status === "not_done"
                                      ? "Não concluída"
                                      : "Arquivada"}
                                </span>
                                <span
                                  className={`break-words text-xs font-semibold [overflow-wrap:anywhere] ${
                                    t.status === "done"
                                      ? "text-[var(--ink-muted)] line-through"
                                      : "text-[var(--ink-primary)]"
                                  }`}
                                >
                                  {t.title}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] tabular-nums text-[var(--ink-muted)]">
                                {t.dueDate && (
                                  <span>Data: {formatDate(t.dueDate)}</span>
                                )}
                                <span>{expiryLabel}</span>
                              </div>
                              {t.statusNote && (
                                <div className="flex items-start gap-1 pt-0.5 text-[11px] text-[var(--ink-secondary)]">
                                  <FileText
                                    aria-hidden={true}
                                    className="mt-0.5 h-3 w-3 shrink-0"
                                  />
                                  <span className="break-words [overflow-wrap:anywhere]">
                                    {t.statusNote}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void restoreArchivedTask(t)}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                            >
                              <ArchiveRestore
                                aria-hidden={true}
                                className="h-3 w-3"
                              />
                              <span>Restaurar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteCalendarTask(t)}
                              aria-label={`Excluir tarefa ${t.title}`}
                              className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                            >
                              <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* LISTA */}
            {viewMode === "list" && (
              <div className="ciro-reveal ciro-reveal-3 space-y-4">
                {groupedListSections.every((g) => g.items.length === 0) ? (
                  !showOverdueBlock && (
                    <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
                      {filterMode === "day"
                        ? `Nenhuma tarefa marcada para ${selectedDayLabel}. Crie acima ou navegue para outro dia.`
                        : filterMode === "week"
                          ? "Nenhuma tarefa planejada para os próximos 7 dias."
                          : filterMode === "undated"
                            ? "Nenhuma tarefa sem data definida."
                            : "Nenhuma tarefa ativa no momento. Crie uma tarefa acima ou consulte o Arquivo."}
                    </div>
                  )
                ) : (
                  groupedListSections.map((group) => (
                    <div key={group.groupKey} className="space-y-2">
                      {group.label && (
                        <div className="px-1 text-xs font-semibold text-[var(--ink-secondary)]">
                          {group.label}
                        </div>
                      )}
                      {group.items.map((entry) => {
                        const t = entry.task;
                        return (
                          <div
                            key={entry.key}
                            className="flex w-full min-w-0 flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
                          >
                            <div className="flex min-w-0 flex-1 items-start gap-3">
                              <button
                                type="button"
                                onClick={() =>
                                  setEntryStatus(
                                    entry,
                                    entry.effectiveStatus === "done"
                                      ? "todo"
                                      : "done"
                                  )
                                }
                                aria-label={
                                  entry.effectiveStatus === "done"
                                    ? `Reabrir tarefa ${t.title}`
                                    : `Concluir tarefa ${t.title}`
                                }
                                className="mt-0.5 shrink-0 text-[var(--sage-ink)]"
                              >
                                {entry.effectiveStatus === "done" ? (
                                  <CheckCircle2
                                    aria-hidden={true}
                                    className="h-5 w-5"
                                  />
                                ) : entry.effectiveStatus === "not_done" ? (
                                  <XCircle
                                    aria-hidden={true}
                                    className="h-5 w-5 text-[var(--clay-ink)]"
                                  />
                                ) : (
                                  <Circle
                                    aria-hidden={true}
                                    className="h-5 w-5 text-[var(--ink-muted)] hover:text-[var(--sage-ink)]"
                                  />
                                )}
                              </button>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTarget({
                                        source: "task",
                                        task: t,
                                        occurrenceDate:
                                          entry.occurrenceDate ?? todayKey,
                                      });
                                      setFullModalOpen(true);
                                    }}
                                    className={`break-words text-left text-sm font-semibold transition hover:text-[var(--accent)] [overflow-wrap:anywhere] ${
                                      entry.effectiveStatus === "done"
                                        ? "text-[var(--ink-muted)] line-through"
                                        : "text-[var(--ink-primary)]"
                                    }`}
                                  >
                                    {t.title}
                                  </button>
                                  {entry.isRecurring && (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                                      <Repeat
                                        aria-hidden={true}
                                        className="h-2.5 w-2.5 text-[var(--accent)]"
                                      />
                                      <span className="truncate max-w-[180px]">
                                        {formatRecurrenceSummary(
                                          t,
                                          formatDate,
                                          t.dueDate
                                        )}
                                      </span>
                                    </span>
                                  )}
                                  {t.isRoutineBreaker && (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--honey-border)] bg-[var(--honey-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--honey-ink)]">
                                      <Sparkles
                                        aria-hidden={true}
                                        className="h-2.5 w-2.5"
                                      />
                                      <span>2x pts</span>
                                    </span>
                                  )}
                                  {entry.effectiveStatus === "not_done" && (
                                    <span className="rounded-md border border-[var(--clay-border)] bg-[var(--clay-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--clay-ink)]">
                                      Não concluída
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs tabular-nums text-[var(--ink-secondary)]">
                                  {entry.occurrenceDate && (
                                    <span>
                                      Data: {formatDate(entry.occurrenceDate)}
                                    </span>
                                  )}
                                  {t.startTime && (
                                    <span>
                                      {formatTimeRange(t.startTime, t.endTime)}
                                    </span>
                                  )}
                                </div>
                                {entry.effectiveNote && (
                                  <p className="mt-1 break-words text-[11px] text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
                                    Obs.: {entry.effectiveNote}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${PRIORITY_BADGE[t.priority]}`}
                              >
                                {PRIORITY_LABEL[t.priority]}
                              </span>
                              {entry.effectiveStatus !== "done" &&
                                entry.effectiveStatus !== "not_done" && (
                                  <button
                                    type="button"
                                    onClick={() => openNotDoneModal(entry)}
                                    title="Marcar como Não concluída"
                                    aria-label={`Marcar ${t.title} como não concluída`}
                                    className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                                  >
                                    <XCircle
                                      aria-hidden={true}
                                      className="h-4 w-4"
                                    />
                                  </button>
                                )}
                              {!entry.isRecurring && !t.archived && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void archiveTasksOptimistic([t.id], true)
                                  }
                                  title="Mover para Arquivo"
                                  aria-label={`Arquivar tarefa ${t.title}`}
                                  className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                                >
                                  <Archive
                                    aria-hidden={true}
                                    className="h-4 w-4"
                                  />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteEntry(entry)}
                                aria-label={`Excluir tarefa ${t.title}`}
                                className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                              >
                                <Trash2
                                  aria-hidden={true}
                                  className="h-4 w-4"
                                />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* KANBAN (multi-dia + preservando arraste somente no PC) */}
            {viewMode === "kanban" && (
              <div className="ciro-reveal ciro-reveal-3 grid gap-4 md:grid-cols-3">
                {(
                  [
                    ["todo", "A Fazer"],
                    ["in_progress", "Em Andamento"],
                    ["done", "Concluídas"],
                  ] as const
                ).map(([colStatus, colLabel]) => {
                  const colEntries = visibleEntries.filter((e) =>
                    colStatus === "done"
                      ? e.effectiveStatus === "done" ||
                        e.effectiveStatus === "not_done"
                      : e.effectiveStatus === colStatus
                  );
                  const draggedEntry = draggedEntryKey
                    ? visibleEntries.find((e) => e.key === draggedEntryKey)
                    : null;
                  const isDropTarget =
                    isDesktopPointer &&
                    dragOverCol === colStatus &&
                    Boolean(draggedEntry) &&
                    draggedEntry?.effectiveStatus !== colStatus;

                  return (
                    <div
                      key={colStatus}
                      onDragOver={(e) => {
                        if (!isDesktopPointer || !draggedEntryKey) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverCol !== colStatus) {
                          setDragOverCol(colStatus);
                        }
                      }}
                      onDragLeave={(e) => {
                        if (!isDesktopPointer) return;
                        if (
                          !e.currentTarget.contains(
                            e.relatedTarget as Node | null
                          )
                        ) {
                          setDragOverCol((prev) =>
                            prev === colStatus ? null : prev
                          );
                        }
                      }}
                      onDrop={(e) => {
                        if (!isDesktopPointer) return;
                        e.preventDefault();
                        const key =
                          draggedEntryKey ||
                          e.dataTransfer.getData("text/plain");
                        setDraggedEntryKey(null);
                        setDragOverCol(null);
                        if (!key) return;
                        const entry = visibleEntries.find((x) => x.key === key);
                        if (entry && entry.effectiveStatus !== colStatus) {
                          setEntryStatus(entry, colStatus);
                        }
                      }}
                      className={`flex min-w-0 flex-col gap-3 rounded-2xl border p-4 transition-colors ${
                        isDropTarget
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]/25"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      <div className="flex items-center justify-between px-1">
                        <span className="font-editorial text-base font-medium text-[var(--ink-primary)]">
                          {colLabel}
                        </span>
                        <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--ink-secondary)]">
                          {colEntries.length}
                        </span>
                      </div>
                      <div className="min-h-[84px] flex-1 space-y-2.5">
                        {colEntries.length === 0 ? (
                          <div
                            className={`rounded-xl border border-dashed p-4 text-center text-xs transition-colors ${
                              isDropTarget
                                ? "border-[var(--accent)] bg-[var(--accent-soft)]/35 font-medium text-[var(--accent)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-muted)]"
                            }`}
                          >
                            {isDropTarget ? `Soltar em ${colLabel}` : "Vazio"}
                          </div>
                        ) : (
                          colEntries.map((entry) => {
                            const t = entry.task;
                            const isDragging = draggedEntryKey === entry.key;
                            return (
                              <div
                                key={entry.key}
                                draggable={isDesktopPointer}
                                onDragStart={(e) => {
                                  if (!isDesktopPointer) return;
                                  setDraggedEntryKey(entry.key);
                                  e.dataTransfer.effectAllowed = "move";
                                  e.dataTransfer.setData(
                                    "text/plain",
                                    entry.key
                                  );
                                }}
                                onDragEnd={() => {
                                  setDraggedEntryKey(null);
                                  setDragOverCol(null);
                                }}
                                className={`w-full min-w-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 transition ${
                                  isDesktopPointer
                                    ? "cursor-grab select-none hover:border-[var(--border-strong)] active:cursor-grabbing"
                                    : ""
                                } ${isDragging ? "scale-[0.98] opacity-45" : ""}`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex min-w-0 items-start gap-1.5">
                                    {isDesktopPointer && (
                                      <GripVertical
                                        aria-hidden={true}
                                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]"
                                      />
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingTarget({
                                          source: "task",
                                          task: t,
                                          occurrenceDate:
                                            entry.occurrenceDate ?? todayKey,
                                        });
                                        setFullModalOpen(true);
                                      }}
                                      className="break-words text-left text-sm font-semibold text-[var(--ink-primary)] transition hover:text-[var(--accent)] [overflow-wrap:anywhere]"
                                    >
                                      {t.title}
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteEntry(entry)}
                                    aria-label={`Excluir tarefa ${t.title}`}
                                    className="shrink-0 rounded p-1 text-[var(--ink-secondary)] hover:text-[var(--clay-ink)]"
                                  >
                                    <Trash2
                                      aria-hidden={true}
                                      className="h-3.5 w-3.5"
                                    />
                                  </button>
                                </div>

                                <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span
                                      className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${PRIORITY_BADGE[t.priority]}`}
                                    >
                                      {PRIORITY_LABEL[t.priority]}
                                    </span>
                                    {entry.isRecurring && (
                                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                                        <Repeat
                                          aria-hidden={true}
                                          className="h-2.5 w-2.5 text-[var(--accent)]"
                                        />
                                        <span>Recorrente</span>
                                      </span>
                                    )}
                                    {t.isRoutineBreaker && (
                                      <span className="rounded-md border border-[var(--honey-border)] bg-[var(--honey-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--honey-ink)]">
                                        2x pts
                                      </span>
                                    )}
                                    {entry.effectiveStatus === "not_done" && (
                                      <span className="rounded-md border border-[var(--clay-border)] bg-[var(--clay-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--clay-ink)]">
                                        Não concluída
                                      </span>
                                    )}
                                  </div>
                                  {entry.occurrenceDate && (
                                    <span className="text-xs tabular-nums text-[var(--ink-secondary)]">
                                      {formatDate(entry.occurrenceDate)}
                                    </span>
                                  )}
                                </div>

                                {entry.effectiveNote && (
                                  <p className="mt-1.5 break-words text-[11px] text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
                                    Obs.: {entry.effectiveNote}
                                  </p>
                                )}

                                <div className="mt-3 flex flex-wrap gap-1.5">
                                  {(["todo", "in_progress", "done"] as const)
                                    .filter((s) => s !== entry.effectiveStatus)
                                    .map((next) => (
                                      <button
                                        key={next}
                                        type="button"
                                        onClick={() =>
                                          setEntryStatus(entry, next)
                                        }
                                        className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                      >
                                        {next === "todo"
                                          ? "A fazer"
                                          : next === "in_progress"
                                            ? "Em andamento"
                                            : "Concluir"}
                                      </button>
                                    ))}
                                  {entry.effectiveStatus !== "not_done" && (
                                    <button
                                      type="button"
                                      onClick={() => openNotDoneModal(entry)}
                                      className="rounded-lg border border-[var(--clay-border)] bg-[var(--clay-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--clay-ink)]"
                                    >
                                      Não concluída
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal completo para criar/editar tarefas com horario e recorrencia */}
      <CalendarItemModal
        open={fullModalOpen}
        editing={editingTarget}
        defaults={{
          dateKey: filterMode === "day" ? selectedDate : todayKey,
          startTime: "09:00",
          endTime: "10:00",
          initialKind: "task",
        }}
        habits={habits}
        resolutionNodes={resolutionNodes}
        resolutionBoards={resolutionBoards}
        findRoutineConflicts={findConflicts}
        onClose={() => setFullModalOpen(false)}
        onCreateRoutine={createBlocks}
        onUpdateRoutine={updateBlockWithScope}
        onDeleteRoutine={deleteBlockWithScope}
        onCreateEvent={createEvent}
        onUpdateEvent={updateEventWithScope}
        onDeleteEvent={deleteEventWithScope}
        onCreateTask={createCalendarTask}
        onUpdateTask={updateTaskWithScope}
        onDeleteTask={deleteTaskWithScope}
      />

      {/* Modal de escopo ao excluir tarefa recorrente na Lista/Kanban */}
      {pendingDeleteEntry && (
        <RecurrenceScopeModal
          open={true}
          mode="delete"
          itemTitle={pendingDeleteEntry.task.title}
          occurrenceDate={pendingDeleteEntry.occurrenceDate ?? todayKey}
          onClose={() => setPendingDeleteEntry(null)}
          onConfirm={async (scope) => {
            const target = pendingDeleteEntry;
            setPendingDeleteEntry(null);
            await deleteTaskWithScope(
              target.task,
              target.occurrenceDate ?? todayKey,
              scope
            );
          }}
        />
      )}

      {/* Modal para registrar motivo/observacao de "Nao concluida" via Portal */}
      {notDoneTarget &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
            onClick={() => setNotDoneTarget(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Marcar tarefa como não concluída"
              onClick={(e) => e.stopPropagation()}
              className="animate-msg-in w-full max-w-md overflow-hidden rounded-t-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-popover)] sm:rounded-3xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
                <div className="min-w-0">
                  <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                    Marcar como Não concluída
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
                    {notDoneTarget.task.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNotDoneTarget(null)}
                  aria-label="Fechar"
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  <X aria-hidden={true} className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={confirmNotDone} className="space-y-4 p-5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="not-done-note"
                    className="block text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    Observação / Motivo (opcional)
                  </label>
                  <textarea
                    id="not-done-note"
                    rows={3}
                    value={notDoneNote}
                    onChange={(e) => setNotDoneNote(e.target.value)}
                    placeholder="Ex.: Reagendado por imprevisto"
                    className="w-full min-w-0 resize-y rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setNotDoneTarget(null)}
                    className="min-h-[38px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--ink-secondary)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="min-h-[38px] rounded-xl bg-[var(--clay-ink)] px-4 text-xs font-semibold text-[var(--bg-surface)]"
                  >
                    Confirmar
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
