"use client";

import React, { useState } from "react";
import { CalendarRange, Loader2, RefreshCw } from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { CleanMessageText } from "@/components/chat/CleanMessageText";

import type { WeeklySummary } from "@/types/domain";

function formatBRL(v: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(v);
}

export function WeeklySummaryView() {
  const { data, patchData } = useTony();
  const [generating, setGenerating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const summaries = data?.weeklySummaries ?? [];
  const active =
    summaries.find((s) => s.id === selectedId) ?? summaries[0] ?? null;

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
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="ciro-reveal ciro-reveal-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              Resumo Semanal
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Consolidado semanal com finanças, hábitos, tarefas e dieta.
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
                  {s.weekStart} a {s.weekEnd}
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
                  {formatBRL(active.metrics.netBalance)}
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
                  Período: {active.weekStart} a {active.weekEnd}
                </span>
                <span className="tabular-nums">
                  Gerado em{" "}
                  {new Date(active.createdAt).toLocaleDateString("pt-BR")}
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
