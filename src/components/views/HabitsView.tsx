"use client";

import React, { useMemo, useState } from "react";
import { Check, Flame, Plus, Trash2 } from "lucide-react";
import { useTony } from "@/context/TonyContext";
import type { Habit, HabitWithStats } from "@/types/domain";

export function HabitsView() {
  const { data, patchData, toggleHabitOptimistic, deleteWithUndo } = useTony();
  const [name, setName] = useState("");
  const [selectedHabitId, setSelectedHabitId] = useState<string | null>(null);

  const habits = data?.habits ?? [];
  const activeHabit =
    habits.find((h) => h.id === selectedHabitId) ?? habits[0] ?? null;

  const todayKey = useMemo(
    () =>
      new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      }),
    []
  );

  const monthGrid = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const days = new Date(y, m + 1, 0).getDate();
    return {
      label: now.toLocaleDateString("pt-BR", {
        month: "long",
        year: "numeric",
      }),
      dates: Array.from({ length: days }, (_, idx) => {
        const d = idx + 1;
        const mStr = String(m + 1).padStart(2, "0");
        const dStr = String(d).padStart(2, "0");
        return { day: d, dateKey: `${y}-${mStr}-${dStr}` };
      }),
    };
  }, []);

  const handleAddHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    const tempId = `__tmp_habit_${Date.now()}`;
    const optimistic: HabitWithStats = {
      id: tempId,
      userId: data?.profile.userId ?? "local",
      name: cleanName,
      icon: "flame",
      color: "terracotta",
      frequency: "daily",
      createdAt: new Date().toISOString(),
      streak: 0,
      completedToday: false,
      completedDates: [],
    };
    setName("");
    patchData((prev) => ({ ...prev, habits: [...prev.habits, optimistic] }));

    try {
      const res = await fetch("/api/habits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanName }),
      });
      if (!res.ok) throw new Error("Failed");
      const created = (await res.json()) as Habit;
      patchData((prev) => ({
        ...prev,
        habits: prev.habits.map((h) =>
          h.id === tempId
            ? { ...created, streak: 0, completedToday: false, completedDates: [] }
            : h
        ),
      }));
    } catch {
      patchData((prev) => ({
        ...prev,
        habits: prev.habits.filter((h) => h.id !== tempId),
      }));
    }
  };

  const toggleDate = (habitId: string, dateKey?: string) => {
    void toggleHabitOptimistic(habitId, dateKey);
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="ciro-reveal ciro-reveal-1">
          <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
            Hábitos
          </h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Sequência visual diária e calendário mensal de consistência.
          </p>
        </div>

        <form
          onSubmit={handleAddHabit}
          className="ciro-reveal ciro-reveal-2 space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <div className="flex flex-wrap items-end gap-2.5">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label
                htmlFor="new-habit-input"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Nome do hábito
              </label>
              <input
                id="new-habit-input"
                type="text"
                required
                placeholder="Ex.: Meditar 10 min"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
            </div>
            <button
              type="submit"
              className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              <Plus aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Criar Hábito</span>
            </button>
          </div>
          <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
            Ex.: Meditar 10 minutos, beber 2L de água, ler 15 páginas.
          </p>
        </form>

        {habits.length === 0 ? (
          <div className="ciro-reveal ciro-reveal-3 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
            Nenhum hábito cadastrado ainda. Crie seu primeiro hábito acima para
            acompanhar sua sequência diária.
          </div>
        ) : (
          <div className="ciro-reveal ciro-reveal-3 grid gap-6 lg:grid-cols-2">
            {/* Lista de hábitos */}
            <div className="space-y-3">
              {habits.map((h) => {
                const selected = activeHabit?.id === h.id;
                return (
                  <div
                    key={h.id}
                    className={`flex items-center justify-between gap-2 rounded-2xl border p-4 transition ${
                      selected
                        ? "border-[var(--accent)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <button
                        type="button"
                        onClick={() => toggleDate(h.id)}
                        aria-label={
                          h.completedToday
                            ? `Desmarcar ${h.name} hoje`
                            : `Marcar ${h.name} feito hoje`
                        }
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                          h.completedToday
                            ? "border-[var(--sage-ink)] bg-[var(--sage-ink)] text-[var(--bg-surface)]"
                            : "border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--sage-ink)] hover:text-[var(--sage-ink)]"
                        }`}
                      >
                        <Check aria-hidden={true} className="h-5 w-5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedHabitId(h.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                          {h.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                          <Flame
                            aria-hidden={true}
                            className="h-3.5 w-3.5 text-[var(--honey-ink)]"
                          />
                          <span>
                            Sequência:{" "}
                            <strong className="tabular-nums text-[var(--ink-primary)]">
                              {h.streak}
                            </strong>{" "}
                            {h.streak === 1 ? "dia" : "dias"}
                          </span>
                        </div>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void deleteWithUndo({ type: "habit", item: h })
                      }
                      aria-label={`Excluir hábito ${h.name}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                    >
                      <Trash2 aria-hidden={true} className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Calendário Mensal */}
            {activeHabit && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                      {activeHabit.name}
                    </h2>
                    <p className="text-xs capitalize text-[var(--ink-secondary)]">
                      Calendário de {monthGrid.label} (clique em um dia para
                      alternar)
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--honey-bg)] px-2.5 py-1 text-xs font-semibold tabular-nums text-[var(--honey-ink)]">
                    <Flame aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>{activeHabit.streak}d</span>
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-2">
                  {monthGrid.dates.map(({ day, dateKey }) => {
                    const done = activeHabit.completedDates.includes(dateKey);
                    const isFuture = dateKey > todayKey;
                    return (
                      <button
                        key={dateKey}
                        type="button"
                        disabled={isFuture}
                        onClick={() => toggleDate(activeHabit.id, dateKey)}
                        aria-label={
                          isFuture
                            ? `Dia ${day}: data futura indisponível`
                            : `Dia ${day}: ${done ? "concluído" : "pendente"}`
                        }
                        aria-pressed={done}
                        title={isFuture ? "Dia futuro" : undefined}
                        className={`flex h-10 items-center justify-center rounded-xl border text-xs font-semibold tabular-nums transition ${
                          isFuture
                            ? "border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 text-[var(--ink-muted)] opacity-45"
                            : done
                              ? "border-[var(--sage-ink)] bg-[var(--sage-bg)] text-[var(--sage-ink)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-3 text-[11px] leading-snug text-[var(--ink-muted)]">
                  Check-ins registrados hoje ou ontem contam para Pontos de Ritmo e cosméticos. Datas futuras ficam bloqueadas.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
