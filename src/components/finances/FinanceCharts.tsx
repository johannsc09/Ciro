"use client";

import React from "react";
import { useFormatters } from "@/hooks/useFormatters";

export interface ChartSeriesPoint {
  label: string;
  income: number;
  expense: number;
}

export interface CategorySlice {
  category: string;
  amount: number;
  pct: number;
}

const SLICE_COLORS = [
  "#2F7A52",
  "#BD4C24",
  "#2C6794",
  "#B57B1C",
  "#9B4B6E",
  "#2D7B7B",
];

export function IncomeExpenseBarChart({
  title,
  subtitle,
  points,
}: {
  title: string;
  subtitle: string;
  points: ChartSeriesPoint[];
}) {
  const { formatCurrency: formatBRL } = useFormatters();
  const maxVal = Math.max(
    1,
    ...points.flatMap((p) => [p.income, p.expense])
  );

  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
            {title}
          </h3>
          <p className="text-xs text-[var(--ink-secondary)]">{subtitle}</p>
        </div>
        <div className="flex items-center gap-3 text-xs font-medium text-[var(--ink-secondary)]">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--sage-ink)]" />
            Entradas
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--clay-ink)]" />
            Saídas
          </span>
        </div>
      </div>

      <div className="flex h-48 items-end gap-1.5 sm:gap-2.5">
        {points.map((pt) => {
          const inPct = Math.round((pt.income / maxVal) * 100);
          const outPct = Math.round((pt.expense / maxVal) * 100);
          return (
            <div
              key={pt.label}
              className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
              title={`${pt.label}: Entradas ${formatBRL(pt.income)} | Saídas ${formatBRL(pt.expense)}`}
            >
              <div className="flex h-full w-full items-end justify-center gap-1">
                <div
                  className="w-2.5 rounded-t bg-[var(--sage-ink)]/85 transition-all group-hover:bg-[var(--sage-ink)] sm:w-3.5"
                  style={{ height: `${Math.max(pt.income > 0 ? 6 : 2, inPct)}%` }}
                />
                <div
                  className="w-2.5 rounded-t bg-[var(--clay-ink)]/85 transition-all group-hover:bg-[var(--clay-ink)] sm:w-3.5"
                  style={{ height: `${Math.max(pt.expense > 0 ? 6 : 2, outPct)}%` }}
                />
              </div>
              <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                {pt.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CategoryDonutChart({
  slices,
  totalExpense,
}: {
  slices: CategorySlice[];
  totalExpense: number;
}) {
  const { formatCurrency: formatBRL } = useFormatters();
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  const segments = slices.reduce<
    Array<CategorySlice & { color: string; dash: number; offset: number }>
  >((acc, slice, idx) => {
    const prevPct = acc.reduce((sum, item) => sum + item.pct, 0);
    const dash = (slice.pct / 100) * circumference;
    const offset = -((prevPct / 100) * circumference);
    acc.push({
      ...slice,
      color: SLICE_COLORS[idx % SLICE_COLORS.length],
      dash,
      offset,
    });
    return acc;
  }, []);

  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
      <h3 className="mb-1 font-editorial text-lg font-medium text-[var(--ink-primary)]">
        Gastos por categoria
      </h3>
      <p className="mb-4 text-xs text-[var(--ink-secondary)]">
        Distribuição das saídas no período selecionado
      </p>

      {slices.length === 0 ? (
        <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] text-xs text-[var(--ink-secondary)]">
          Nenhuma despesa registrada neste período.
        </div>
      ) : (
        <div className="flex flex-col items-center gap-5 sm:flex-row">
          <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
            <svg viewBox="0 0 130 130" className="h-36 w-36 -rotate-90">
              <circle
                cx="65"
                cy="65"
                r={radius}
                fill="none"
                stroke="var(--bg-subtle)"
                strokeWidth="16"
              />
              {segments.map((seg) => (
                <circle
                  key={seg.category}
                  cx="65"
                  cy="65"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="16"
                  strokeDasharray={`${seg.dash} ${circumference}`}
                  strokeDashoffset={seg.offset}
                />
              ))}
            </svg>
            <div className="absolute text-center">
              <div className="text-[10px] font-medium text-[var(--ink-secondary)]">
                Total
              </div>
              <div className="text-xs font-bold tabular-nums text-[var(--ink-primary)]">
                {formatBRL(totalExpense)}
              </div>
            </div>
          </div>

          <div className="w-full flex-1 space-y-2">
            {segments.map((seg) => (
              <div
                key={seg.category}
                className="flex items-center justify-between text-xs"
              >
                <span className="flex items-center gap-2 font-medium text-[var(--ink-primary)]">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="truncate">{seg.category}</span>
                </span>
                <span className="shrink-0 tabular-nums text-[var(--ink-secondary)]">
                  {formatBRL(seg.amount)} ({seg.pct}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
