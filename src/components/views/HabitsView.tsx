"use client";

import React, { useMemo, useState } from "react";
import { Check, Flame, Pencil, Plus, Shield } from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { EditorModal } from "@/components/ui/EditorModal";
import {
  buildDateRangeKeys,
  computeHabitWithStats,
  convertHabitUnit,
  formatFrequencyLabel,
  formatHabitNumber,
  getCompatibleUnits,
  HABIT_COLORS,
  HABIT_UNIT_OPTIONS,
  normalizeUnitAlias,
  resolveHabitColorHex,
  shiftDateKeyUTC,
  WEEKDAY_SHORT_PT,
  weekdayFromDateKey,
} from "@/lib/habits/habit-math";
import type {
  Habit,
  HabitFrequencyType,
  HabitGoalType,
  HabitWithStats,
} from "@/types/domain";

const MONTHS_SHORT_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

function formatDateShortPT(dateKey: string): string {
  const [, mStr, dStr] = dateKey.split("-");
  const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  return `${dStr} ${MONTHS_SHORT_PT[mIdx]}`;
}

function formatTodayHeaderPT(): string {
  const formatted = new Date().toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

interface HeatmapCellInfo {
  dateKey: string;
  dateLabel: string;
  detail: string;
  tone: "empty" | "low" | "mid" | "done" | "excused";
  isFuture: boolean;
}

export function HabitsView() {
  const {
    data,
    patchData,
    refresh,
    toggleHabitOptimistic,
    updateHabitProgressOptimistic,
    toggleHabitExcuseOptimistic,
    deleteWithUndo,
  } = useTony();

  const habits = useMemo(() => data?.habits ?? [], [data?.habits]);

  const todayKey = useMemo(
    () =>
      new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      }),
    []
  );
  const todayHeaderLabel = useMemo(() => formatTodayHeaderPT(), []);

  // Controle manual por card (input + unidade selecionada)
  const [manualDrafts, setManualDrafts] = useState<Record<string, string>>({});
  const [manualUnits, setManualUnits] = useState<Record<string, string>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filtro e tooltip do Heatmap de 90 dias
  const [heatmapFilter, setHeatmapFilter] = useState<string>("all");
  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    dateLabel: string;
    detail: string;
  } | null>(null);

  // Modal Criar / Editar Hábito
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitWithStats | null>(null);
  const [formName, setFormName] = useState("");
  const [formFreqType, setFormFreqType] = useState<HabitFrequencyType>("daily");
  const [formFreqDays, setFormFreqDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [formWeeklyTarget, setFormWeeklyTarget] = useState("3");
  const [formGoalType, setFormGoalType] = useState<HabitGoalType>("check");
  const [formUnitChoice, setFormUnitChoice] = useState<string>("ml");
  const [formCustomUnit, setFormCustomUnit] = useState("");
  const [formTarget, setFormTarget] = useState("2500");
  const [formStep, setFormStep] = useState("250");
  const [formColor, setFormColor] = useState<string>(HABIT_COLORS[0].hex);
  const [formShowOnNow, setFormShowOnNow] = useState(true);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const flashToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  // KPIs da faixa superior
  const kpis = useMemo(() => {
    const total = habits.length;
    const doneToday = habits.filter((h) => h.completedToday).length;
    const donePct = total > 0 ? Math.round((doneToday / total) * 100) : 0;

    let bestActive: HabitWithStats | null = null;
    for (const h of habits) {
      if (!bestActive || h.streak > bestActive.streak) {
        bestActive = h;
      }
    }

    const adherenceAvg =
      total > 0
        ? Math.round(
            habits.reduce((sum, h) => sum + (h.adherence30dPct ?? 0), 0) / total
          )
        : 0;

    const excusedMonthTotal = habits.reduce(
      (sum, h) => sum + (h.excusedThisMonthCount ?? 0),
      0
    );

    return {
      total,
      doneToday,
      donePct,
      bestStreak: bestActive?.streak ?? 0,
      bestStreakHabitName: bestActive?.name ?? "Sem hábitos ativos",
      adherenceAvg,
      excusedMonthTotal,
    };
  }, [habits]);

  // Filtro ativo do heatmap (cai para "all" se o hábito filtrado foi excluído)
  const effectiveHeatmapFilter = useMemo(() => {
    if (heatmapFilter === "all") return "all";
    return habits.some((h) => h.id === heatmapFilter) ? heatmapFilter : "all";
  }, [heatmapFilter, habits]);

  // Grade do Heatmap: 13 semanas x 7 dias (Dom -> Sáb), terminando na semana de hoje
  const heatmapData = useMemo(() => {
    const todayWeekday = weekdayFromDateKey(todayKey); // 0=Dom .. 6=Sáb
    const endOfWeekKey = shiftDateKeyUTC(todayKey, 6 - todayWeekday);
    const totalCells = 91; // 13 colunas x 7 linhas
    const dateKeys = buildDateRangeKeys(endOfWeekKey, totalCells);
    const cutoff30 = shiftDateKeyUTC(todayKey, -29);
    const filteredHabit =
      effectiveHeatmapFilter === "all"
        ? null
        : habits.find((h) => h.id === effectiveHeatmapFilter) ?? null;

    let monthSlots = 0;
    let monthOk = 0;
    const cells: HeatmapCellInfo[] = [];

    for (const dk of dateKeys) {
      const dateLabel = formatDateShortPT(dk);
      if (dk > todayKey) {
        cells.push({
          dateKey: dk,
          dateLabel,
          detail: "Dia futuro",
          tone: "empty",
          isFuture: true,
        });
        continue;
      }

      const inLast30 = dk >= cutoff30 && dk <= todayKey;

      if (!filteredHabit) {
        const total = habits.length;
        if (total === 0) {
          cells.push({
            dateKey: dk,
            dateLabel,
            detail: "Sem hábitos",
            tone: "empty",
            isFuture: false,
          });
          continue;
        }
        let done = 0;
        let partial = 0;
        let excused = 0;
        for (const h of habits) {
          const entry = h.dailyLogs?.[dk];
          if (entry?.status === "done") done += 1;
          else if (entry?.status === "partial") partial += 1;
          else if (entry?.status === "excused") excused += 1;
        }
        const score = (done + excused + partial * 0.5) / total;
        if (inLast30) {
          monthSlots += 1;
          if (score >= 0.7) monthOk += 1;
        }

        if (excused > 0 && done === 0 && partial === 0) {
          cells.push({
            dateKey: dk,
            dateLabel,
            detail: `Folga justificada (${excused} ${excused === 1 ? "hábito" : "hábitos"})`,
            tone: "excused",
            isFuture: false,
          });
          continue;
        }
        if (score <= 0) {
          cells.push({
            dateKey: dk,
            dateLabel,
            detail: `0/${total} concluídos`,
            tone: "empty",
            isFuture: false,
          });
          continue;
        }
        if (score < 0.45) {
          cells.push({
            dateKey: dk,
            dateLabel,
            detail: `${done}/${total} concluídos${partial ? ` · ${partial} parcial` : ""}`,
            tone: "low",
            isFuture: false,
          });
          continue;
        }
        if (score < 0.85) {
          cells.push({
            dateKey: dk,
            dateLabel,
            detail: `${done}/${total} concluídos${excused ? ` · ${excused} folga` : ""}`,
            tone: "mid",
            isFuture: false,
          });
          continue;
        }
        cells.push({
          dateKey: dk,
          dateLabel,
          detail: `${done}/${total} concluídos${excused ? ` · ${excused} folga` : ""}`,
          tone: "done",
          isFuture: false,
        });
        continue;
      }

      const entry = filteredHabit.dailyLogs?.[dk];
      const st = entry?.status;
      if (inLast30) {
        monthSlots += 1;
        if (st === "done" || st === "excused") monthOk += 1;
      }

      if (st === "done") {
        const detail =
          filteredHabit.goalType === "quant"
            ? `Concluído (${formatHabitNumber(entry!.value)} / ${formatHabitNumber(filteredHabit.targetValue)} ${filteredHabit.unit})`
            : "Concluído";
        cells.push({
          dateKey: dk,
          dateLabel,
          detail,
          tone: "done",
          isFuture: false,
        });
        continue;
      }
      if (st === "partial") {
        cells.push({
          dateKey: dk,
          dateLabel,
          detail: `Parcial (${formatHabitNumber(entry!.value)} / ${formatHabitNumber(filteredHabit.targetValue)} ${filteredHabit.unit})`,
          tone: "low",
          isFuture: false,
        });
        continue;
      }
      if (st === "excused") {
        cells.push({
          dateKey: dk,
          dateLabel,
          detail: "Folga justificada (streak preservado)",
          tone: "excused",
          isFuture: false,
        });
        continue;
      }
      cells.push({
        dateKey: dk,
        dateLabel,
        detail: "Não concluído",
        tone: "empty",
        isFuture: false,
      });
    }

    const currentStreak = filteredHabit
      ? filteredHabit.streak
      : habits.reduce((m, h) => Math.max(m, h.streak), 0);
    const bestStreak = filteredHabit
      ? filteredHabit.bestStreak
      : habits.reduce((m, h) => Math.max(m, h.bestStreak), 0);
    const monthRate =
      monthSlots > 0 ? Math.round((monthOk / monthSlots) * 100) : 0;

    return { cells, currentStreak, bestStreak, monthRate, filteredHabit };
  }, [effectiveHeatmapFilter, habits, todayKey]);

  // Ações nos hábitos
  const handleQuickStep = async (habit: HabitWithStats, direction: 1 | -1) => {
    const delta = direction * habit.stepValue;
    const nextRaw = Math.max(0, Number((habit.todayProgress + delta).toFixed(2)));
    await updateHabitProgressOptimistic(habit.id, {
      mode: "set",
      amount: nextRaw,
      unit: habit.unit,
    });
  };

  const handleApplyManual = async (habit: HabitWithStats, mode: "add" | "set") => {
    const rawStr = (manualDrafts[habit.id] ?? "").replace(",", ".").trim();
    const rawVal = Number(rawStr);
    if (!rawStr || !Number.isFinite(rawVal) || rawVal < 0) {
      flashToast("Digite um valor numérico válido.");
      return;
    }
    const chosenUnit = manualUnits[habit.id] || habit.unit || "un";
    const converted = convertHabitUnit(rawVal, chosenUnit, habit.unit);
    setManualDrafts((prev) => ({ ...prev, [habit.id]: "" }));

    const res = await updateHabitProgressOptimistic(habit.id, {
      mode,
      amount: rawVal,
      unit: chosenUnit,
    });
    if (res.ok) {
      const convNote =
        normalizeUnitAlias(chosenUnit) !== normalizeUnitAlias(habit.unit)
          ? ` (${formatHabitNumber(rawVal)} ${chosenUnit} -> ${formatHabitNumber(converted)} ${habit.unit})`
          : "";
      flashToast(
        mode === "add"
          ? `Adicionado em "${habit.name}"${convNote}`
          : `"${habit.name}" definido para ${formatHabitNumber(res.nextValue ?? converted)} ${habit.unit}${convNote}`
      );
    }
  };

  const handleToggleExcuse = async (habit: HabitWithStats) => {
    const res = await toggleHabitExcuseOptimistic(habit.id);
    if (res.ok) {
      flashToast(
        res.excused
          ? `Folga registrada em "${habit.name}". Streak preservado.`
          : `Folga removida de "${habit.name}".`
      );
    }
  };

  // Modal Criar / Editar
  const openCreateModal = () => {
    setEditingHabit(null);
    setFormError(null);
    setFormName("");
    setFormFreqType("daily");
    setFormFreqDays([1, 2, 3, 4, 5]);
    setFormWeeklyTarget("3");
    setFormGoalType("check");
    setFormUnitChoice("ml");
    setFormCustomUnit("");
    setFormTarget("2500");
    setFormStep("250");
    setFormColor(HABIT_COLORS[0].hex);
    setFormShowOnNow(true);
    setModalOpen(true);
  };

  const openEditModal = (habit: HabitWithStats) => {
    setEditingHabit(habit);
    setFormError(null);
    setFormName(habit.name);
    setFormFreqType(habit.frequencyType);
    setFormFreqDays(
      habit.frequencyDays.length > 0 ? [...habit.frequencyDays] : [1, 2, 3, 4, 5]
    );
    setFormWeeklyTarget(String(habit.weeklyTarget || 3));
    setFormGoalType(habit.goalType);
    const normUnit = normalizeUnitAlias(habit.unit);
    const isPreset = HABIT_UNIT_OPTIONS.some(
      (u) => u.id !== "outro" && u.id === normUnit
    );
    if (habit.goalType === "quant") {
      if (isPreset) {
        setFormUnitChoice(normUnit);
        setFormCustomUnit("");
      } else {
        setFormUnitChoice("outro");
        setFormCustomUnit(normUnit || "");
      }
      setFormTarget(String(habit.targetValue));
      setFormStep(String(habit.stepValue));
    } else {
      setFormUnitChoice("ml");
      setFormCustomUnit("");
      setFormTarget("2500");
      setFormStep("250");
    }
    setFormColor(resolveHabitColorHex(habit.color));
    setFormShowOnNow(habit.showOnNow !== false);
    setModalOpen(true);
  };

  const selectUnitPreset = (unitId: string) => {
    setFormUnitChoice(unitId);
    const preset = HABIT_UNIT_OPTIONS.find((u) => u.id === unitId);
    if (preset && !editingHabit) {
      setFormTarget(String(preset.defaultTarget));
      setFormStep(String(preset.defaultStep));
    } else if (preset && editingHabit && editingHabit.unit !== unitId) {
      setFormTarget(String(preset.defaultTarget));
      setFormStep(String(preset.defaultStep));
    }
  };

  const toggleWeekday = (dayIdx: number) => {
    setFormFreqDays((prev) => {
      if (prev.includes(dayIdx)) {
        if (prev.length <= 1) return prev;
        return prev.filter((d) => d !== dayIdx);
      }
      return [...prev, dayIdx].sort((a, b) => a - b);
    });
  };

  const activeUnitSuffix =
    formUnitChoice === "outro"
      ? formCustomUnit.trim() || "un"
      : formUnitChoice;

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) {
      setFormError("Informe o nome do hábito.");
      return;
    }

    const parsedTarget = Number(formTarget.replace(",", "."));
    const parsedStep = Number(formStep.replace(",", "."));
    if (
      formGoalType === "quant" &&
      (!Number.isFinite(parsedTarget) ||
        parsedTarget <= 0 ||
        !Number.isFinite(parsedStep) ||
        parsedStep <= 0)
    ) {
      setFormError("Informe meta diária e atalho maiores que zero.");
      return;
    }

    const finalUnit =
      formGoalType === "quant"
        ? normalizeUnitAlias(
            formUnitChoice === "outro"
              ? formCustomUnit.trim() || "un"
              : formUnitChoice
          )
        : "";

    const payload = {
      name: cleanName,
      color: formColor,
      frequency: formFreqType === "daily" ? ("daily" as const) : ("weekly" as const),
      frequencyType: formFreqType,
      frequencyDays: formFreqDays,
      weeklyTarget: Math.min(6, Math.max(1, Number(formWeeklyTarget) || 3)),
      goalType: formGoalType,
      targetValue: formGoalType === "quant" ? parsedTarget : 1,
      stepValue: formGoalType === "quant" ? parsedStep : 1,
      unit: finalUnit,
      showOnNow: formShowOnNow,
    };

    setSavingForm(true);
    setFormError(null);

    try {
      if (editingHabit) {
        const res = await fetch(`/api/habits/${editingHabit.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Não foi possível atualizar o hábito.");
        }
        setModalOpen(false);
        setEditingHabit(null);
        flashToast(`"${cleanName}" atualizado!`);
        await refresh();
      } else {
        const res = await fetch("/api/habits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Não foi possível criar o hábito.");
        }
        const created = (await res.json()) as Habit;
        const statsCreated = computeHabitWithStats(created, [], todayKey);
        patchData((prev) => ({
          ...prev,
          habits: [...prev.habits, statsCreated],
        }));
        setModalOpen(false);
        flashToast(`Hábito "${cleanName}" criado!`);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Erro ao salvar hábito."
      );
    } finally {
      setSavingForm(false);
    }
  };

  const getCellStyleClass = (tone: HeatmapCellInfo["tone"], isFuture: boolean) => {
    if (isFuture) {
      return "bg-[var(--bg-subtle)]/35 border border-transparent opacity-35";
    }
    switch (tone) {
      case "done":
        return "bg-[var(--accent)] border border-[var(--accent)]";
      case "mid":
        return "bg-[var(--accent)]/65 border border-[var(--accent)]/40";
      case "low":
        return "bg-[var(--accent)]/30 border border-[var(--accent)]/25";
      case "excused":
        return "bg-[#60A5FA] border border-[#60A5FA]/80";
      default:
        return "bg-[var(--bg-subtle)] border border-[var(--border-subtle)]";
    }
  };

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto w-full max-w-5xl space-y-6 pb-16">
        {/* 1. Cabeçalho */}
        <header className="ciro-reveal ciro-reveal-1 flex flex-col justify-between gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-end">
          <div className="min-w-0">
            <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              Hábitos
            </h1>
            <p className="mt-1 text-xs text-[var(--ink-secondary)] sm:text-sm">
              Sequência visual diária, metas quantitativas e calendário de
              consistência.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 self-start rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] sm:self-auto"
          >
            <Plus aria-hidden={true} className="h-4 w-4" />
            <span>Novo Hábito</span>
          </button>
        </header>

        {/* 2. Faixa de Métricas (4 KPIs compactos) */}
        <section
          aria-label="Resumo de métricas de hábitos"
          className="ciro-reveal ciro-reveal-2 grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          {/* Concluídos hoje */}
          <div className="flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <span className="text-xs font-medium text-[var(--ink-secondary)]">
              Concluídos hoje
            </span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="font-editorial text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
                {kpis.doneToday} / {kpis.total}
              </span>
              <span className="text-xs text-[var(--ink-muted)]">hábitos</span>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                style={{ width: `${kpis.donePct}%` }}
              />
            </div>
          </div>

          {/* Maior sequência ativa */}
          <div className="flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <span className="text-xs font-medium text-[var(--ink-secondary)]">
              Maior sequência ativa
            </span>
            <div className="mt-2 flex items-center gap-1.5">
              <span className="font-editorial text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
                {kpis.bestStreak} {kpis.bestStreak === 1 ? "dia" : "dias"}
              </span>
              <Flame
                aria-hidden={true}
                className="h-4 w-4 shrink-0 text-[var(--accent)]"
              />
            </div>
            <span className="mt-2 truncate text-xs text-[var(--ink-muted)]">
              {kpis.bestStreakHabitName}
            </span>
          </div>

          {/* Adesão (30 dias) */}
          <div className="flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <span className="text-xs font-medium text-[var(--ink-secondary)]">
              Adesão (30 dias)
            </span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="font-editorial text-2xl font-semibold tabular-nums text-[var(--sage-ink)]">
                {kpis.adherenceAvg}%
              </span>
              <span className="text-xs text-[var(--ink-muted)]">média</span>
            </div>
            <span className="mt-2 text-xs text-[var(--ink-muted)]">
              Últimos 30 dias
            </span>
          </div>

          {/* Folgas no mês */}
          <div className="flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <span className="text-xs font-medium text-[var(--ink-secondary)]">
              Folgas no mês
            </span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="font-editorial text-2xl font-semibold tabular-nums text-[var(--mist-ink)]">
                {kpis.excusedMonthTotal}
              </span>
              <span className="text-xs text-[var(--ink-muted)]">
                {kpis.excusedMonthTotal === 1 ? "justificada" : "justificadas"}
              </span>
            </div>
            <span className="mt-2 text-xs text-[var(--ink-muted)]">
              Streak preservado
            </span>
          </div>
        </section>

        {/* 3. Seção "Hábitos de Hoje" */}
        <section className="ciro-reveal ciro-reveal-3 space-y-3.5">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                Hábitos de Hoje
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                Use os atalhos rápidos ou ajuste manualmente em ml, L, min, h ou
                págs.
              </p>
            </div>
            <span className="self-start rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-secondary)] sm:self-auto">
              {todayHeaderLabel}
            </span>
          </div>

          {habits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
              Nenhum hábito cadastrado ainda. Clique em{" "}
              <strong className="text-[var(--ink-primary)]">+ Novo Hábito</strong>{" "}
              para começar a acompanhar sua consistência.
            </div>
          ) : (
            <div className="space-y-3">
              {habits.map((h) => {
                const isDone = h.todayStatus === "done";
                const isExcused = h.todayStatus === "excused";
                const isQuant = h.goalType === "quant";
                const colorHex = resolveHabitColorHex(h.color);
                const freqLabel = formatFrequencyLabel(h);
                const pct = isQuant
                  ? Math.min(
                      100,
                      Math.round((h.todayProgress / Math.max(0.01, h.targetValue)) * 100)
                    )
                  : isDone
                    ? 100
                    : 0;
                const compatUnits = isQuant ? getCompatibleUnits(h.unit) : [];
                const selectedUnit = manualUnits[h.id] || h.unit || "un";
                const draftVal = manualDrafts[h.id] ?? "";

                const cardClasses = isDone
                  ? "border-[var(--sage-border)] bg-[var(--sage-bg)]/45"
                  : isExcused
                    ? "border-[var(--mist-border)] bg-[var(--mist-bg)]/45"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]";

                return (
                  <article
                    key={h.id}
                    className={`w-full min-w-0 overflow-hidden rounded-2xl border p-4 transition sm:p-5 ${cardClasses}`}
                  >
                    {/* Linha Superior */}
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                        {isQuant ? (
                          <div
                            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border sm:mt-0 ${
                              isDone
                                ? "border-[var(--sage-border)] bg-[var(--sage-bg)]"
                                : isExcused
                                  ? "border-[var(--mist-border)] bg-[var(--mist-bg)]"
                                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                            }`}
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{
                                backgroundColor: isDone
                                  ? "#4ADE80"
                                  : isExcused
                                    ? "#60A5FA"
                                    : colorHex,
                              }}
                            />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void toggleHabitOptimistic(h.id)}
                            aria-label={
                              isDone
                                ? `Desmarcar ${h.name} hoje`
                                : `Concluir ${h.name} hoje`
                            }
                            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition sm:mt-0 ${
                              isDone
                                ? "border-[var(--sage-ink)] bg-[var(--sage-ink)] text-[var(--bg-surface)]"
                                : isExcused
                                  ? "border-[var(--mist-border)] bg-[var(--mist-bg)] text-[var(--mist-ink)]"
                                  : "border-[var(--border-strong)] bg-[var(--bg-canvas)] text-transparent hover:border-[var(--accent)]"
                            }`}
                          >
                            {isExcused ? (
                              <Shield aria-hidden={true} className="h-4 w-4" />
                            ) : (
                              <Check aria-hidden={true} className="h-4 w-4" />
                            )}
                          </button>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: colorHex }}
                            />
                            <h3 className="break-words text-sm font-semibold text-[var(--ink-primary)] [overflow-wrap:anywhere] sm:text-base">
                              {h.name}
                            </h3>
                            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                              {freqLabel}
                            </span>
                            {isExcused && (
                              <span className="rounded-md border border-[var(--mist-border)] bg-[var(--mist-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--mist-ink)]">
                                Folga justificada
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Direita: Streak + Folga + Editar */}
                      <div className="flex shrink-0 items-center gap-2 pl-11 sm:pl-0">
                        <div
                          title="Sequência atual"
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-semibold tabular-nums text-[var(--ink-primary)]"
                        >
                          <Flame
                            aria-hidden={true}
                            className="h-3.5 w-3.5 text-[var(--accent)]"
                          />
                          <span>{h.streak}d</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleToggleExcuse(h)}
                          title={
                            isExcused
                              ? "Remover dia de folga"
                              : "Marcar dia de folga (preserva streak)"
                          }
                          aria-label={`Dia de folga para ${h.name}`}
                          aria-pressed={isExcused}
                          className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                            isExcused
                              ? "border-[var(--mist-border)] bg-[var(--mist-bg)] text-[var(--mist-ink)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--mist-border)] hover:text-[var(--mist-ink)]"
                          }`}
                        >
                          <Shield aria-hidden={true} className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(h)}
                          title="Editar hábito"
                          aria-label={`Editar hábito ${h.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                        >
                          <Pencil aria-hidden={true} className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Bloco Quantitativo */}
                    {isQuant && (
                      <>
                        <div className="mt-4 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                            <span
                              className={`font-semibold ${
                                isDone
                                  ? "text-[var(--sage-ink)]"
                                  : "text-[var(--ink-primary)]"
                              }`}
                            >
                              {formatHabitNumber(h.todayProgress)} /{" "}
                              {formatHabitNumber(h.targetValue)} {h.unit}
                            </span>
                            <span
                              className={`font-semibold ${
                                isDone
                                  ? "text-[var(--sage-ink)]"
                                  : "text-[var(--ink-secondary)]"
                              }`}
                            >
                              {pct}%
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isDone
                                  ? "bg-[var(--sage-ink)]"
                                  : isExcused
                                    ? "bg-[#60A5FA]"
                                    : "bg-[var(--accent)]"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        <div className="mt-4 flex flex-col justify-between gap-3 border-t border-[var(--border-subtle)] pt-3.5 md:flex-row md:items-center">
                          {/* Atalhos rápidos */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleQuickStep(h, -1)}
                              title={`Remover ${formatHabitNumber(h.stepValue)} ${h.unit}`}
                              className="min-h-[34px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold tabular-nums text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                            >
                              -{formatHabitNumber(h.stepValue)}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleQuickStep(h, 1)}
                              className="min-h-[34px] rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 text-xs font-semibold tabular-nums text-[var(--accent)] transition hover:brightness-105"
                            >
                              +{formatHabitNumber(h.stepValue)} {h.unit}
                            </button>
                          </div>

                          {/* Ajuste manual direto no card */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <div className="flex min-h-[34px] items-center overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] focus-within:border-[var(--accent)]">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                aria-label={`Valor manual para ${h.name}`}
                                placeholder={
                                  selectedUnit === "L"
                                    ? "Ex.: 0.5"
                                    : selectedUnit === "h"
                                      ? "Ex.: 1.5"
                                      : `Ex.: ${formatHabitNumber(h.stepValue)}`
                                }
                                value={draftVal}
                                onChange={(e) =>
                                  setManualDrafts((prev) => ({
                                    ...prev,
                                    [h.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    void handleApplyManual(h, "add");
                                  }
                                }}
                                className="h-8 w-20 bg-transparent px-2.5 text-xs tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none sm:w-24"
                              />
                              {compatUnits.length > 1 ? (
                                <select
                                  aria-label={`Unidade manual para ${h.name}`}
                                  value={selectedUnit}
                                  onChange={(e) =>
                                    setManualUnits((prev) => ({
                                      ...prev,
                                      [h.id]: e.target.value,
                                    }))
                                  }
                                  className="h-8 cursor-pointer border-l border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 text-xs font-semibold text-[var(--accent)] focus:outline-none"
                                >
                                  {compatUnits.map((u) => (
                                    <option key={u} value={u}>
                                      {u}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="flex h-8 items-center border-l border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--ink-secondary)]">
                                  {h.unit || "un"}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => void handleApplyManual(h, "add")}
                              className="min-h-[34px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                            >
                              + Adicionar
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleApplyManual(h, "set")}
                              title="Substituir o valor atual pelo valor digitado"
                              className="min-h-[34px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                            >
                              Definir
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. Seção "Calendário de Consistência (90 dias)" */}
        <section className="ciro-reveal ciro-reveal-4 w-full min-w-0 space-y-5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                Calendário de Consistência (90 dias)
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                Passe o mouse ou toque em um quadrado para ver a data e o status.
              </p>
            </div>

            {/* Pílulas de filtro */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHeatmapFilter("all")}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  effectiveHeatmapFilter === "all"
                    ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                Todos
              </button>
              {habits.map((h) => {
                const active = effectiveHeatmapFilter === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setHeatmapFilter(h.id)}
                    className={`max-w-[160px] truncate rounded-full border px-3 py-1 text-xs font-medium transition ${
                      active
                        ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {h.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grid Estilo GitHub (13 semanas x 7 dias) */}
          <div className="overflow-x-auto pb-1">
            <div className="inline-flex min-w-max items-start gap-2.5">
              <div className="grid select-none grid-rows-7 gap-1.5 pr-1 pt-0.5 text-[10px] text-[var(--ink-muted)]">
                {WEEKDAY_SHORT_PT.map((label) => (
                  <span key={label} className="h-3.5 leading-[14px]">
                    {label}
                  </span>
                ))}
              </div>

              <div className="grid grid-flow-col grid-rows-7 gap-1.5">
                {heatmapData.cells.map((cell) => {
                  const canToggleCell =
                    !cell.isFuture &&
                    Boolean(heatmapData.filteredHabit) &&
                    heatmapData.filteredHabit?.goalType === "check";
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      disabled={cell.isFuture}
                      aria-label={`${cell.dateLabel}: ${cell.detail}`}
                      onClick={() => {
                        if (canToggleCell && heatmapData.filteredHabit) {
                          void toggleHabitOptimistic(
                            heatmapData.filteredHabit.id,
                            cell.dateKey
                          );
                        }
                      }}
                      onMouseEnter={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setTooltip({
                          x: Math.min(window.innerWidth - 220, rect.left + 12),
                          y: Math.max(12, rect.top - 52),
                          dateLabel: cell.dateLabel,
                          detail: cell.detail,
                        });
                      }}
                      onMouseLeave={() => setTooltip(null)}
                      onFocus={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setTooltip({
                          x: Math.min(window.innerWidth - 220, rect.left + 12),
                          y: Math.max(12, rect.top - 52),
                          dateLabel: cell.dateLabel,
                          detail: cell.detail,
                        });
                      }}
                      onBlur={() => setTooltip(null)}
                      className={`h-3.5 w-3.5 rounded-[3px] transition-transform duration-150 ${
                        cell.isFuture
                          ? "cursor-default"
                          : "cursor-pointer hover:z-10 hover:scale-125 hover:outline hover:outline-1 hover:outline-[var(--ink-primary)]"
                      } ${getCellStyleClass(cell.tone, cell.isFuture)}`}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* Rodapé: Legenda + 3 Métricas Resumidas */}
          <div className="flex flex-col justify-between gap-4 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-secondary)]">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px]">Menos</span>
                <span
                  title="Não concluído"
                  className="h-3 w-3 rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
                />
                <span
                  title="Parcial"
                  className="h-3 w-3 rounded-[3px] bg-[var(--accent)]/30"
                />
                <span
                  title="Quase lá"
                  className="h-3 w-3 rounded-[3px] bg-[var(--accent)]/65"
                />
                <span
                  title="Concluído"
                  className="h-3 w-3 rounded-[3px] bg-[var(--accent)]"
                />
                <span className="text-[11px]">Mais</span>
              </div>
              <div className="flex items-center gap-1.5 border-l border-[var(--border-subtle)] pl-3">
                <span className="h-3 w-3 rounded-[3px] bg-[#60A5FA]" />
                <span className="text-[11px]">Folga justificada</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs">
              <div>
                <span className="block text-[11px] text-[var(--ink-muted)]">
                  Streak atual
                </span>
                <span className="font-semibold tabular-nums text-[var(--ink-primary)]">
                  {heatmapData.currentStreak}{" "}
                  {heatmapData.currentStreak === 1 ? "dia" : "dias"}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-[var(--ink-muted)]">
                  Recorde
                </span>
                <span className="font-semibold tabular-nums text-[var(--ink-primary)]">
                  {heatmapData.bestStreak}{" "}
                  {heatmapData.bestStreak === 1 ? "dia" : "dias"}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-[var(--ink-muted)]">
                  Taxa do mês
                </span>
                <span className="font-semibold tabular-nums text-[var(--accent)]">
                  {heatmapData.monthRate}%
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Tooltip flutuante do Heatmap */}
      {tooltip && (
        <div
          className="pointer-events-none fixed z-50 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs shadow-[var(--shadow-popover)]"
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          <div className="font-semibold text-[var(--ink-primary)]">
            {tooltip.dateLabel}
          </div>
          <div className="mt-0.5 text-[var(--ink-secondary)]">
            {tooltip.detail}
          </div>
        </div>
      )}

      {/* Toast discreto */}
      {toastMessage && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-medium text-[var(--ink-primary)] shadow-[var(--shadow-popover)]"
        >
          <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 5. Modal "+ Novo Hábito" / Editar Hábito */}
      <EditorModal
        open={modalOpen}
        title={editingHabit ? "Editar Hábito" : "Novo Hábito"}
        subtitle="Configure frequência, tipo de meta, unidade e atalho de incremento."
        onClose={() => {
          setModalOpen(false);
          setEditingHabit(null);
        }}
        onSubmit={handleSubmitForm}
        onDelete={
          editingHabit
            ? async () => {
                const target = editingHabit;
                setModalOpen(false);
                setEditingHabit(null);
                await deleteWithUndo({ type: "habit", item: target });
              }
            : undefined
        }
        saving={savingForm}
        submitLabel={editingHabit ? "Salvar alterações" : "Criar Hábito"}
        error={formError}
      >
        <div className="space-y-4">
          {/* Nome */}
          <div className="flex min-w-0 flex-col gap-1.5">
            <label
              htmlFor="habit-form-name"
              className="text-xs font-medium text-[var(--ink-secondary)]"
            >
              Nome do hábito
            </label>
            <input
              id="habit-form-name"
              type="text"
              required
              placeholder="Ex.: Beber água"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
            <p className="text-[11px] text-[var(--ink-muted)]">
              Ex.: Beber água, Estudo focado, Leitura diária, Treino.
            </p>
          </div>

          {/* Frequência */}
          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-[var(--ink-secondary)]">
              Frequência
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ["daily", "Diário"],
                  ["days", "Dias da semana"],
                  ["weekly", "X vezes/sem"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFormFreqType(id)}
                  className={`min-h-[38px] rounded-xl border px-2 py-2 text-xs font-medium transition ${
                    formFreqType === id
                      ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {formFreqType === "days" && (
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_SHORT_PT.map((label, idx) => {
                  const active = formFreqDays.includes(idx);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleWeekday(idx)}
                      className={`min-h-[36px] rounded-xl border text-[11px] font-medium transition ${
                        active
                          ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}

            {formFreqType === "weekly" && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
                <label
                  htmlFor="habit-form-weekly"
                  className="text-xs text-[var(--ink-secondary)]"
                >
                  Meta semanal:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="habit-form-weekly"
                    type="number"
                    min={1}
                    max={6}
                    value={formWeeklyTarget}
                    onChange={(e) => setFormWeeklyTarget(e.target.value)}
                    className="h-9 w-16 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-center text-xs font-semibold tabular-nums text-[var(--ink-primary)]"
                  />
                  <span className="text-xs text-[var(--ink-secondary)]">
                    vezes por semana
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Tipo de meta */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--ink-secondary)]">
              Tipo de meta
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormGoalType("check")}
                className={`min-h-[38px] rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  formGoalType === "check"
                    ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                Check simples (Sim/Não)
              </button>
              <button
                type="button"
                onClick={() => setFormGoalType("quant")}
                className={`min-h-[38px] rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  formGoalType === "quant"
                    ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                Meta quantitativa
              </button>
            </div>
          </div>

          {/* Configurações Quantitativas */}
          {formGoalType === "quant" && (
            <div className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Unidade de medida
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {HABIT_UNIT_OPTIONS.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => selectUnitPreset(u.id)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        formUnitChoice === u.id
                          ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {u.label}
                    </button>
                  ))}
                </div>

                {formUnitChoice === "outro" && (
                  <div className="pt-1">
                    <label
                      htmlFor="habit-form-custom-unit"
                      className="sr-only"
                    >
                      Unidade personalizada
                    </label>
                    <input
                      id="habit-form-custom-unit"
                      type="text"
                      placeholder="Ex.: km, flexões, copos"
                      value={formCustomUnit}
                      onChange={(e) => setFormCustomUnit(e.target.value)}
                      className="min-h-[38px] w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label
                    htmlFor="habit-form-target"
                    className="text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    Meta diária
                  </label>
                  <div className="relative">
                    <input
                      id="habit-form-target"
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      value={formTarget}
                      onChange={(e) => setFormTarget(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pl-3 pr-12 text-sm tabular-nums text-[var(--ink-primary)]"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--ink-muted)]">
                      {activeUnitSuffix}
                    </span>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col gap-1.5">
                  <label
                    htmlFor="habit-form-step"
                    className="text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    Atalho de incremento
                  </label>
                  <div className="relative">
                    <input
                      id="habit-form-step"
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      value={formStep}
                      onChange={(e) => setFormStep(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pl-3 pr-12 text-sm tabular-nums text-[var(--ink-primary)]"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--ink-muted)]">
                      {activeUnitSuffix}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Cor da categoria */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--ink-secondary)]">
              Cor da categoria
            </span>
            <div className="flex items-center gap-3">
              {HABIT_COLORS.map((c) => {
                const selected = formColor.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.id}
                    type="button"
                    title={c.name}
                    aria-label={`Cor ${c.name}`}
                    onClick={() => setFormColor(c.hex)}
                    className={`h-7 w-7 rounded-full transition ${
                      selected
                        ? "scale-105 ring-2 ring-[var(--ink-primary)] ring-offset-2 ring-offset-[var(--bg-surface)]"
                        : "opacity-75 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                );
              })}
            </div>
          </div>

          {/* Checkbox Aba Agora */}
          <label className="flex cursor-pointer select-none items-center gap-2.5 pt-1">
            <input
              type="checkbox"
              checked={formShowOnNow}
              onChange={(e) => setFormShowOnNow(e.target.checked)}
              className="h-4 w-4 cursor-pointer rounded border-[var(--border-strong)] accent-[var(--accent)]"
            />
            <span className="text-xs text-[var(--ink-primary)]">
              Exibir no check-in rápido da aba Agora
            </span>
          </label>
        </div>
      </EditorModal>
    </div>
  );
}
