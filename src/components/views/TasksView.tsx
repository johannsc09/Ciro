"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Columns3,
  GripVertical,
  List,
  Plus,
  Trash2,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { WeeklyRoutinePanel } from "@/components/tasks/WeeklyRoutinePanel";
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

export function TasksView() {
  const {
    data,
    patchData,
    setTaskStatusOptimistic,
    deleteWithUndo,
    tasksSubTab,
    setTasksSubTab,
  } = useTony();
  const viewMode = tasksSubTab;
  const setViewMode = setTasksSubTab;
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [isDesktopPointer, setIsDesktopPointer] = useState(false);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(pointer: fine) and (min-width: 768px)");
    const sync = () => setIsDesktopPointer(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const tasks = data?.tasks ?? [];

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

  const setStatus = (id: string, status: TaskStatus) => {
    void setTaskStatusOptimistic(id, status);
  };

  const removeTask = (id: string) => {
    const item = tasks.find((t) => t.id === id);
    if (!item) return;
    void deleteWithUndo({ type: "task", item });
  };

  const calendarDays = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstWeekday = new Date(year, month, 1).getDay();
    const cells: Array<{ day: number | null; dateStr: string }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null, dateStr: `empty-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mStr = String(month + 1).padStart(2, "0");
      const dStr = String(d).padStart(2, "0");
      cells.push({ day: d, dateStr: `${year}-${mStr}-${dStr}` });
    }
    return {
      monthLabel: now.toLocaleDateString("pt-BR", {
        month: "long",
        year: "numeric",
      }),
      cells,
    };
  }, []);

  return (
    <div className="h-full overflow-x-hidden overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="ciro-reveal ciro-reveal-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              Tarefas
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Visualize em Lista, Quadro Kanban, Calendário ou Rotina semanal.
            </p>
          </div>
          <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition sm:px-3 ${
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
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition sm:px-3 ${
                viewMode === "kanban"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Columns3 aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition sm:px-3 ${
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
              onClick={() => setViewMode("routine")}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition sm:px-3 ${
                viewMode === "routine"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Clock aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Rotina</span>
            </button>
          </div>
        </div>

        {/* Add Task */}
        {viewMode !== "routine" && (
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
          <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
            Ex.: Enviar relatório, marcar consulta, revisar apresentação.
          </p>
        </form>
        )}

        {viewMode === "routine" && <WeeklyRoutinePanel />}

        {viewMode === "list" && (
          <div className="ciro-reveal ciro-reveal-3 space-y-2">
            {tasks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
                Nenhuma tarefa cadastrada ainda. Crie sua primeira tarefa acima.
              </div>
            ) : (
              tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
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
                      className="text-[var(--sage-ink)]"
                    >
                      {t.status === "done" ? (
                        <CheckCircle2 aria-hidden={true} className="h-5 w-5" />
                      ) : (
                        <Circle
                          aria-hidden={true}
                          className="h-5 w-5 text-[var(--ink-muted)] hover:text-[var(--sage-ink)]"
                        />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div
                        className={`truncate text-sm font-semibold ${
                          t.status === "done"
                            ? "text-[var(--ink-muted)] line-through"
                            : "text-[var(--ink-primary)]"
                        }`}
                      >
                        {t.title}
                      </div>
                      {t.dueDate && (
                        <div className="text-xs tabular-nums text-[var(--ink-secondary)]">
                          Prazo: {t.dueDate}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${PRIORITY_BADGE[t.priority]}`}
                    >
                      {PRIORITY_LABEL[t.priority]}
                    </span>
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

        {viewMode === "kanban" && (
          <div className="ciro-reveal ciro-reveal-3 grid gap-4 md:grid-cols-3">
            {(
              [
                ["todo", "A Fazer"],
                ["in_progress", "Em Andamento"],
                ["done", "Concluídas"],
              ] as const
            ).map(([colStatus, colLabel]) => {
              const colTasks = tasks.filter((t) => t.status === colStatus);
              const draggedTask = draggedTaskId
                ? tasks.find((t) => t.id === draggedTaskId)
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
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDragOverCol((prev) => (prev === colStatus ? null : prev));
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
                    const task = tasks.find((t) => t.id === id);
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
                      <>
                        {colTasks.map((t) => {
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
                              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                <span
                                  className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${PRIORITY_BADGE[t.priority]}`}
                                >
                                  {PRIORITY_LABEL[t.priority]}
                                </span>
                                {t.dueDate && (
                                  <span className="text-xs tabular-nums text-[var(--ink-secondary)]">
                                    {t.dueDate}
                                  </span>
                                )}
                              </div>
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {(["todo", "in_progress", "done"] as const)
                                  .filter((s) => s !== colStatus)
                                  .map((next) => (
                                    <button
                                      key={next}
                                      type="button"
                                      onClick={() => setStatus(t.id, next)}
                                      className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                    >
                                      {next === "todo"
                                        ? "Mover p/ A fazer"
                                        : next === "in_progress"
                                          ? "Em andamento"
                                          : "Concluir"}
                                    </button>
                                  ))}
                              </div>
                            </div>
                          );
                        })}
                        {isDropTarget && (
                          <div className="rounded-xl border border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/35 p-3 text-center text-xs font-medium text-[var(--accent)]">
                            Soltar em {colLabel}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {viewMode === "calendar" && (
          <div className="ciro-reveal ciro-reveal-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <h2 className="mb-4 font-editorial text-lg font-medium capitalize text-[var(--ink-primary)]">
              {calendarDays.monthLabel}
            </h2>
            <div className="grid grid-cols-7 gap-2 text-center text-xs text-[var(--ink-secondary)]">
              {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
                <div key={d} className="py-1 font-semibold">
                  {d}
                </div>
              ))}
              {calendarDays.cells.map((cell) => {
                if (!cell.day) {
                  return <div key={cell.dateStr} className="min-h-[76px]" />;
                }
                const dayTasks = tasks.filter(
                  (t) => t.dueDate === cell.dateStr
                );
                return (
                  <div
                    key={cell.dateStr}
                    className="flex min-h-[76px] flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5 text-left"
                  >
                    <span className="text-[11px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                      {cell.day}
                    </span>
                    <div className="mt-1 space-y-1">
                      {dayTasks.map((t) => (
                        <div
                          key={t.id}
                          className="truncate rounded bg-[var(--sage-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--sage-ink)]"
                        >
                          {t.title}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
