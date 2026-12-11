"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CalendarRange,
  Clock,
  Loader2,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { useFormatters } from "@/hooks/useFormatters";
import { CleanMessageText } from "@/components/chat/CleanMessageText";
import { computeWeeklyRoutineAdherence } from "@/lib/routine/helpers";
import type { WeeklySummary } from "@/types/domain";

export function WeeklySummaryView() {
  const { data, patchData, openTasksTab } = useTony();
  const { formatCurrency, formatDate } = useFormatters();
  const [generating, setGenerating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const summaries = data?.weeklySummaries ?? [];
  const active =
    summaries.find((s) => s.id === selectedId) ?? summaries[0] ?? null;

  const routineAdherence = useMemo(
    () =>
      computeWeeklyRoutineAdherence(
        data?.routineBlocks ?? [],
        data?.routineBlockLogs ?? []
      ),
    [data?.routineBlocks, data?.routineBlockLogs]
  );

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await fetch("/api/weekly-summary/generate", {
        method: "POST",
      });
      if (res.ok) {
        const created = (await res.json()) as WeeklySummary;
        setSelectedId(created.id);
        patchData((prev) => ({
          ...prev,
          weeklySummaries: [
            created,
            ...prev.weeklySummaries.filter((s) => s.id !== created.id),
          ],
        }));
      }
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="h-full overflow-x-hidden overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="ciro-reveal ciro-reveal-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              Resumo Semanal
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Consolidado semanal com rotina, finanças, hábitos, tarefas e dieta.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={generating}
            className="flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {generating ? (
              <Loader2 aria-hidden={true} className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw aria-hidden={true} className="h-4 w-4" />
            )}
            <span>Gerar Resumo Agora</span>
          </button>
        </div>

        {/* Card de Aderencia a Rotina (ultimos 7 dias) */}
        <section
          aria-label="Aderência à Rotina"
          className="ciro-reveal ciro-reveal-2 w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                <Clock aria-hidden={true} className="h-3.5 w-3.5" />
                <span>Aderência à Rotina (7 dias)</span>
              </div>

              {routineAdherence.totalPlanned > 0 ? (
                <div className="mt-1 flex flex-wrap items-baseline gap-2">
                  <h2 className="font-editorial text-xl font-medium tabular-nums text-[var(--ink-primary)] sm:text-2xl">
                    {routineAdherence.totalCompleted} de{" "}
                    {routineAdherence.totalPlanned} blocos concluídos ·{" "}
                    <span className="text-[var(--accent)]">
                      {routineAdherence.adherencePct}%
                    </span>
                  </h2>
                </div>
              ) : (
                <h2 className="mt-1 font-editorial text-lg font-medium text-[var(--ink-primary)]">
                  Nenhum bloco de rotina planejado ainda
                </h2>
              )}
            </div>

            <button
              type="button"
              onClick={() => openTasksTab("calendar")}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <span>
                {routineAdherence.totalPlanned > 0
                  ? "Ver Rotina"
                  : "Montar Rotina"}
              </span>
              <ArrowRight aria-hidden={true} className="h-3.5 w-3.5" />
            </button>
          </div>

          {routineAdherence.totalPlanned > 0 ? (
            <div className="mt-4 space-y-4">
              {/* Barra geral de aderencia */}
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  style={{ width: `${routineAdherence.adherencePct}%` }}
                  className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
                />
              </div>

              {/* Distribuicao dos ultimos 7 dias */}
              <div className="grid grid-cols-7 gap-1.5">
                {routineAdherence.daysBreakdown.map((day) => {
                  const hasBlocks = day.planned > 0;
                  return (
                    <div
                      key={day.dateKey}
                      className="flex min-w-0 flex-col items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1 py-2 text-center"
                    >
                      <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                        {day.dayShort}
                      </span>
                      <div className="h-1.5 w-full max-w-[36px] overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          style={{ width: hasBlocks ? `${day.rate}%` : "0%" }}
                          className={`h-full rounded-full ${
                            day.rate >= 80
                              ? "bg-[var(--sage-ink)]"
                              : day.rate >= 40
                                ? "bg-[var(--accent)]"
                                : "bg-[var(--clay-ink)]"
                          }`}
                        />
                      </div>
                      <span className="text-[10px] font-medium tabular-nums text-[var(--ink-muted)]">
                        {hasBlocks ? `${day.completed}/${day.planned}` : "-"}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Melhor desempenho vs. Onde houve mais falhas (dia da semana e turno) */}
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="w-full min-w-0 overflow-hidden rounded-xl border border-[var(--sage-border)] bg-[var(--sage-bg)] p-3.5 text-xs text-[var(--sage-ink)]">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <TrendingUp aria-hidden={true} className="h-3.5 w-3.5 shrink-0" />
                    <span>Maior taxa de conclusão</span>
                  </div>
                  <div className="mt-1.5 space-y-1 text-[11px]">
                    {routineAdherence.bestDay && (
                      <p className="break-words">
                        Dia:{" "}
                        <strong>
                          {routineAdherence.bestDay.label} (
                          {routineAdherence.bestDay.rate}% ·{" "}
                          {routineAdherence.bestDay.completed}/
                          {routineAdherence.bestDay.planned})
                        </strong>
                      </p>
                    )}
                    {routineAdherence.bestShift && (
                      <p className="break-words">
                        Turno:{" "}
                        <strong>
                          {routineAdherence.bestShift.label} (
                          {routineAdherence.bestShift.rate}% ·{" "}
                          {routineAdherence.bestShift.completed}/
                          {routineAdherence.bestShift.planned})
                        </strong>
                      </p>
                    )}
                  </div>
                </div>

                <div className="w-full min-w-0 overflow-hidden rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] p-3.5 text-xs text-[var(--clay-ink)]">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertCircle aria-hidden={true} className="h-3.5 w-3.5 shrink-0" />
                    <span>Onde houve mais falhas</span>
                  </div>
                  <div className="mt-1.5 space-y-1 text-[11px]">
                    {routineAdherence.worstDay || routineAdherence.worstShift ? (
                      <>
                        {routineAdherence.worstDay && (
                          <p className="break-words">
                            Dia:{" "}
                            <strong>
                              {routineAdherence.worstDay.label} (
                              {routineAdherence.worstDay.missed}{" "}
                              {routineAdherence.worstDay.missed === 1
                                ? "falha"
                                : "falhas"}{" "}
                              · {routineAdherence.worstDay.rate}%)
                            </strong>
                          </p>
                        )}
                        {routineAdherence.worstShift && (
                          <p className="break-words">
                            Turno:{" "}
                            <strong>
                              {routineAdherence.worstShift.label} (
                              {routineAdherence.worstShift.missed}{" "}
                              {routineAdherence.worstShift.missed === 1
                                ? "falha"
                                : "falhas"}{" "}
                              · {routineAdherence.worstShift.rate}%)
                            </strong>
                          </p>
                        )}
                      </>
                    ) : (
                      <p>
                        <strong>Nenhuma falha nos últimos 7 dias!</strong> Você
                        cumpriu 100% dos blocos planejados.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Resumo rapido por turno (Manha / Tarde / Noite) */}
              {routineAdherence.shiftsBreakdown.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--ink-secondary)]">
                  <span className="font-medium text-[var(--ink-muted)]">
                    Por turno:
                  </span>
                  {routineAdherence.shiftsBreakdown.map((shift) => (
                    <span
                      key={shift.key}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-semibold tabular-nums text-[var(--ink-primary)]"
                    >
                      {shift.label}: {shift.rate}% ({shift.completed}/
                      {shift.planned})
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[var(--ink-secondary)]">
              Crie seus blocos na aba Agenda &gt; Calendário para acompanhar sua
              consistência por dia da semana e por turno (manhã, tarde e noite).
            </p>
          )}
        </section>

        {summaries.length > 1 && (
          <div className="ciro-reveal ciro-reveal-2 flex flex-wrap gap-2">
            {summaries.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedId(s.id)}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold tabular-nums transition ${
                  active?.id === s.id
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <CalendarRange aria-hidden={true} className="h-3.5 w-3.5" />
                <span>
                  {formatDate(s.weekStart)} a {formatDate(s.weekEnd)}
                </span>
              </button>
            ))}
          </div>
        )}

        {active ? (
          <div className="space-y-5">
            <div className="ciro-reveal ciro-reveal-3 grid grid-cols-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="p-4">
                <div className="text-xs font-medium text-[var(--ink-secondary)]">
                  Saldo da semana
                </div>
                <div
                  className={`mt-1 font-editorial text-xl font-semibold tabular-nums ${
                    active.metrics.netBalance >= 0
                      ? "text-[var(--sage-ink)]"
                      : "text-[var(--clay-ink)]"
                  }`}
                >
                  {formatCurrency(active.metrics.netBalance)}
                </div>
              </div>
              <div className="border-l border-[var(--border-subtle)] p-4 sm:border-l-0">
                <div className="text-xs font-medium text-[var(--ink-secondary)]">
                  Tarefas concluídas
                </div>
                <div className="mt-1 font-editorial text-xl font-semibold tabular-nums text-[var(--ink-primary)]">
                  {active.metrics.tasksCompleted}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-medium text-[var(--ink-secondary)]">
                  Check-ins hábitos
                </div>
                <div className="mt-1 font-editorial text-xl font-semibold tabular-nums text-[var(--ink-primary)]">
                  {active.metrics.habitCheckins}
                </div>
              </div>
              <div className="border-l border-[var(--border-subtle)] p-4 sm:border-l-0">
                <div className="text-xs font-medium text-[var(--ink-secondary)]">
                  Média dieta
                </div>
                <div className="mt-1 font-editorial text-xl font-semibold tabular-nums text-[var(--ink-primary)]">
                  {active.metrics.avgDailyCalories} kcal/d
                </div>
              </div>
            </div>

            <article className="ciro-reveal ciro-reveal-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3 text-xs text-[var(--ink-secondary)]">
                <span className="tabular-nums">
                  Período: {formatDate(active.weekStart)} a{" "}
                  {formatDate(active.weekEnd)}
                </span>
                <span className="tabular-nums">
                  Gerado em {formatDate(active.createdAt)}
                </span>
              </div>
              <div className="text-sm leading-relaxed text-[var(--ink-primary)]">
                <CleanMessageText text={active.summaryMarkdown} />
              </div>
            </article>
          </div>
        ) : (
          <div className="ciro-reveal ciro-reveal-2 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--ink-secondary)]">
            Nenhum resumo semanal gerado ainda. Clique em &ldquo;Gerar Resumo
            Agora&rdquo;.
          </div>
        )}
      </div>
    </div>
  );
}
