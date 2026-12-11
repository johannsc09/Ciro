"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Cake,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Pencil,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { useRoutine } from "@/hooks/useRoutine";
import { useCalendar } from "@/hooks/useCalendar";
import { useFormatters } from "@/hooks/useFormatters";
import {
  getPassiveFinanceAlertsForDate,
  getSaoPauloNowInfo,
  ROUTINE_COLOR_META,
  ROUTINE_DAYS,
  timeToMinutes,
} from "@/lib/routine/helpers";
import {
  formatRecurrenceSummary,
  isCalendarEventActiveOnDate,
  isCalendarEventRecurring,
  isRoutineBlockActiveOnDate,
  isTaskActiveOnDate,
  isTaskRecurring,
} from "@/lib/recurrence";
import type {
  CalendarEvent,
  RoutineBlock,
  RoutineColorVariant,
  RoutineDayOfWeek,
  TaskItem,
} from "@/types/domain";
import {
  CalendarItemModal,
  type CalendarEditingTarget,
  type CalendarModalDefaults,
} from "./CalendarItemModal";
import { RecurrenceScopeModal } from "./RecurrenceScopeModal";
import { RoutineBreakerModal } from "./RoutineBreakerModal";

const MONTHS_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const HOUR_HEIGHT = 64;

interface DayTimedItem {
  id: string;
  source: "routine" | "event" | "task";
  title: string;
  startTime: string;
  endTime: string;
  color: RoutineColorVariant;
  notes?: string | null;
  completed: boolean;
  isNotDone: boolean;
  isRecurring: boolean;
  isRoutineBreaker?: boolean;
  badge: string;
  rawRoutine?: RoutineBlock;
  rawEvent?: CalendarEvent;
  rawTask?: TaskItem;
}

interface DayAllDayItem {
  id: string;
  source: "birthday" | "event" | "task";
  title: string;
  color: RoutineColorVariant;
  notes?: string | null;
  completed: boolean;
  isNotDone: boolean;
  isRecurring: boolean;
  isRoutineBreaker?: boolean;
  badge: string;
  rawEvent?: CalendarEvent;
  rawTask?: TaskItem;
}

interface PositionedTimedItem {
  item: DayTimedItem;
  col: number;
  totalCols: number;
  startMin: number;
  endMin: number;
}

function getWeekdayFromKey(dateKey: string): RoutineDayOfWeek {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() as RoutineDayOfWeek;
}

function layoutDayTimedItems(items: DayTimedItem[]): PositionedTimedItem[] {
  const sorted = [...items].sort((a, b) => {
    const diff = timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
    if (diff !== 0) return diff;
    return timeToMinutes(b.endTime) - timeToMinutes(a.endTime);
  });

  const clusters: Array<{
    startMin: number;
    endMin: number;
    items: DayTimedItem[];
  }> = [];

  for (const item of sorted) {
    const s = timeToMinutes(item.startTime);
    const e = timeToMinutes(item.endTime);
    const last = clusters[clusters.length - 1];
    if (!last || s >= last.endMin) {
      clusters.push({ startMin: s, endMin: e, items: [item] });
    } else {
      last.items.push(item);
      last.endMin = Math.max(last.endMin, e);
    }
  }

  const out: PositionedTimedItem[] = [];
  for (const cl of clusters) {
    const colEnds: number[] = [];
    const assigned: Array<{
      item: DayTimedItem;
      col: number;
      startMin: number;
      endMin: number;
    }> = [];

    for (const item of cl.items) {
      const s = timeToMinutes(item.startTime);
      const e = timeToMinutes(item.endTime);
      let col = colEnds.findIndex((endMin) => endMin <= s);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(e);
      } else {
        colEnds[col] = e;
      }
      assigned.push({ item, col, startMin: s, endMin: e });
    }

    const totalCols = Math.max(1, colEnds.length);
    for (const entry of assigned) {
      out.push({ ...entry, totalCols });
    }
  }

  return out;
}

export function UnifiedCalendarPanel() {
  const { data, openFinancesTab, setTasksSubTab } = useTony();
  const {
    blocks,
    habits,
    resolutionNodes,
    resolutionBoards,
    isCompletedOnDate,
    findConflicts,
    createBlocks,
    updateBlock,
    updateBlockWithScope,
    toggleBlockCompletion,
    deleteBlockWithScope,
  } = useRoutine();
  const {
    events,
    tasks,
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
  } = useCalendar();
  const { formatDate, formatTime, formatTimeRange, formatCurrency } =
    useFormatters();

  const [nowInfo, setNowInfo] = useState(() => getSaoPauloNowInfo());
  const initialDate = nowInfo.dateKey;
  const [viewYear, setViewYear] = useState(() => Number(initialDate.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(
    () => Number(initialDate.slice(5, 7)) - 1
  );
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [showEmpty24h, setShowEmpty24h] = useState(false);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] =
    useState<CalendarEditingTarget | null>(null);
  const [modalDefaults, setModalDefaults] = useState<CalendarModalDefaults>({
    dateKey: initialDate,
    startTime: "09:00",
    endTime: "10:00",
    initialKind: "event",
  });

  const [breakerOpen, setBreakerOpen] = useState(false);

  // Modal de escopo ao clicar no botao discreto de excluir de um bloco recorrente
  const [pendingScopeDelete, setPendingScopeDelete] = useState<
    | { source: "routine"; block: RoutineBlock }
    | { source: "event"; event: CalendarEvent }
    | { source: "task"; task: TaskItem }
    | null
  >(null);

  // Popover/modal rapido de detalhe + observacoes + "Nao concluida"
  const [quickDetail, setQuickDetail] = useState<
    | { source: "routine"; block: RoutineBlock }
    | { source: "event"; event: CalendarEvent }
    | { source: "task"; task: TaskItem }
    | null
  >(null);
  const [quickNoteDraft, setQuickNoteDraft] = useState("");
  const [savingQuickNote, setSavingQuickNote] = useState(false);
  const quickNoteInputRef = useRef<HTMLTextAreaElement | null>(null);

  const timelineScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!quickDetail) return;
    const id = setTimeout(() => {
      quickNoteInputRef.current?.focus();
    }, 30);
    return () => clearTimeout(id);
  }, [quickDetail]);

  useEffect(() => {
    const id = setInterval(() => {
      setNowInfo(getSaoPauloNowInfo());
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  const buildItemsForDate = useMemo(() => {
    return (dateKey: string): { timed: DayTimedItem[]; allDay: DayAllDayItem[] } => {
      const timed: DayTimedItem[] = [];
      const allDay: DayAllDayItem[] = [];

      // 1. Blocos recorrentes (diario, semanal, mensal, anual com limite e exclusoes)
      for (const b of blocks) {
        if (!isRoutineBlockActiveOnDate(b, dateKey)) continue;
        const done = isCompletedOnDate(b.id, dateKey);
        timed.push({
          id: b.id,
          source: "routine",
          title: b.title,
          startTime: b.startTime,
          endTime: b.endTime,
          color: b.colorVariant,
          notes: b.notes,
          completed: done,
          isNotDone: false,
          isRecurring: true,
          badge: "Rotina",
          rawRoutine: b,
        });
      }

      // 2. Eventos (pontuais ou recorrentes) e Aniversarios
      for (const ev of events) {
        if (!isCalendarEventActiveOnDate(ev, dateKey)) continue;
        const recurring = isCalendarEventRecurring(ev);
        if (ev.kind === "birthday" || ev.allDay || !ev.startTime || !ev.endTime) {
          allDay.push({
            id: ev.id,
            source: ev.kind === "birthday" ? "birthday" : "event",
            title: ev.title,
            color: ev.colorVariant,
            notes: ev.notes,
            completed: ev.completed,
            isNotDone: false,
            isRecurring: recurring,
            badge: ev.kind === "birthday" ? "Aniversário" : "Dia inteiro",
            rawEvent: ev,
          });
        } else {
          timed.push({
            id: ev.id,
            source: "event",
            title: ev.title,
            startTime: ev.startTime,
            endTime: ev.endTime,
            color: ev.colorVariant,
            notes: ev.notes,
            completed: ev.completed,
            isNotDone: false,
            isRecurring: recurring,
            badge: "Evento",
            rawEvent: ev,
          });
        }
      }

      // 3. Tarefas da data (pontuais ou recorrentes, com ou sem horario)
      for (const t of tasks) {
        if (!isTaskActiveOnDate(t, dateKey)) continue;
        const recurring = isTaskRecurring(t);
        const effStatus = getTaskStatusOnDate(t, dateKey);
        const effNote = getTaskNoteOnDate(t, dateKey);
        const color: RoutineColorVariant = t.isRoutineBreaker
          ? "amber"
          : t.priority === "high"
            ? "peach"
            : t.priority === "low"
              ? "slate"
              : "sage";
        if (t.startTime && t.endTime) {
          timed.push({
            id: t.id,
            source: "task",
            title: t.title,
            startTime: t.startTime,
            endTime: t.endTime,
            color,
            notes: effNote,
            completed: effStatus === "done",
            isNotDone: effStatus === "not_done",
            isRecurring: recurring,
            isRoutineBreaker: t.isRoutineBreaker,
            badge: t.isRoutineBreaker ? "2x pts" : "Tarefa",
            rawTask: t,
          });
        } else {
          allDay.push({
            id: t.id,
            source: "task",
            title: t.title,
            color,
            notes: effNote,
            completed: effStatus === "done",
            isNotDone: effStatus === "not_done",
            isRecurring: recurring,
            isRoutineBreaker: t.isRoutineBreaker,
            badge: t.isRoutineBreaker ? "2x pts" : "Tarefa",
            rawTask: t,
          });
        }
      }

      return { timed, allDay };
    };
  }, [
    blocks,
    events,
    getTaskNoteOnDate,
    getTaskStatusOnDate,
    isCompletedOnDate,
    tasks,
  ]);

  const monthCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; dateKey: string }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null, dateKey: `empty-${i}` });
    }
    const mStr = String(viewMonth + 1).padStart(2, "0");
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        dateKey: `${viewYear}-${mStr}-${String(d).padStart(2, "0")}`,
      });
    }
    return cells;
  }, [viewMonth, viewYear]);

  const selectedWeekday = getWeekdayFromKey(selectedDate);
  const selectedDayMeta = ROUTINE_DAYS[selectedWeekday];
  const isTodaySelected = selectedDate === nowInfo.dateKey;
  const selectedItems = useMemo(
    () => buildItemsForDate(selectedDate),
    [buildItemsForDate, selectedDate]
  );
  const positionedTimed = useMemo(
    () => layoutDayTimedItems(selectedItems.timed),
    [selectedItems.timed]
  );

  const financeAlerts = useMemo(
    () =>
      getPassiveFinanceAlertsForDate({
        dateKey: selectedDate,
        subscriptions: data?.subscriptions ?? [],
        billPayments: data?.billPayments ?? [],
        creditCards: data?.creditCards ?? [],
        cardInvoices: data?.cardInvoices ?? [],
        tasks: data?.tasks ?? [],
      }),
    [
      data?.billPayments,
      data?.cardInvoices,
      data?.creditCards,
      data?.subscriptions,
      data?.tasks,
      selectedDate,
    ]
  );

  // Scroll automatico da grade 00:00-23:59 para 1h antes do primeiro bloco ou hora atual
  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!el) return;
    const earliestMin =
      selectedItems.timed.length > 0
        ? Math.min(...selectedItems.timed.map((x) => timeToMinutes(x.startTime)))
        : isTodaySelected
          ? nowInfo.currentMinutes
          : 7 * 60;
    const targetHour = Math.max(0, Math.floor(earliestMin / 60) - 1);
    el.scrollTop = targetHour * HOUR_HEIGHT;
  }, [selectedDate, showEmpty24h, selectedItems.timed.length, isTodaySelected, nowInfo.currentMinutes, selectedItems.timed]);

  const yearOptions = useMemo(() => {
    const base = Number(nowInfo.dateKey.slice(0, 4));
    return Array.from({ length: 8 }, (_, idx) => base - 2 + idx);
  }, [nowInfo.dateKey]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const today = getSaoPauloNowInfo().dateKey;
    setViewYear(Number(today.slice(0, 4)));
    setViewMonth(Number(today.slice(5, 7)) - 1);
    setSelectedDate(today);
    setShowEmpty24h(false);
  };

  const openCreateAt = (
    start = "09:00",
    end = "10:00",
    initialKind: "task" | "event" | "birthday" = "event"
  ) => {
    setEditingTarget(null);
    setModalDefaults({
      dateKey: selectedDate,
      startTime: start,
      endTime: end,
      initialKind,
    });
    setItemModalOpen(true);
  };

  const openQuickDetailFor = (
    target:
      | { source: "routine"; block: RoutineBlock }
      | { source: "event"; event: CalendarEvent }
      | { source: "task"; task: TaskItem }
  ) => {
    setQuickDetail(target);
    if (target.source === "routine") {
      setQuickNoteDraft(target.block.notes ?? "");
    } else if (target.source === "event") {
      setQuickNoteDraft(target.event.notes ?? "");
    } else {
      setQuickNoteDraft(getTaskNoteOnDate(target.task, selectedDate) ?? "");
    }
  };

  const handleSaveQuickNote = async () => {
    if (!quickDetail) return;
    setSavingQuickNote(true);
    if (quickDetail.source === "routine") {
      await updateBlock(quickDetail.block.id, { notes: quickNoteDraft });
    } else if (quickDetail.source === "event") {
      await updateEvent(quickDetail.event.id, { notes: quickNoteDraft });
    } else if (isTaskRecurring(quickDetail.task)) {
      const curStatus = getTaskStatusOnDate(quickDetail.task, selectedDate);
      await setTaskStatusForDate(
        quickDetail.task,
        selectedDate,
        curStatus,
        quickNoteDraft.trim() || null
      );
    } else {
      await updateCalendarTask(quickDetail.task.id, {
        statusNote: quickNoteDraft.trim() || null,
      });
    }
    setSavingQuickNote(false);
    setQuickDetail(null);
  };

  const handleMarkQuickTaskNotDone = async () => {
    if (!quickDetail || quickDetail.source !== "task") return;
    setSavingQuickNote(true);
    await setTaskStatusForDate(
      quickDetail.task,
      selectedDate,
      "not_done",
      quickNoteDraft.trim() || null
    );
    setSavingQuickNote(false);
    setQuickDetail(null);
  };

  const handleToggleTimed = (item: DayTimedItem) => {
    if (item.source === "routine" && item.rawRoutine) {
      void toggleBlockCompletion(item.rawRoutine.id, selectedDate);
    } else if (item.source === "event" && item.rawEvent) {
      void updateEvent(item.rawEvent.id, { completed: !item.rawEvent.completed });
    } else if (item.source === "task" && item.rawTask) {
      void setTaskStatusForDate(
        item.rawTask,
        selectedDate,
        item.completed ? "todo" : "done"
      );
    }
  };

  const handleQuickDeleteTarget = (
    target:
      | { source: "routine"; block: RoutineBlock }
      | { source: "event"; event: CalendarEvent }
      | { source: "task"; task: TaskItem }
  ) => {
    if (target.source === "routine") {
      setPendingScopeDelete(target);
      return;
    }
    if (target.source === "event") {
      if (isCalendarEventRecurring(target.event)) {
        setPendingScopeDelete(target);
      } else {
        void deleteEvent(target.event);
      }
      return;
    }
    if (isTaskRecurring(target.task)) {
      setPendingScopeDelete(target);
    } else {
      void deleteCalendarTask(target.task);
    }
  };

  const totalDayItems =
    selectedItems.timed.length + selectedItems.allDay.length;
  const doneDayItems = [...selectedItems.timed, ...selectedItems.allDay].filter(
    (x) => x.completed
  ).length;

  return (
    <div className="w-full min-w-0 space-y-4 overflow-x-hidden">
      {/* Banner IA Quebrar a Rotina (2x pontos) - empilhado no celular, lado a lado no desktop */}
      <div className="ciro-reveal ciro-reveal-2 flex w-full min-w-0 flex-col items-stretch gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Sparkles aria-hidden={true} className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[var(--ink-primary)]">
                Rotina repetitiva?
              </span>
              <span className="rounded-full border border-[var(--honey-border)] bg-[var(--honey-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--honey-ink)]">
                2x pontos
              </span>
            </div>
            <p className="mt-0.5 break-words text-xs leading-relaxed text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
              Peça ao Ciro uma atividade sob medida para sair do piloto automático em uma janela livre.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setBreakerOpen(true)}
          className="inline-flex min-h-[38px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] sm:w-auto"
        >
          <Sparkles aria-hidden={true} className="h-3.5 w-3.5" />
          <span className="sm:hidden">Quebrar rotina</span>
          <span className="hidden sm:inline">Quebrar a rotina com o Ciro</span>
        </button>
      </div>

      {/* Layout Principal: Split View no Desktop / Empilhado no Mobile */}
      <div className="grid w-full min-w-0 items-start gap-4 lg:grid-cols-12">
        {/* COLUNA ESQUERDA: Calendario Mensal + Seletor Mes/Ano + Bolinhas */}
        <section className="ciro-reveal ciro-reveal-2 w-full min-w-0 space-y-4 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:col-span-5">
          {/* Seletor de Mes e Ano */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={goPrevMonth}
                aria-label="Mês anterior"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] transition hover:border-[var(--border-strong)]"
              >
                <ChevronLeft aria-hidden={true} className="h-4 w-4" />
              </button>

              <div className="flex min-w-0 items-center gap-1">
                <select
                  aria-label="Selecionar mês"
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="min-h-[34px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-editorial text-sm font-medium text-[var(--ink-primary)]"
                >
                  {MONTHS_PT.map((label, idx) => (
                    <option key={label} value={idx}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Selecionar ano"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="min-h-[34px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs font-semibold tabular-nums text-[var(--ink-primary)]"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={goNextMonth}
                aria-label="Próximo mês"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] transition hover:border-[var(--border-strong)]"
              >
                <ChevronRight aria-hidden={true} className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={goToday}
              className="min-h-[34px] shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              Hoje
            </button>
          </div>

          {/* Cabecalho Dom..Sab */}
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[var(--ink-muted)]">
            {ROUTINE_DAYS.map((d) => (
              <div key={d.day} className="py-1">
                {d.short}
              </div>
            ))}
          </div>

          {/* Grade dos dias com bolinhas coloridas */}
          <div className="grid grid-cols-7 gap-1.5">
            {monthCells.map((cell) => {
              if (!cell.day) {
                return <div key={cell.dateKey} className="h-12" />;
              }
              const isSelected = cell.dateKey === selectedDate;
              const isToday = cell.dateKey === nowInfo.dateKey;
              const { timed, allDay } = buildItemsForDate(cell.dateKey);
              const combined = [...allDay, ...timed];
              const dots = combined.slice(0, 4).map((x) => {
                if (x.source === "birthday") {
                  return ROUTINE_COLOR_META.lavender.barVar;
                }
                if (x.isRoutineBreaker) {
                  return ROUTINE_COLOR_META.amber.barVar;
                }
                return (
                  ROUTINE_COLOR_META[x.color]?.barVar ??
                  ROUTINE_COLOR_META.peach.barVar
                );
              });
              const extra = combined.length > 4 ? combined.length - 4 : 0;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => {
                    setSelectedDate(cell.dateKey);
                    setShowEmpty24h(false);
                  }}
                  aria-label={`Dia ${formatDate(cell.dateKey)}${isToday ? " (hoje)" : ""}, ${combined.length} itens`}
                  className={`flex h-12 min-w-0 flex-col items-center justify-between rounded-xl border p-1.5 transition ${
                    isSelected
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : isToday
                        ? "border-[var(--accent)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <span className="text-xs font-semibold tabular-nums leading-none">
                    {cell.day}
                  </span>
                  <div className="flex flex-wrap items-center justify-center gap-0.5">
                    {dots.map((barColor, idx) => (
                      <span
                        key={`${cell.dateKey}-dot-${idx}`}
                        style={{ backgroundColor: barColor }}
                        className="h-1.5 w-1.5 rounded-full"
                      />
                    ))}
                    {extra > 0 && (
                      <span className="text-[9px] font-bold leading-none text-[var(--ink-muted)]">
                        +{extra}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Legenda discreta */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ backgroundColor: ROUTINE_COLOR_META.peach.barVar }}
                className="h-2 w-2 rounded-full"
              />
              <span>Rotina / Evento</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ backgroundColor: ROUTINE_COLOR_META.sage.barVar }}
                className="h-2 w-2 rounded-full"
              />
              <span>Tarefa</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ backgroundColor: ROUTINE_COLOR_META.lavender.barVar }}
                className="h-2 w-2 rounded-full"
              />
              <span>Aniversário</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ backgroundColor: ROUTINE_COLOR_META.amber.barVar }}
                className="h-2 w-2 rounded-full"
              />
              <span>Quebra 2x</span>
            </span>
          </div>
        </section>

        {/* COLUNA DIREITA: Painel Expandido do Dia (00:00 as 23:59) */}
        <section className="ciro-reveal ciro-reveal-3 w-full min-w-0 space-y-3.5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 lg:col-span-7">
          {/* Cabecalho do Dia */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-editorial text-xl font-medium text-[var(--ink-primary)]">
                  {selectedDayMeta.full}
                </h2>
                <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--ink-secondary)]">
                  {formatDate(selectedDate)}
                </span>
                {isTodaySelected && (
                  <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                    Hoje
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                {totalDayItems === 0
                  ? "Nenhum compromisso ou tarefa nesta data"
                  : `${doneDayItems} de ${totalDayItems} concluídos · ${selectedItems.timed.length} com horário${selectedItems.allDay.length > 0 ? ` · ${selectedItems.allDay.length} dia inteiro` : ""}`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => openCreateAt("09:00", "10:00", "event")}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)]"
            >
              <Plus aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Adicionar</span>
            </button>
          </div>

          {/* Alertas passivos do financeiro */}
          {financeAlerts.length > 0 && (
            <div
              aria-label="Lembretes financeiros do dia"
              className="flex w-full min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[var(--honey-border)] bg-[var(--honey-bg)] px-3 py-2 text-xs text-[var(--honey-ink)]"
            >
              <Wallet aria-hidden={true} className="h-3.5 w-3.5 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                {financeAlerts.map((alert) => {
                  const whenText = isTodaySelected
                    ? "vence hoje"
                    : `vence em ${formatDate(selectedDate)}`;
                  const amountText =
                    typeof alert.amount === "number" && alert.amount > 0
                      ? ` (${formatCurrency(alert.amount)})`
                      : "";
                  return (
                    <button
                      key={alert.id}
                      type="button"
                      onClick={() => {
                        if (alert.kind === "bill") openFinancesTab("bills");
                        else if (alert.kind === "card") openFinancesTab("cards");
                        else setTasksSubTab("list");
                      }}
                      className="inline-flex max-w-full items-center gap-1 rounded-lg bg-[var(--bg-surface)]/75 px-2 py-0.5 text-left text-[11px] font-semibold text-[var(--honey-ink)] transition hover:bg-[var(--bg-surface)]"
                    >
                      <span className="truncate">
                        Lembrete financeiro: {alert.title}
                        {amountText} {whenText}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Faixa Dia Inteiro / Sem Horario (Aniversarios, Eventos dia inteiro e Tarefas sem hora) */}
          {selectedItems.allDay.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Dia inteiro / Sem horário
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedItems.allDay.map((item) => {
                  const cMeta =
                    ROUTINE_COLOR_META[item.color] ?? ROUTINE_COLOR_META.peach;
                  return (
                    <div
                      key={`${item.source}-${item.id}`}
                      style={{
                        backgroundColor: cMeta.bgVar,
                        borderColor: cMeta.borderVar,
                        borderLeftColor: cMeta.barVar,
                      }}
                      className="inline-flex max-w-full items-center gap-2 rounded-xl border border-l-[3px] px-2.5 py-1.5 text-xs"
                    >
                      {item.source === "birthday" ? (
                        <Cake
                          aria-hidden={true}
                          style={{ color: cMeta.inkVar }}
                          className="h-3.5 w-3.5 shrink-0"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (item.rawTask) {
                              void setTaskStatusForDate(
                                item.rawTask,
                                selectedDate,
                                item.completed ? "todo" : "done"
                              );
                            } else if (item.rawEvent) {
                              void updateEvent(item.rawEvent.id, {
                                completed: !item.rawEvent.completed,
                              });
                            }
                          }}
                          aria-label={`Marcar ${item.title}`}
                          style={{
                            borderColor: item.completed
                              ? cMeta.barVar
                              : item.isNotDone
                                ? "var(--clay-ink)"
                                : "var(--border-strong)",
                            backgroundColor: item.completed
                              ? cMeta.barVar
                              : item.isNotDone
                                ? "var(--clay-bg)"
                                : "var(--bg-surface)",
                          }}
                          className="flex h-4 w-4 shrink-0 items-center justify-center rounded border"
                        >
                          {item.completed && (
                            <Check
                              aria-hidden={true}
                              className="h-3 w-3 text-[var(--accent-ink)]"
                              strokeWidth={3}
                            />
                          )}
                          {item.isNotDone && (
                            <X
                              aria-hidden={true}
                              className="h-3 w-3 text-[var(--clay-ink)]"
                              strokeWidth={3}
                            />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (item.rawTask) {
                            openQuickDetailFor({
                              source: "task",
                              task: item.rawTask,
                            });
                          } else if (item.rawEvent) {
                            openQuickDetailFor({
                              source: "event",
                              event: item.rawEvent,
                            });
                          }
                        }}
                        className="flex min-w-0 items-center gap-1.5 text-left"
                      >
                        <span
                          className={`truncate font-semibold ${
                            item.completed
                              ? "text-[var(--ink-muted)] line-through"
                              : "text-[var(--ink-primary)]"
                          }`}
                        >
                          {item.title}
                        </span>
                        <span
                          style={{ color: cMeta.inkVar }}
                          className="shrink-0 rounded-md bg-[var(--bg-surface)]/80 px-1.5 py-0.5 text-[10px] font-semibold"
                        >
                          {item.badge}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (item.rawTask) {
                            handleQuickDeleteTarget({
                              source: "task",
                              task: item.rawTask,
                            });
                          } else if (item.rawEvent) {
                            handleQuickDeleteTarget({
                              source: "event",
                              event: item.rawEvent,
                            });
                          }
                        }}
                        aria-label={`Excluir ${item.title}`}
                        className="ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[var(--ink-muted)] opacity-65 transition hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)] hover:opacity-100"
                      >
                        <Trash2 aria-hidden={true} className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Estado Vazio Criativo OU Grade Completa 00:00 as 23:59 */}
          {selectedItems.timed.length === 0 && !showEmpty24h ? (
            <div className="space-y-4 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-5 py-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent)]">
                <Clock aria-hidden={true} className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                  Folha em branco por aqui
                </h3>
                <p className="mx-auto max-w-md text-xs leading-relaxed text-[var(--ink-secondary)]">
                  Nenhum horário marcado para {selectedDayMeta.full.toLowerCase()} ({formatDate(selectedDate)}). Aproveite o respiro, monte seus blocos ou peça ao Ciro uma ideia fora da curva.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openCreateAt("09:00", "10:00", "event")}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)]"
                >
                  <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Adicionar horário</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEmpty24h(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <span>Ver grade 00:00-23:59</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                <span>
                  Grade {formatTime("00:00")} às {formatTime("23:59")} · Toque em qualquer horário vazio para adicionar
                </span>
                {selectedItems.timed.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setShowEmpty24h(false)}
                    className="font-semibold underline underline-offset-2 hover:text-[var(--ink-primary)]"
                  >
                    Voltar ao resumo
                  </button>
                )}
              </div>

              <div
                ref={timelineScrollRef}
                className="relative h-[470px] w-full min-w-0 overflow-x-hidden overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
              >
                <div
                  className="relative w-full"
                  style={{ height: `${24 * HOUR_HEIGHT}px` }}
                >
                  {/* 24 faixas horarias clicaveis */}
                  {Array.from({ length: 24 }, (_, h) => {
                    const startStr = `${String(h).padStart(2, "0")}:00`;
                    const endStr =
                      h === 23
                        ? "23:59"
                        : `${String(h + 1).padStart(2, "0")}:00`;
                    return (
                      <div
                        key={h}
                        role="button"
                        tabIndex={0}
                        onClick={() => openCreateAt(startStr, endStr, "event")}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openCreateAt(startStr, endStr, "event");
                          }
                        }}
                        style={{ height: `${HOUR_HEIGHT}px` }}
                        className="group flex items-start border-b border-[var(--border-subtle)] transition hover:bg-[var(--bg-surface-hover)]/40"
                      >
                        <div className="w-16 shrink-0 select-none pr-2.5 pt-1 text-right text-[11px] font-medium tabular-nums text-[var(--ink-muted)]">
                          {formatTime(startStr)}
                        </div>
                        <div className="flex h-full flex-1 items-center justify-end pr-2">
                          <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)] opacity-0 transition group-hover:opacity-100">
                            + {formatTime(startStr)}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {/* Linha "Agora" no minuto exato */}
                  {isTodaySelected && (
                    <div
                      aria-label={`Horário atual: ${formatTime(nowInfo.currentTimeLabel)}`}
                      style={{
                        top: `${(nowInfo.currentMinutes / 60) * HOUR_HEIGHT}px`,
                      }}
                      className="pointer-events-none absolute left-16 right-0 z-20 flex items-center"
                    >
                      <span className="-ml-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                      <div className="h-[2px] flex-1 bg-[var(--accent)]" />
                      <span className="mr-1 rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[var(--accent-ink)]">
                        Agora {formatTime(nowInfo.currentTimeLabel)}
                      </span>
                    </div>
                  )}

                  {/* Blocos posicionados (split columns lado a lado quando sobrepostos) */}
                  <div className="pointer-events-none absolute bottom-0 left-16 right-1 top-0">
                    {positionedTimed.map(({ item, col, totalCols, startMin, endMin }) => {
                      const top = (startMin / 60) * HOUR_HEIGHT + 2;
                      const height = Math.max(
                        56,
                        ((endMin - startMin) / 60) * HOUR_HEIGHT - 4
                      );
                      const widthPct = 100 / totalCols;
                      const leftPct = col * widthPct;
                      const cMeta =
                        ROUTINE_COLOR_META[item.color] ?? ROUTINE_COLOR_META.peach;

                      return (
                        <div
                          key={`${item.source}-${item.id}`}
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (item.rawRoutine) {
                              openQuickDetailFor({
                                source: "routine",
                                block: item.rawRoutine,
                              });
                            } else if (item.rawEvent) {
                              openQuickDetailFor({
                                source: "event",
                                event: item.rawEvent,
                              });
                            } else if (item.rawTask) {
                              openQuickDetailFor({
                                source: "task",
                                task: item.rawTask,
                              });
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              if (item.rawRoutine) {
                                openQuickDetailFor({
                                  source: "routine",
                                  block: item.rawRoutine,
                                });
                              } else if (item.rawEvent) {
                                openQuickDetailFor({
                                  source: "event",
                                  event: item.rawEvent,
                                });
                              } else if (item.rawTask) {
                                openQuickDetailFor({
                                  source: "task",
                                  task: item.rawTask,
                                });
                              }
                            }
                          }}
                          style={{
                            top: `${top}px`,
                            height: `${height}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                            backgroundColor: cMeta.bgVar,
                            borderColor: cMeta.borderVar,
                            borderLeftColor: cMeta.barVar,
                          }}
                          className={`group pointer-events-auto absolute z-10 overflow-hidden rounded-xl border border-l-[3px] px-2.5 py-1.5 text-left backdrop-blur-[3px] transition hover:brightness-105 ${
                            item.completed ? "opacity-75" : ""
                          }`}
                        >
                          {/* Botao discreto de excluir no canto superior direito */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (item.rawRoutine) {
                                handleQuickDeleteTarget({
                                  source: "routine",
                                  block: item.rawRoutine,
                                });
                              } else if (item.rawEvent) {
                                handleQuickDeleteTarget({
                                  source: "event",
                                  event: item.rawEvent,
                                });
                              } else if (item.rawTask) {
                                handleQuickDeleteTarget({
                                  source: "task",
                                  task: item.rawTask,
                                });
                              }
                            }}
                            aria-label={`Excluir ${item.title}`}
                            title="Excluir"
                            className="absolute right-1.5 top-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-lg text-[var(--ink-muted)] opacity-55 transition hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)] hover:opacity-100 focus:opacity-100"
                          >
                            <Trash2 aria-hidden={true} className="h-3 w-3" />
                          </button>

                          <div className="flex h-full min-w-0 items-start gap-2 pr-6">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleTimed(item);
                              }}
                              aria-label={
                                item.completed
                                  ? `Desmarcar ${item.title}`
                                  : `Concluir ${item.title}`
                              }
                              style={{
                                borderColor: item.completed
                                  ? cMeta.barVar
                                  : item.isNotDone
                                    ? "var(--clay-ink)"
                                    : "var(--border-strong)",
                                backgroundColor: item.completed
                                  ? cMeta.barVar
                                  : item.isNotDone
                                    ? "var(--clay-bg)"
                                    : "var(--bg-surface)",
                              }}
                              className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition hover:scale-105"
                            >
                              {item.completed && (
                                <Check
                                  aria-hidden={true}
                                  className="h-3 w-3 text-[var(--accent-ink)]"
                                  strokeWidth={3}
                                />
                              )}
                              {item.isNotDone && (
                                <X
                                  aria-hidden={true}
                                  className="h-3 w-3 text-[var(--clay-ink)]"
                                  strokeWidth={3}
                                />
                              )}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span
                                  className={`truncate text-xs font-semibold ${
                                    item.completed
                                      ? "text-[var(--ink-muted)] line-through"
                                      : "text-[var(--ink-primary)]"
                                  }`}
                                >
                                  {item.title}
                                </span>
                                {item.isRoutineBreaker && (
                                  <span className="shrink-0 rounded bg-[var(--honey-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--honey-ink)]">
                                    2x
                                  </span>
                                )}
                              </div>
                              <div
                                style={{ color: cMeta.inkVar }}
                                className="flex min-w-0 items-center gap-1 truncate text-[11px] font-medium tabular-nums"
                              >
                                <span className="truncate">
                                  {formatTimeRange(item.startTime, item.endTime)}
                                  {item.isNotDone ? " · Não concluída" : ""}
                                </span>
                                {item.isRecurring && (
                                  <Repeat
                                    aria-hidden={true}
                                    className="h-2.5 w-2.5 shrink-0 opacity-75"
                                  />
                                )}
                              </div>
                              {item.notes?.trim() ? (
                                <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[10px] text-[var(--ink-secondary)]">
                                  <FileText
                                    aria-hidden={true}
                                    className="h-2.5 w-2.5 shrink-0 opacity-75"
                                  />
                                  <span className="truncate">{item.notes}</span>
                                </div>
                              ) : (
                                <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[10px] text-[var(--ink-muted)] opacity-75 transition group-hover:opacity-100">
                                  <FileText
                                    aria-hidden={true}
                                    className="h-2.5 w-2.5 shrink-0 opacity-65"
                                  />
                                  <span className="truncate italic">
                                    Adicionar nota...
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Modal Rapido de Observacao / Edicao / "Nao Concluida" */}
      {quickDetail &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
            onClick={() => setQuickDetail(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Detalhes do item"
              onClick={(e) => e.stopPropagation()}
              className="animate-msg-in w-full max-w-md overflow-hidden rounded-t-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-popover)] sm:rounded-3xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-editorial text-lg font-medium text-[var(--ink-primary)]">
                    {quickDetail.source === "routine"
                      ? quickDetail.block.title
                      : quickDetail.source === "event"
                        ? quickDetail.event.title
                        : quickDetail.task.title}
                  </h3>
                  <p className="mt-0.5 text-xs tabular-nums text-[var(--ink-secondary)]">
                    {quickDetail.source === "routine"
                      ? `${formatRecurrenceSummary(quickDetail.block, formatDate, quickDetail.block.recurrenceStartDate, "weekly", quickDetail.block.dayOfWeek)} · ${formatTimeRange(quickDetail.block.startTime, quickDetail.block.endTime)}`
                      : quickDetail.source === "event"
                        ? quickDetail.event.kind === "birthday"
                          ? `Aniversário · ${formatDate(quickDetail.event.eventDate)} (anual)`
                          : `Evento · ${quickDetail.event.allDay ? "Dia inteiro" : formatTimeRange(quickDetail.event.startTime, quickDetail.event.endTime)}${isCalendarEventRecurring(quickDetail.event) ? ` · ${formatRecurrenceSummary(quickDetail.event, formatDate, quickDetail.event.eventDate)}` : ""}`
                        : `Tarefa · ${quickDetail.task.startTime ? formatTimeRange(quickDetail.task.startTime, quickDetail.task.endTime) : "Sem horário"}${isTaskRecurring(quickDetail.task) ? ` · ${formatRecurrenceSummary(quickDetail.task, formatDate, quickDetail.task.dueDate)}` : ""}${quickDetail.task.isRoutineBreaker ? " · 2x pts" : ""}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const target = quickDetail;
                      setQuickDetail(null);
                      setEditingTarget({ ...target, occurrenceDate: selectedDate });
                      setItemModalOpen(true);
                    }}
                    aria-label="Editar detalhes completos"
                    className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                  >
                    <Pencil aria-hidden={true} className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = quickDetail;
                      setQuickDetail(null);
                      handleQuickDeleteTarget(target);
                    }}
                    aria-label="Excluir item"
                    className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                  >
                    <Trash2 aria-hidden={true} className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickDetail(null)}
                    aria-label="Fechar"
                    className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                  >
                    <X aria-hidden={true} className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-4 p-5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="quick-detail-note"
                    className="block text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    Observação / Nota
                  </label>
                  <textarea
                    ref={quickNoteInputRef}
                    id="quick-detail-note"
                    rows={3}
                    value={quickNoteDraft}
                    onChange={(e) => setQuickNoteDraft(e.target.value)}
                    placeholder="Anote um detalhe ou motivo..."
                    className="w-full min-w-0 resize-y rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                  {quickDetail.source === "task" ? (
                    <button
                      type="button"
                      disabled={savingQuickNote}
                      onClick={() => void handleMarkQuickTaskNotDone()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3 text-xs font-semibold text-[var(--clay-ink)] transition hover:opacity-90 disabled:opacity-50"
                    >
                      <XCircle aria-hidden={true} className="h-3.5 w-3.5" />
                      <span>Não concluída</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    disabled={savingQuickNote}
                    onClick={() => void handleSaveQuickNote()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-55"
                  >
                    <Check aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>{savingQuickNote ? "Salvando..." : "Salvar nota"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal de Criacao / Edicao (Tarefa | Evento | Aniversario) */}
      <CalendarItemModal
        open={itemModalOpen}
        editing={editingTarget}
        defaults={modalDefaults}
        habits={habits}
        resolutionNodes={resolutionNodes}
        resolutionBoards={resolutionBoards}
        findRoutineConflicts={findConflicts}
        onClose={() => setItemModalOpen(false)}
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

      {/* Modal de escopo ao excluir rapidamente um bloco recorrente */}
      {pendingScopeDelete && (
        <RecurrenceScopeModal
          open={true}
          mode="delete"
          itemTitle={
            pendingScopeDelete.source === "routine"
              ? pendingScopeDelete.block.title
              : pendingScopeDelete.source === "event"
                ? pendingScopeDelete.event.title
                : pendingScopeDelete.task.title
          }
          occurrenceDate={selectedDate}
          onClose={() => setPendingScopeDelete(null)}
          onConfirm={async (scope) => {
            const target = pendingScopeDelete;
            setPendingScopeDelete(null);
            if (target.source === "routine") {
              await deleteBlockWithScope(target.block, selectedDate, scope);
            } else if (target.source === "event") {
              await deleteEventWithScope(target.event, selectedDate, scope);
            } else {
              await deleteTaskWithScope(target.task, selectedDate, scope);
            }
          }}
        />
      )}

      {/* Modal de IA Quebrar a Rotina (2x pontos) */}
      <RoutineBreakerModal
        open={breakerOpen}
        dateKey={selectedDate}
        hasRoutine={blocks.length > 0}
        onClose={() => setBreakerOpen(false)}
        onAcceptSuggestion={async (s) => {
          const res = await createCalendarTask({
            title: s.title,
            description: s.reason,
            priority: "medium",
            dueDate: selectedDate,
            startTime: s.suggestedStartTime,
            endTime: s.suggestedEndTime,
            statusNote: s.reason,
            isRoutineBreaker: true,
          });
          return res.ok;
        }}
      />
    </div>
  );
}
