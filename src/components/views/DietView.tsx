"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { CollapsibleCreatePanel } from "@/components/ui/CollapsibleCreatePanel";
import { EditorModal } from "@/components/ui/EditorModal";
import type { MealEntry, MealType } from "@/types/domain";

const MEAL_LABELS: Record<MealType, string> = {
  breakfast: "Café da manhã",
  lunch: "Almoço",
  dinner: "Jantar",
  snack: "Lanche",
};

const MEAL_ORDER: MealType[] = ["breakfast", "lunch", "dinner", "snack"];

function toDateKeyBR(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

export function DietView() {
  const {
    data,
    sendChat,
    sendingChat,
    patchData,
    updateProfileOptimistic,
    deleteWithUndo,
  } = useTony();

  const [todayKey] = useState(() =>
    new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })
  );
  const [selectedDay, setSelectedDay] = useState(todayKey);

  const [editingGoals, setEditingGoals] = useState(false);
  const [goalCal, setGoalCal] = useState("");
  const [goalProt, setGoalProt] = useState("");
  const [goalCarb, setGoalCarb] = useState("");
  const [goalFat, setGoalFat] = useState("");
  const [savingGoals, setSavingGoals] = useState(false);

  // Criar refeição (painel expansível isolado)
  const [createMealOpen, setCreateMealOpen] = useState(false);
  const [mealTypeHint, setMealTypeHint] = useState<MealType>("lunch");
  const [name, setName] = useState("");
  const [calories, setCalories] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [fatG, setFatG] = useState("");

  // Editar refeição (modal flutuante isolado)
  const [editingMeal, setEditingMeal] = useState<MealEntry | null>(null);
  const [editMealType, setEditMealType] = useState<MealType>("lunch");
  const [editName, setEditName] = useState("");
  const [editCalories, setEditCalories] = useState("");
  const [editProteinG, setEditProteinG] = useState("");
  const [editCarbsG, setEditCarbsG] = useState("");
  const [editFatG, setEditFatG] = useState("");
  const [savingEditMeal, setSavingEditMeal] = useState(false);

  const photoInputRef = useRef<HTMLInputElement>(null);

  const profile = data?.profile;
  const meals = useMemo(() => data?.meals ?? [], [data?.meals]);

  const dayMeals = useMemo(() => {
    return meals.filter((m) => toDateKeyBR(m.eatenAt) === selectedDay);
  }, [meals, selectedDay]);

  const totals = useMemo(() => {
    return dayMeals.reduce(
      (acc, m) => ({
        calories: acc.calories + m.calories,
        protein: acc.protein + m.proteinG,
        carbs: acc.carbs + m.carbsG,
        fat: acc.fat + m.fatG,
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [dayMeals]);

  const last7Days = useMemo(() => {
    const [y, m, d] = selectedDay.split("-").map(Number);
    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(Date.UTC(y, m - 1, d - (6 - i)));
      const dk = dt.toISOString().slice(0, 10);
      const kcal = meals
        .filter((meal) => toDateKeyBR(meal.eatenAt) === dk)
        .reduce((s, meal) => s + meal.calories, 0);
      return {
        dateKey: dk,
        label: `${dk.slice(8, 10)}/${dk.slice(5, 7)}`,
        kcal,
      };
    });
  }, [meals, selectedDay]);

  const calGoal = profile?.dailyCalorieGoal ?? 2100;
  const maxChartKcal = Math.max(calGoal, ...last7Days.map((d) => d.kcal), 1);

  const stepDay = (delta: number) => {
    const [y, m, d] = selectedDay.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + delta));
    setSelectedDay(dt.toISOString().slice(0, 10));
  };

  const openGoalEditor = () => {
    setGoalCal(String(profile?.dailyCalorieGoal ?? 2100));
    setGoalProt(String(profile?.dailyProteinGoal ?? 140));
    setGoalCarb(String(profile?.dailyCarbsGoal ?? 220));
    setGoalFat(String(profile?.dailyFatGoal ?? 70));
    setEditingGoals(true);
  };

  const applyPreset = (
    cal: number,
    prot: number,
    carb: number,
    fat: number
  ) => {
    setGoalCal(String(cal));
    setGoalProt(String(prot));
    setGoalCarb(String(carb));
    setGoalFat(String(fat));
  };

  const handleSaveGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGoals(true);
    try {
      setEditingGoals(false);
      await updateProfileOptimistic({
        dailyCalorieGoal: Number(goalCal) || 2100,
        dailyProteinGoal: Number(goalProt) || 140,
        dailyCarbsGoal: Number(goalCarb) || 220,
        dailyFatGoal: Number(goalFat) || 70,
      });
    } finally {
      setSavingGoals(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    await sendChat({ imageFile: file, mealTypeHint });
  };

  const handleCreateMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const calNum = Number(calories);
    if (!cleanName || !calNum) return;

    const pNum = Number(proteinG || 0);
    const cNum = Number(carbsG || 0);
    const fNum = Number(fatG || 0);
    const tempId = `__tmp_meal_${Date.now()}`;
    const nowIso = new Date().toISOString();
    const optimistic: MealEntry = {
      id: tempId,
      userId: data?.profile.userId ?? "local",
      name: cleanName,
      mealType: mealTypeHint,
      calories: calNum,
      proteinG: pNum,
      carbsG: cNum,
      fatG: fNum,
      items: [],
      imageUrl: null,
      eatenAt: nowIso,
      createdAt: nowIso,
    };

    setName("");
    setCalories("");
    setProteinG("");
    setCarbsG("");
    setFatG("");
    setCreateMealOpen(false);
    patchData((prev) => ({ ...prev, meals: [optimistic, ...prev.meals] }));

    try {
      const res = await fetch("/api/meals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          mealType: mealTypeHint,
          calories: calNum,
          proteinG: pNum,
          carbsG: cNum,
          fatG: fNum,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const created = (await res.json()) as MealEntry;
      patchData((prev) => ({
        ...prev,
        meals: prev.meals.map((m) => (m.id === tempId ? created : m)),
      }));
    } catch {
      patchData((prev) => ({
        ...prev,
        meals: prev.meals.filter((m) => m.id !== tempId),
      }));
    }
  };

  const handleUpdateMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = editName.trim();
    const calNum = Number(editCalories);
    if (!editingMeal || !cleanName || !calNum) return;

    const target = editingMeal;
    const updatedLocal: MealEntry = {
      ...target,
      name: cleanName,
      mealType: editMealType,
      calories: calNum,
      proteinG: Number(editProteinG || 0),
      carbsG: Number(editCarbsG || 0),
      fatG: Number(editFatG || 0),
    };

    setSavingEditMeal(true);
    setEditingMeal(null);
    patchData((prev) => ({
      ...prev,
      meals: prev.meals.map((m) => (m.id === target.id ? updatedLocal : m)),
    }));
    try {
      const res = await fetch(`/api/meals/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: updatedLocal.name,
          mealType: updatedLocal.mealType,
          calories: updatedLocal.calories,
          proteinG: updatedLocal.proteinG,
          carbsG: updatedLocal.carbsG,
          fatG: updatedLocal.fatG,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const saved = (await res.json().catch(() => null)) as MealEntry | null;
      if (saved?.id) {
        patchData((prev) => ({
          ...prev,
          meals: prev.meals.map((m) => (m.id === target.id ? saved : m)),
        }));
      }
    } catch {
      patchData((prev) => ({
        ...prev,
        meals: prev.meals.map((m) => (m.id === target.id ? target : m)),
      }));
    } finally {
      setSavingEditMeal(false);
    }
  };

  const startEditMeal = (meal: MealEntry) => {
    setEditingMeal(meal);
    setEditMealType(meal.mealType);
    setEditName(meal.name);
    setEditCalories(String(meal.calories));
    setEditProteinG(String(meal.proteinG));
    setEditCarbsG(String(meal.carbsG));
    setEditFatG(String(meal.fatG));
  };

  const macroCards = [
    {
      label: "Calorias",
      value: Math.round(totals.calories),
      goal: calGoal,
      unit: "kcal",
      barColor: "bg-[var(--sage-ink)]",
    },
    {
      label: "Proteínas",
      value: Math.round(totals.protein),
      goal: profile?.dailyProteinGoal ?? 140,
      unit: "g",
      barColor: "bg-[var(--mist-ink)]",
    },
    {
      label: "Carboidratos",
      value: Math.round(totals.carbs),
      goal: profile?.dailyCarbsGoal ?? 220,
      unit: "g",
      barColor: "bg-[var(--honey-ink)]",
    },
    {
      label: "Gorduras",
      value: Math.round(totals.fat),
      goal: profile?.dailyFatGoal ?? 70,
      unit: "g",
      barColor: "bg-[var(--accent)]",
    },
  ];

  const remainingKcal = calGoal - Math.round(totals.calories);

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Header */}
        <div className="ciro-reveal ciro-reveal-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              Dieta e Nutrição
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Fotografe o prato ou registre manualmente para acompanhar metas de
              calorias e macros.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openGoalEditor}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)]"
            >
              <SlidersHorizontal
                aria-hidden={true}
                className="h-3.5 w-3.5 text-[var(--accent)]"
              />
              <span>Metas</span>
            </button>

            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handlePhotoUpload}
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              disabled={sendingChat}
              className="flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {sendingChat ? (
                <Loader2 aria-hidden={true} className="h-4 w-4 animate-spin" />
              ) : (
                <Camera aria-hidden={true} className="h-4 w-4" />
              )}
              <span>Fotografar Refeição</span>
            </button>
          </div>
        </div>

        {/* Navegador de Dia */}
        <div className="ciro-reveal ciro-reveal-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stepDay(-1)}
              aria-label="Dia anterior"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <ChevronLeft aria-hidden={true} className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 px-2 text-sm font-semibold text-[var(--ink-primary)]">
              <Calendar
                aria-hidden={true}
                className="h-4 w-4 text-[var(--accent)]"
              />
              <span>
                {selectedDay === todayKey
                  ? "Hoje"
                  : `${selectedDay.slice(8, 10)}/${selectedDay.slice(5, 7)}/${selectedDay.slice(0, 4)}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => stepDay(1)}
              aria-label="Próximo dia"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <ChevronRight aria-hidden={true} className="h-4 w-4" />
            </button>
            <input
              type="date"
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              className="ml-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
            />
          </div>

          <span className="text-xs font-medium text-[var(--ink-secondary)]">
            {remainingKcal >= 0 ? (
              <>
                Restam{" "}
                <strong className="tabular-nums text-[var(--sage-ink)]">
                  {remainingKcal} kcal
                </strong>{" "}
                na meta
              </>
            ) : (
              <>
                Passou{" "}
                <strong className="tabular-nums text-[var(--clay-ink)]">
                  {Math.abs(remainingKcal)} kcal
                </strong>{" "}
                da meta
              </>
            )}
          </span>
        </div>

        {/* Daily Macro Progress */}
        <div className="ciro-reveal ciro-reveal-3 grid grid-cols-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          {macroCards.map((m, i) => {
            const pct = Math.min(
              100,
              Math.round((m.value / Math.max(1, m.goal)) * 100)
            );
            return (
              <div
                key={m.label}
                className={`p-4 ${i % 2 === 1 ? "border-l border-[var(--border-subtle)] lg:border-l-0" : ""}`}
              >
                <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-secondary)]">
                  <span>{m.label}</span>
                  <span className="tabular-nums">{pct}%</span>
                </div>
                <div className="mt-1.5 font-editorial text-xl font-semibold tabular-nums text-[var(--ink-primary)]">
                  {m.value}{" "}
                  <span className="font-sans text-xs font-medium text-[var(--ink-secondary)]">
                    / {m.goal} {m.unit}
                  </span>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className={`h-full rounded-full ${m.barColor}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Gráfico 7 dias de calorias */}
        <div className="ciro-reveal ciro-reveal-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="mb-3 flex items-center justify-between text-xs">
            <span className="font-editorial text-base font-medium text-[var(--ink-primary)]">
              Calorias nos últimos 7 dias
            </span>
            <span className="font-medium tabular-nums text-[var(--ink-secondary)]">
              Meta: {calGoal} kcal/dia
            </span>
          </div>
          <div className="flex h-28 items-end gap-2">
            {last7Days.map((d) => {
              const pct = Math.round((d.kcal / maxChartKcal) * 100);
              const isSelected = d.dateKey === selectedDay;
              const overGoal = d.kcal > calGoal;
              return (
                <button
                  key={d.dateKey}
                  type="button"
                  onClick={() => setSelectedDay(d.dateKey)}
                  className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
                  title={`${d.label}: ${d.kcal} kcal`}
                >
                  <span className="text-[10px] font-medium tabular-nums text-[var(--ink-secondary)]">
                    {d.kcal > 0 ? d.kcal : ""}
                  </span>
                  <div
                    className={`w-full max-w-[36px] rounded-t transition-all ${
                      overGoal
                        ? "bg-[var(--clay-ink)]"
                        : isSelected
                          ? "bg-[var(--accent)]"
                          : "bg-[var(--sage-ink)]/55 group-hover:bg-[var(--sage-ink)]"
                    }`}
                    style={{ height: `${Math.max(d.kcal > 0 ? 8 : 3, pct)}%` }}
                  />
                  <span
                    className={`text-[11px] tabular-nums ${
                      isSelected
                        ? "font-bold text-[var(--ink-primary)]"
                        : "text-[var(--ink-secondary)]"
                    }`}
                  >
                    {d.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Botão + Form Expansível Registrar Refeição */}
        <div className="ciro-reveal ciro-reveal-5">
          <CollapsibleCreatePanel
            open={createMealOpen}
            onOpen={() => setCreateMealOpen(true)}
            onClose={() => setCreateMealOpen(false)}
            buttonLabel="Registrar refeição"
            title="Registrar Refeição Manualmente"
          >
            <form onSubmit={handleCreateMeal} className="space-y-3">
              <div className="grid items-end gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
                <div className="flex min-w-0 flex-col gap-1">
                  <label
                    htmlFor="meal-type"
                    className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Refeição
                  </label>
                  <select
                    id="meal-type"
                    value={mealTypeHint}
                    onChange={(e) => setMealTypeHint(e.target.value as MealType)}
                    className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                  >
                    <option value="breakfast">Café da manhã</option>
                    <option value="lunch">Almoço</option>
                    <option value="dinner">Jantar</option>
                    <option value="snack">Lanche</option>
                  </select>
                </div>

                <div className="flex min-w-0 flex-col gap-1 sm:col-span-2 lg:col-span-2">
                  <label
                    htmlFor="meal-name"
                    className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    O que você comeu
                  </label>
                  <input
                    id="meal-name"
                    type="text"
                    required
                    placeholder="Ex.: Omelete"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                  <label
                    htmlFor="meal-kcal"
                    className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Calorias (kcal)
                  </label>
                  <input
                    id="meal-kcal"
                    type="number"
                    required
                    placeholder="0"
                    value={calories}
                    onChange={(e) => setCalories(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                  <label
                    htmlFor="meal-prot"
                    className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Proteína (g)
                  </label>
                  <input
                    id="meal-prot"
                    type="number"
                    placeholder="0"
                    value={proteinG}
                    onChange={(e) => setProteinG(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                  <label
                    htmlFor="meal-carb"
                    className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Carboidrato (g)
                  </label>
                  <input
                    id="meal-carb"
                    type="number"
                    placeholder="0"
                    value={carbsG}
                    onChange={(e) => setCarbsG(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                  <label
                    htmlFor="meal-fat"
                    className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Gordura (g)
                  </label>
                  <input
                    id="meal-fat"
                    type="number"
                    placeholder="0"
                    value={fatG}
                    onChange={(e) => setFatG(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>

                <button
                  type="submit"
                  className="flex min-h-[40px] w-full items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Adicionar</span>
                </button>
              </div>
              <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                Ex.: Omelete com aveia, frango grelhado com arroz ou vitamina de banana.
              </p>
            </form>
          </CollapsibleCreatePanel>
        </div>

        {/* Refeições agrupadas por tipo */}
        {dayMeals.length === 0 ? (
          <div className="ciro-reveal ciro-reveal-6 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
            Nenhuma refeição registrada neste dia. Tire uma foto do seu prato ou
            registre manualmente acima.
          </div>
        ) : (
          <div className="ciro-reveal ciro-reveal-6 space-y-4">
            {MEAL_ORDER.map((type) => {
              const group = dayMeals.filter((m) => m.mealType === type);
              if (group.length === 0) return null;
              const groupKcal = group.reduce((s, m) => s + m.calories, 0);

              return (
                <div key={type} className="space-y-2">
                  <div className="flex items-center justify-between px-1 text-xs">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {MEAL_LABELS[type]}
                    </span>
                    <span className="font-medium tabular-nums text-[var(--ink-secondary)]">
                      {groupKcal} kcal
                    </span>
                  </div>

                  {group.map((meal) => (
                    <div
                      key={meal.id}
                      className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                    >
                      <div className="flex items-start gap-3">
                        {meal.imageUrl ? (
                          <img
                            src={meal.imageUrl}
                            alt={meal.name}
                            width={64}
                            height={64}
                            className="h-16 w-16 rounded-xl border border-[var(--border-subtle)] object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--sage-bg)] text-[var(--sage-ink)]">
                            <Utensils aria-hidden={true} className="h-5 w-5" />
                          </div>
                        )}
                        <div>
                          <div className="text-sm font-semibold text-[var(--ink-primary)]">
                            {meal.name}
                          </div>
                          <div className="mt-1 text-xs tabular-nums text-[var(--ink-secondary)]">
                            <strong className="text-[var(--sage-ink)]">
                              {meal.calories} kcal
                            </strong>{" "}
                            · P: {meal.proteinG}g · C: {meal.carbsG}g · G:{" "}
                            {meal.fatG}g
                          </div>
                          {meal.items && meal.items.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {meal.items.map((item, idx) => (
                                <span
                                  key={idx}
                                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] text-[var(--ink-primary)]"
                                >
                                  {item.name} ({item.portion}): {item.calories}{" "}
                                  kcal
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditMeal(meal)}
                          aria-label={`Editar refeição ${meal.name}`}
                          className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                        >
                          <Pencil aria-hidden={true} className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteWithUndo({ type: "meal", item: meal })
                          }
                          aria-label={`Excluir refeição ${meal.name}`}
                          className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                        >
                          <Trash2 aria-hidden={true} className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de Edição: Metas Diárias da Dieta */}
      <EditorModal
        open={editingGoals}
        title="Metas Diárias da Dieta"
        subtitle="Ajuste seu alvo diário de calorias e macronutrientes."
        onClose={() => setEditingGoals(false)}
        onSubmit={handleSaveGoals}
        saving={savingGoals}
        submitLabel="Salvar metas"
        headerExtra={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset(1700, 130, 160, 55)}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition hover:border-[var(--accent)]"
            >
              Secar (1700 kcal)
            </button>
            <button
              type="button"
              onClick={() => applyPreset(2100, 140, 220, 70)}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition hover:border-[var(--accent)]"
            >
              Manter (2100 kcal)
            </button>
            <button
              type="button"
              onClick={() => applyPreset(2700, 175, 320, 80)}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition hover:border-[var(--accent)]"
            >
              Ganho (2700 kcal)
            </button>
          </div>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-goal-kcal"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Calorias (kcal)
            </label>
            <input
              id="edit-goal-kcal"
              type="number"
              required
              value={goalCal}
              onChange={(e) => setGoalCal(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-goal-prot"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Proteína (g)
            </label>
            <input
              id="edit-goal-prot"
              type="number"
              required
              value={goalProt}
              onChange={(e) => setGoalProt(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-goal-carb"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Carboidrato (g)
            </label>
            <input
              id="edit-goal-carb"
              type="number"
              required
              value={goalCarb}
              onChange={(e) => setGoalCarb(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-goal-fat"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Gordura (g)
            </label>
            <input
              id="edit-goal-fat"
              type="number"
              required
              value={goalFat}
              onChange={(e) => setGoalFat(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>
        </div>
      </EditorModal>

      {/* Modal de Edição: Refeição */}
      <EditorModal
        open={Boolean(editingMeal)}
        title="Editar Refeição"
        subtitle={editingMeal ? `Ajuste os valores de "${editingMeal.name}".` : undefined}
        onClose={() => setEditingMeal(null)}
        onSubmit={handleUpdateMeal}
        onDelete={
          editingMeal
            ? async () => {
                const target = editingMeal;
                setEditingMeal(null);
                await deleteWithUndo({ type: "meal", item: target });
              }
            : undefined
        }
        saving={savingEditMeal}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-meal-type"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Refeição
            </label>
            <select
              id="edit-meal-type"
              value={editMealType}
              onChange={(e) => setEditMealType(e.target.value as MealType)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              <option value="breakfast">Café da manhã</option>
              <option value="lunch">Almoço</option>
              <option value="dinner">Jantar</option>
              <option value="snack">Lanche</option>
            </select>
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-meal-name"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              O que você comeu
            </label>
            <input
              id="edit-meal-name"
              type="text"
              required
              placeholder="Ex.: Omelete"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-meal-kcal"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Calorias (kcal)
            </label>
            <input
              id="edit-meal-kcal"
              type="number"
              required
              placeholder="0"
              value={editCalories}
              onChange={(e) => setEditCalories(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-meal-prot"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Proteína (g)
            </label>
            <input
              id="edit-meal-prot"
              type="number"
              placeholder="0"
              value={editProteinG}
              onChange={(e) => setEditProteinG(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-meal-carb"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Carboidrato (g)
            </label>
            <input
              id="edit-meal-carb"
              type="number"
              placeholder="0"
              value={editCarbsG}
              onChange={(e) => setEditCarbsG(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-meal-fat"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Gordura (g)
            </label>
            <input
              id="edit-meal-fat"
              type="number"
              placeholder="0"
              value={editFatG}
              onChange={(e) => setEditFatG(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>
        </div>
      </EditorModal>
    </div>
  );
}
