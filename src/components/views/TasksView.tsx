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
  Circle,
  Columns3,
  FileText,
  GripVertical,
  List,
  Plus,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { useFormatters } from "@/hooks/useFormatters";
import { getSaoPauloNowInfo } from "@/lib/routine/helpers";
import { extractDateKey } from "@/lib/formatters";
import { UnifiedCalendarPanel } from "@/components/tasks/UnifiedCalendarPanel";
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

function isFinishedInPastDay(task: TaskItem, todayKey: string): boolean {
  if (task.status !== "done" && task.status !== "not_done") return false;
  if (task.dueDate && task.dueDate < todayKey) return true;
  const updatedKey = extractDateKey(task.updatedAt);
  if (updatedKey && updatedKey < todayKey) return true;
  return false;
}

export function TasksView() {
  const {
    data,
    patchData,
    setTaskStatusOptimistic,
    archiveTasksOptimistic,
    deleteWithUndo,
    tasksSubTab,
    setTasksSubTab,
  } = useTony();
  const { formatDate, formatTimeRange } = useFormatters();
  const viewMode = tasksSubTab;
  const setViewMode = setTasksSubTab;

  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [isDesktopPointer, setIsDesktopPointer] = useState(false);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

  // Gaveta escondida de Arquivo / Historico
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveFilter, setArchiveFilter] = useState<
    "all" | "done" | "not_done"
  >("all");

  // Modal rapido para marcar "Nao concluida" com observacao
  const [notDoneTarget, setNotDoneTarget] = useState<TaskItem | null>(null);
  const [notDoneNote, setNotDoneNote] = useState("");

  useEffect(() => {
    const mq = window.matchMedia("(pointer: fine) and (min-width: 768px)");
    const sync = () => setIsDesktopPointer(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const todayKey = useMemo(() => getSaoPauloNowInfo().dateKey, []);
  const autoArchive = data?.profile.autoArchiveTasks ?? true;
  const allTasks = useMemo(() => data?.tasks ?? [], [data?.tasks]);

  // Separa tarefas ativas vs. arquivadas (automatico + manual) e atrasadas em aberto
  const { activeTasks, overdueOpenTasks, archivedTasks, finishedTodayActiveIds } =
    useMemo(() => {
      const active: TaskItem[] = [];
      const overdue: TaskItem[] = [];
      const archived: TaskItem[] = [];
      const finishedTodayIds: string[] = [];

      for (const t of allTasks) {
        const isAutoArchived = autoArchive && isFinishedInPastDay(t, todayKey);
        if (t.archived || isAutoArchived) {
          archived.push(t);
          continue;
        }
        if (
          (t.status === "todo" || t.status === "in_progress") &&
          t.dueDate &&
          t.dueDate < todayKey
        ) {
          overdue.push(t);
        }
        if (t.status === "done" || t.status === "not_done") {
          finishedTodayIds.push(t.id);
        }
        active.push(t);
      }

      return {
        activeTasks: active,
        overdueOpenTasks: overdue,
        archivedTasks: archived,
        finishedTodayActiveIds: finishedTodayIds,
      };
    }, [allTasks, autoArchive, todayKey]);

  const filteredArchivedTasks = useMemo(() => {
    if (archiveFilter === "all") return archivedTasks;
    return archivedTasks.filter((t) => t.status === archiveFilter);
  }, [archiveFilter, archivedTasks]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const due = dueDate || null;
    const tempId = `__tmp_task_${Date.now()}`;
    const nowIso = new Date().toISOString();
    const optimistic: TaskItem = {
      id: tempId,
      userId: data?.profile.userId ?? "local",
      title: cleanTitle,
      description: "",
      status: "todo",
      priority,
      dueDate: due,
      archived: false,
      isRoutineBreaker: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setTitle("");
    setDueDate("");
    patchData((prev) => ({ ...prev, tasks: [optimistic, ...prev.tasks] }));

    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cleanTitle,
          priority,
          dueDate: due,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const created = (await res.json()) as TaskItem;
      patchData((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === tempId ? created : t)),
      }));
    } catch {
      patchData((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== tempId),
      }));
    }
  };

  const setStatus = (
    id: string,
    status: TaskStatus,
    statusNote?: string | null
  ) => {
    void setTaskStatusOptimistic(id, status, statusNote);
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

  const removeTask = (id: string) => {
    const item = allTasks.find((t) => t.id === id);
    if (!item) return;
    void deleteWithUndo({ type: "task", item });
  };

  const openNotDoneModal = (task: TaskItem) => {
    setNotDoneTarget(task);
    setNotDoneNote(task.statusNote ?? "");
  };

  const confirmNotDone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!notDoneTarget) return;
    const clean = notDoneNote.trim() || null;
    setStatus(notDoneTarget.id, "not_done", clean);
    setNotDoneTarget(null);
    setNotDoneNote("");
  };

  const handleOrganizeFinished = () => {
    if (finishedTodayActiveIds.length === 0) return;
    void archiveTasksOptimistic(finishedTodayActiveIds, true);
  };

  // Tarefas da Lista (excluindo abertas atrasadas que ja aparecem no bloco Atrasadas no topo)
  const overdueIdSet = new Set(overdueOpenTasks.map((t) => t.id));
  const nonOverdueActiveTasks = activeTasks.filter((t) => !overdueIdSet.has(t.id));

  return (
    <div className="h-full overflow-x-hidden overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Cabecalho: Calendario em 1o lugar! */}
        <div className="ciro-reveal ciro-reveal-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              Tarefas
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
            {/* Formulario de criacao rapida de tarefa */}
            <form
              onSubmit={handleAdd}
              className="ciro-reveal ciro-reveal-2 w-full min-w-0 space-y-2 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            >
              <div className="grid min-w-0 items-end gap-2.5 sm:grid-cols-5">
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
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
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
              </div>
            </form>

            {/* Barra de Organizacao + Botao da Aba Escondida (Arquivo) */}
            <div className="ciro-reveal ciro-reveal-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[11px] text-[var(--ink-secondary)]">
                Mostrando <strong>{activeTasks.length}</strong>{" "}
                {activeTasks.length === 1 ? "tarefa ativa" : "tarefas ativas"}
                {autoArchive && " · Finalizadas de dias anteriores arquivam automaticamente"}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {finishedTodayActiveIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleOrganizeFinished}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    <Archive aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>
                      Organizar finalizadas ({finishedTodayActiveIds.length})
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
            {overdueOpenTasks.length > 0 && (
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
                  {overdueOpenTasks.map((t) => (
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
                          onClick={() => setStatus(t.id, "done")}
                          className="min-h-[30px] rounded-lg border border-[var(--sage-border)] bg-[var(--sage-bg)] px-2.5 text-[11px] font-semibold text-[var(--sage-ink)]"
                        >
                          Concluir
                        </button>
                        <button
                          type="button"
                          onClick={() => openNotDoneModal(t)}
                          className="min-h-[30px] rounded-lg border border-[var(--clay-border)] bg-[var(--clay-bg)] px-2.5 text-[11px] font-semibold text-[var(--clay-ink)]"
                        >
                          Não concluída
                        </button>
                        <button
                          type="button"
                          onClick={() => void archiveTasksOptimistic([t.id], true)}
                          aria-label={`Arquivar ${t.title}`}
                          className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                        >
                          <Archive aria-hidden={true} className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Gaveta escondida: Arquivo / Historico */}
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
                      Tarefas concluídas, não concluídas ou arquivadas de dias anteriores.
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

                {filteredArchivedTasks.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--ink-muted)]">
                    Nenhuma tarefa neste filtro do arquivo.
                  </p>
                ) : (
                  <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                    {filteredArchivedTasks.map((t) => (
                      <div
                        key={t.id}
                        className="flex w-full min-w-0 flex-wrap items-start justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5"
                      >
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
                          {t.dueDate && (
                            <div className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                              Data: {formatDate(t.dueDate)}
                            </div>
                          )}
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
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void restoreArchivedTask(t)}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                          >
                            <ArchiveRestore aria-hidden={true} className="h-3 w-3" />
                            <span>Restaurar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => removeTask(t.id)}
                            aria-label={`Excluir tarefa ${t.title}`}
                            className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                          >
                            <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* LISTA */}
            {viewMode === "list" && (
              <div className="ciro-reveal ciro-reveal-3 space-y-2">
                {nonOverdueActiveTasks.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
                    Nenhuma tarefa ativa no momento. Crie uma tarefa acima ou consulte o Arquivo.
                  </div>
                ) : (
                  nonOverdueActiveTasks.map((t) => (
                    <div
                      key={t.id}
                      className="flex w-full min-w-0 flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setStatus(t.id, t.status === "done" ? "todo" : "done")
                          }
                          aria-label={
                            t.status === "done"
                              ? `Reabrir tarefa ${t.title}`
                              : `Concluir tarefa ${t.title}`
                          }
                          className="mt-0.5 shrink-0 text-[var(--sage-ink)]"
                        >
                          {t.status === "done" ? (
                            <CheckCircle2 aria-hidden={true} className="h-5 w-5" />
                          ) : t.status === "not_done" ? (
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
                            <span
                              className={`break-words text-sm font-semibold [overflow-wrap:anywhere] ${
                                t.status === "done"
                                  ? "text-[var(--ink-muted)] line-through"
                                  : "text-[var(--ink-primary)]"
                              }`}
                            >
                              {t.title}
                            </span>
                            {t.isRoutineBreaker && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--honey-border)] bg-[var(--honey-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--honey-ink)]">
                                <Sparkles aria-hidden={true} className="h-2.5 w-2.5" />
                                <span>2x pts</span>
                              </span>
                            )}
                            {t.status === "not_done" && (
                              <span className="rounded-md border border-[var(--clay-border)] bg-[var(--clay-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--clay-ink)]">
                                Não concluída
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs tabular-nums text-[var(--ink-secondary)]">
                            {t.dueDate && <span>Prazo: {formatDate(t.dueDate)}</span>}
                            {t.startTime && (
                              <span>
                                {formatTimeRange(t.startTime, t.endTime)}
                              </span>
                            )}
                          </div>
                          {t.statusNote && (
                            <p className="mt-1 break-words text-[11px] text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
                              Obs.: {t.statusNote}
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
                        {t.status !== "done" && t.status !== "not_done" && (
                          <button
                            type="button"
                            onClick={() => openNotDoneModal(t)}
                            title="Marcar como Não concluída"
                            aria-label={`Marcar ${t.title} como não concluída`}
                            className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                          >
                            <XCircle aria-hidden={true} className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void archiveTasksOptimistic([t.id], true)}
                          title="Mover para Arquivo"
                          aria-label={`Arquivar tarefa ${t.title}`}
                          className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                        >
                          <Archive aria-hidden={true} className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeTask(t.id)}
                          aria-label={`Excluir tarefa ${t.title}`}
                          className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                        >
                          <Trash2 aria-hidden={true} className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* KANBAN (preservando arraste somente no PC) */}
            {viewMode === "kanban" && (
              <div className="ciro-reveal ciro-reveal-3 grid gap-4 md:grid-cols-3">
                {(
                  [
                    ["todo", "A Fazer"],
                    ["in_progress", "Em Andamento"],
                    ["done", "Concluídas"],
                  ] as const
                ).map(([colStatus, colLabel]) => {
                  const colTasks = activeTasks.filter((t) =>
                    colStatus === "done"
                      ? t.status === "done" || t.status === "not_done"
                      : t.status === colStatus
                  );
                  const draggedTask = draggedTaskId
                    ? activeTasks.find((t) => t.id === draggedTaskId)
                    : null;
                  const isDropTarget =
                    isDesktopPointer &&
                    dragOverCol === colStatus &&
                    Boolean(draggedTask) &&
                    draggedTask?.status !== colStatus;

                  return (
                    <div
                      key={colStatus}
                      onDragOver={(e) => {
                        if (!isDesktopPointer || !draggedTaskId) return;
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
                        const id =
                          draggedTaskId || e.dataTransfer.getData("text/plain");
                        setDraggedTaskId(null);
                        setDragOverCol(null);
                        if (!id) return;
                        const task = activeTasks.find((t) => t.id === id);
                        if (task && task.status !== colStatus) {
                          setStatus(id, colStatus);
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
                          {colTasks.length}
                        </span>
                      </div>
                      <div className="min-h-[84px] flex-1 space-y-2.5">
                        {colTasks.length === 0 ? (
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
                          colTasks.map((t) => {
                            const isDragging = draggedTaskId === t.id;
                            return (
                              <div
                                key={t.id}
                                draggable={isDesktopPointer}
                                onDragStart={(e) => {
                                  if (!isDesktopPointer) return;
                                  setDraggedTaskId(t.id);
                                  e.dataTransfer.effectAllowed = "move";
                                  e.dataTransfer.setData("text/plain", t.id);
                                }}
                                onDragEnd={() => {
                                  setDraggedTaskId(null);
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
                                    <span className="break-words text-sm font-semibold text-[var(--ink-primary)] [overflow-wrap:anywhere]">
                                      {t.title}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => removeTask(t.id)}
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
                                    {t.isRoutineBreaker && (
                                      <span className="rounded-md border border-[var(--honey-border)] bg-[var(--honey-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--honey-ink)]">
                                        2x pts
                                      </span>
                                    )}
                                    {t.status === "not_done" && (
                                      <span className="rounded-md border border-[var(--clay-border)] bg-[var(--clay-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--clay-ink)]">
                                        Não concluída
                                      </span>
                                    )}
                                  </div>
                                  {t.dueDate && (
                                    <span className="text-xs tabular-nums text-[var(--ink-secondary)]">
                                      {formatDate(t.dueDate)}
                                    </span>
                                  )}
                                </div>

                                {t.statusNote && (
                                  <p className="mt-1.5 break-words text-[11px] text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
                                    Obs.: {t.statusNote}
                                  </p>
                                )}

                                <div className="mt-3 flex flex-wrap gap-1.5">
                                  {(["todo", "in_progress", "done"] as const)
                                    .filter((s) => s !== t.status)
                                    .map((next) => (
                                      <button
                                        key={next}
                                        type="button"
                                        onClick={() => setStatus(t.id, next)}
                                        className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                      >
                                        {next === "todo"
                                          ? "A fazer"
                                          : next === "in_progress"
                                            ? "Em andamento"
                                            : "Concluir"}
                                      </button>
                                    ))}
                                  {t.status !== "not_done" && (
                                    <button
                                      type="button"
                                      onClick={() => openNotDoneModal(t)}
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
                    {notDoneTarget.title}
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
