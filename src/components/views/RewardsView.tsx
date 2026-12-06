"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  Check,
  Flame,
  Gift,
  GitBranch,
  History,
  Lock,
  Pin,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { CiroCharacter } from "@/components/ciro/CiroCharacter";
import {
  isRewardReadyToRedeem,
  REWARD_COST_TIERS,
  REWARD_SUGGESTIONS,
} from "@/lib/rewards/engine";
import { COSMETIC_SLOTS } from "@/lib/rewards/cosmetics";
import type {
  CosmeticSlot,
  CosmeticStatus,
  RewardCategory,
  UserReward,
} from "@/types/domain";

type RewardFilter = "active" | "ready" | "archived";

const CATEGORY_LABELS: Record<RewardCategory, string> = {
  pausa: "Pausa",
  mimo: "Mimo",
  experiencia: "Experiência",
  compra: "Compra",
  geral: "Geral",
};

function formatDateShort(isoOrDate: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) {
    const [y, m, d] = isoOrDate.split("-");
    return `${d}/${m}/${y.slice(2)}`;
  }
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return isoOrDate;
  return dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export function RewardsView() {
  const {
    data,
    rewardsSubTab: subTab,
    setRewardsSubTab: setSubTab,
    refreshRewards,
    deleteWithUndo,
    equipCosmeticOptimistic,
    purchaseCosmeticOptimistic,
    redeemRewardOptimistic,
    showRewardToast,
  } = useTony();

  const [rewardFilter, setRewardFilter] = useState<RewardFilter>("active");
  const [slotFilter, setSlotFilter] = useState<"all" | CosmeticSlot>("all");

  // Formulário de nova recompensa
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [costPoints, setCostPoints] = useState(200);
  const [category, setCategory] = useState<RewardCategory>("mimo");
  const [repeatable, setRepeatable] = useState(true);
  const [pinOnCreate, setPinOnCreate] = useState(false);
  const [linkedNodeId, setLinkedNodeId] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const rewardsData = data?.rewards;
  const summary = rewardsData?.summary;
  const allItems = useMemo(() => rewardsData?.items ?? [], [rewardsData?.items]);
  const events = useMemo(() => rewardsData?.events ?? [], [rewardsData?.events]);
  const redemptions = useMemo(
    () => rewardsData?.redemptions ?? [],
    [rewardsData?.redemptions]
  );
  const milestones = useMemo(
    () => rewardsData?.milestones ?? [],
    [rewardsData?.milestones]
  );
  const cosmeticsCatalog = useMemo(
    () => rewardsData?.cosmeticsCatalog ?? [],
    [rewardsData?.cosmeticsCatalog]
  );
  const equipped = useMemo(
    () => rewardsData?.equippedCosmetics ?? {},
    [rewardsData?.equippedCosmetics]
  );

  const resolutionNodes = useMemo(
    () => data?.resolutionNodes ?? [],
    [data?.resolutionNodes]
  );
  const nodeById = useMemo(
    () => new Map(resolutionNodes.map((n) => [n.id, n])),
    [resolutionNodes]
  );
  const completedNodeIds = useMemo(
    () =>
      new Set(resolutionNodes.filter((n) => n.completed).map((n) => n.id)),
    [resolutionNodes]
  );

  const availablePoints = summary?.availablePoints ?? 0;
  const activeItems = useMemo(
    () => allItems.filter((i) => !i.archived),
    [allItems]
  );
  const pinnedItem = useMemo(
    () => activeItems.find((i) => i.pinned) ?? null,
    [activeItems]
  );

  const filteredRewards = useMemo(() => {
    if (rewardFilter === "archived") {
      return allItems.filter((i) => i.archived);
    }
    if (rewardFilter === "ready") {
      return activeItems.filter((i) =>
        isRewardReadyToRedeem(i, availablePoints, completedNodeIds)
      );
    }
    return activeItems;
  }, [allItems, activeItems, rewardFilter, availablePoints, completedNodeIds]);

  const filteredCosmetics = useMemo(() => {
    if (slotFilter === "all") return cosmeticsCatalog;
    return cosmeticsCatalog.filter((c) => c.slot === slotFilter);
  }, [cosmeticsCatalog, slotFilter]);

  const equippedNames = useMemo(() => {
    return cosmeticsCatalog
      .filter((c) => c.equipped)
      .map((c) => c.name);
  }, [cosmeticsCatalog]);

  const handleCreateReward = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setFeedbackError(null);
    try {
      const res = await fetch("/api/rewards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmed,
          description: description.trim(),
          costPoints: Math.max(0, Math.round(costPoints)),
          category,
          repeatable,
          pinned: pinOnCreate || activeItems.length === 0,
          linkedResolutionNodeId: linkedNodeId || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setFeedbackError(err.error || "Não foi possível salvar a recompensa.");
        return;
      }
      setTitle("");
      setDescription("");
      setLinkedNodeId("");
      setPinOnCreate(false);
      await refreshRewards();
      showRewardToast({
        pointsDelta: 0,
        title: `Recompensa criada: ${trimmed}`,
        subtitle: "Continue no seu ritmo para resgatar.",
        kind: "reward",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSuggestion = async (
    s: (typeof REWARD_SUGGESTIONS)[number]
  ) => {
    if (saving) return;
    setSaving(true);
    setFeedbackError(null);
    try {
      await fetch("/api/rewards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: s.title,
          description: s.description,
          costPoints: s.costPoints,
          category: s.category,
          repeatable: s.repeatable,
          pinned: activeItems.length === 0,
        }),
      });
      await refreshRewards();
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (item: UserReward) => {
    setBusyId(item.id);
    try {
      await fetch(`/api/rewards/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned: !item.pinned }),
      });
      await refreshRewards();
    } finally {
      setBusyId(null);
    }
  };

  const handleRedeem = async (item: UserReward) => {
    setBusyId(item.id);
    setFeedbackError(null);
    try {
      const result = await redeemRewardOptimistic(item.id);
      if (!result.ok && result.error) {
        setFeedbackError(result.error);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCosmeticAction = async (item: CosmeticStatus) => {
    setFeedbackError(null);
    if (item.unlocked) {
      await equipCosmeticOptimistic({
        [item.slot]: item.equipped ? null : item.id,
      });
      return;
    }
    if (item.unlockType === "points") {
      setBusyId(item.id);
      try {
        const res = await purchaseCosmeticOptimistic(item.id);
        if (!res.ok && res.error) {
          setFeedbackError(res.error);
        }
      } finally {
        setBusyId(null);
      }
    }
  };

  const handleResetClassic = async () => {
    await equipCosmeticOptimistic({
      head: null,
      eyewear: null,
      accessory: null,
      aura: null,
    });
  };

  return (
    <div className="h-full overflow-x-hidden overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Cabeçalho + Sub-navegação */}
        <div className="ciro-reveal ciro-reveal-1 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              Recompensas e Ciro
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Transforme metas concluídas em recompensas reais e itens exclusivos para o Ciro.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Seções de recompensas"
            className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === "rewards"}
              onClick={() => setSubTab("rewards")}
              className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                subTab === "rewards"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Gift aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Recompensas</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === "inventory"}
              onClick={() => setSubTab("inventory")}
              className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                subTab === "inventory"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Sparkles aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Inventário do Ciro</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === "milestones"}
              onClick={() => setSubTab("milestones")}
              className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                subTab === "milestones"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <History aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Marcos e Extrato</span>
            </button>
          </div>
        </div>

        {/* Faixa editorial de métricas */}
        <div className="ciro-reveal ciro-reveal-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="text-[11px] font-medium text-[var(--ink-muted)]">
              Pontos de Ritmo
            </div>
            <div className="mt-1 font-editorial text-2xl font-medium tabular-nums text-[var(--accent)] sm:text-3xl">
              {availablePoints} pts
            </div>
            <div className="mt-0.5 text-[11px] tabular-nums text-[var(--ink-secondary)]">
              {summary?.lifetimePoints ?? 0} acumulados
            </div>
          </div>

          <div className="w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="text-[11px] font-medium text-[var(--ink-muted)]">
              Ritmo no Ciro
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-editorial text-2xl font-medium tabular-nums text-[var(--ink-primary)] sm:text-3xl">
              <Flame
                aria-hidden={true}
                className="h-4 w-4 shrink-0 text-[var(--honey-ink)]"
              />
              <span>
                {summary?.appStreak ?? 0}{" "}
                {(summary?.appStreak ?? 0) === 1 ? "dia" : "dias"}
              </span>
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--ink-secondary)]">
              {(summary?.activeModulesToday.length ?? 0) > 0
                ? `${summary?.activeModulesToday.length} módulos hoje`
                : "Registre algo hoje"}
            </div>
          </div>

          <div className="w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="text-[11px] font-medium text-[var(--ink-muted)]">
              Itens do Ciro
            </div>
            <div className="mt-1 font-editorial text-2xl font-medium tabular-nums text-[var(--ink-primary)] sm:text-3xl">
              {summary?.unlockedCosmeticsCount ?? 0} /{" "}
              {summary?.totalCosmeticsCount ?? cosmeticsCatalog.length}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
              Cosméticos liberados
            </div>
          </div>

          <div className="w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="text-[11px] font-medium text-[var(--ink-muted)]">
              Resgates feitos
            </div>
            <div className="mt-1 font-editorial text-2xl font-medium tabular-nums text-[var(--ink-primary)] sm:text-3xl">
              {summary?.redemptionsCount ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] tabular-nums text-[var(--ink-secondary)]">
              {summary?.spentPoints ?? 0} pts aproveitados
            </div>
          </div>
        </div>

        {feedbackError && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-4 py-2.5 text-xs font-medium text-[var(--clay-ink)]"
          >
            {feedbackError}
          </div>
        )}

        {/* Nota discreta recolhível sobre ritmo justo */}
        <details className="ciro-reveal ciro-reveal-3 w-full min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs text-[var(--ink-secondary)]">
          <summary className="font-semibold text-[var(--ink-primary)]">
            Como funciona o ritmo justo de pontos e cosméticos
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-[var(--ink-secondary)]">
            <li>
              <strong>Tarefas:</strong> pontuam após 2 min de criação, com limite diário de 100 pts e até 3 prioridades altas por dia contando para cosméticos.
            </li>
            <li>
              <strong>Hábitos:</strong> apenas check-ins feitos hoje ou ontem pontuam e contam para sequências de cosméticos (datas futuras ficam bloqueadas).
            </li>
            <li>
              <strong>Resoluções:</strong> Metas Principais exigem ao menos 2 sub-metas concluídas no quadro e 15 min de criação; quadros completos exigem ao menos 3 nós.
            </li>
          </ul>
        </details>

        {/* SUB-ABA 1: RECOMPENSAS PESSOAIS */}
        {subTab === "rewards" && (
          <div className="ciro-reveal ciro-reveal-4 space-y-6">
            {/* Destaque do Próximo Alvo Fixado */}
            {pinnedItem && (() => {
              const linkedNode = pinnedItem.linkedResolutionNodeId
                ? nodeById.get(pinnedItem.linkedResolutionNodeId)
                : null;
              const ready = isRewardReadyToRedeem(
                pinnedItem,
                availablePoints,
                completedNodeIds
              );
              const pct =
                pinnedItem.costPoints > 0
                  ? Math.min(
                      100,
                      Math.round((availablePoints / pinnedItem.costPoints) * 100)
                    )
                  : linkedNode?.completed
                    ? 100
                    : 0;

              return (
                <div className="w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--accent)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-elevated)]">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                        <Pin aria-hidden={true} className="h-3.5 w-3.5" />
                        <span>Próximo Alvo na tela Agora</span>
                      </div>
                      <h2 className="mt-1 break-words font-editorial text-xl font-medium text-[var(--ink-primary)] [overflow-wrap:anywhere] sm:text-2xl">
                        {pinnedItem.title}
                      </h2>
                      {pinnedItem.description && (
                        <p className="mt-0.5 break-words text-xs text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
                          {pinnedItem.description}
                        </p>
                      )}
                      {linkedNode && (
                        <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[var(--mist-border)] bg-[var(--mist-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--mist-ink)]">
                          <GitBranch aria-hidden={true} className="h-3 w-3" />
                          <span>
                            Vinculada à Resolução: {linkedNode.title} (
                            {linkedNode.completed ? "concluída" : "em aberto"})
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`rounded-full border px-3 py-1 text-xs font-bold tabular-nums ${
                          ready
                            ? "border-[var(--sage-border)] bg-[var(--sage-bg)] text-[var(--sage-ink)]"
                            : "border-[var(--honey-border)] bg-[var(--honey-bg)] text-[var(--honey-ink)]"
                        }`}
                      >
                        {pinnedItem.costPoints > 0
                          ? `${availablePoints} / ${pinnedItem.costPoints} pts`
                          : linkedNode?.completed
                            ? "Liberada pela Resolução"
                            : "Aguardando Resolução"}
                      </span>
                      <button
                        type="button"
                        disabled={!ready || busyId === pinnedItem.id}
                        onClick={() => void handleRedeem(pinnedItem)}
                        className="min-h-[38px] rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-45"
                      >
                        Resgatar agora
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        ready ? "bg-[var(--sage-ink)]" : "bg-[var(--accent)]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })()}

            <div className="grid gap-6 lg:grid-cols-5">
              {/* Coluna esquerda: Criar recompensa + Sugestões de 1 clique */}
              <div className="space-y-4 lg:col-span-2">
                <form
                  onSubmit={handleCreateReward}
                  className="w-full min-w-0 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
                >
                  <div>
                    <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                      Nova recompensa pessoal
                    </h2>
                    <p className="text-[11px] text-[var(--ink-secondary)]">
                      Defina um prêmio real que dê vontade de cumprir suas metas.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="reward-title-input"
                      className="text-[11px] font-semibold text-[var(--ink-secondary)]"
                    >
                      Nome da recompensa
                    </label>
                    <input
                      id="reward-title-input"
                      type="text"
                      required
                      maxLength={120}
                      placeholder="Ex.: Jantar especial"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                    <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                      Ex.: Café artesanal, noite de filme, livro novo ou dia de folga.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="reward-desc-input"
                      className="text-[11px] font-semibold text-[var(--ink-secondary)]"
                    >
                      Detalhe (opcional)
                    </label>
                    <input
                      id="reward-desc-input"
                      type="text"
                      maxLength={300}
                      placeholder="Ex.: Sem olhar o celular"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold text-[var(--ink-secondary)]">
                      Custo em Pontos de Ritmo
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {REWARD_COST_TIERS.map((tier) => (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => setCostPoints(tier.points)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                            costPoints === tier.points
                              ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          {tier.label} · {tier.points} pts
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="flex min-w-0 flex-col gap-1">
                        <label
                          htmlFor="reward-cost-points"
                          className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                        >
                          Pontos necessários
                        </label>
                        <input
                          id="reward-cost-points"
                          type="number"
                          min={0}
                          max={100000}
                          step={10}
                          value={costPoints}
                          onChange={(e) =>
                            setCostPoints(Math.max(0, Number(e.target.value) || 0))
                          }
                          className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs tabular-nums text-[var(--ink-primary)]"
                        />
                      </div>
                      <div className="flex min-w-0 flex-col gap-1">
                        <label
                          htmlFor="reward-category"
                          className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                        >
                          Categoria
                        </label>
                        <select
                          id="reward-category"
                          value={category}
                          onChange={(e) =>
                            setCategory(e.target.value as RewardCategory)
                          }
                          className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--ink-primary)]"
                        >
                          {(
                            Object.entries(CATEGORY_LABELS) as Array<
                              [RewardCategory, string]
                            >
                          ).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {resolutionNodes.length > 0 && (
                    <div className="space-y-1">
                      <label
                        htmlFor="reward-resolution-link"
                        className="text-[11px] font-semibold text-[var(--ink-secondary)]"
                      >
                        Vincular a uma Resolução (opcional)
                      </label>
                      <select
                        id="reward-resolution-link"
                        value={linkedNodeId}
                        onChange={(e) => {
                          const next = e.target.value;
                          setLinkedNodeId(next);
                          if (next && costPoints === 200) setCostPoints(0);
                        }}
                        className="min-h-[40px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--ink-primary)]"
                      >
                        <option value="">Sem vínculo (apenas por pontos)</option>
                        {resolutionNodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.kind === "main" ? "Meta Principal: " : "Sub-meta: "}
                            {n.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[var(--ink-secondary)]">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={repeatable}
                        onChange={(e) => setRepeatable(e.target.checked)}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      <span>Recorrente</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={pinOnCreate}
                        onChange={(e) => setPinOnCreate(e.target.checked)}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      <span>Fixar na tela Agora</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={saving || !title.trim()}
                    className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-45"
                  >
                    <Plus aria-hidden={true} className="h-4 w-4" />
                    <span>{saving ? "Salvando..." : "Salvar recompensa"}</span>
                  </button>
                </form>

                {/* Sugestões de 1 clique (ocultas quando já existem 2+ recompensas ativas) */}
                {activeItems.length < 2 && (
                  <div className="w-full min-w-0 space-y-2.5 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-4">
                    <div className="text-xs font-semibold text-[var(--ink-primary)]">
                      Ideias rápidas para começar (1 clique)
                    </div>
                    <div className="space-y-2">
                      {REWARD_SUGGESTIONS.map((s) => (
                        <button
                          key={s.title}
                          type="button"
                          disabled={saving}
                          onClick={() => void handleQuickSuggestion(s)}
                          className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-xs transition hover:border-[var(--accent)]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-semibold text-[var(--ink-primary)]">
                              {s.title}
                            </div>
                            <div className="truncate text-[11px] text-[var(--ink-muted)]">
                              {s.description}
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full bg-[var(--honey-bg)] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[var(--honey-ink)]">
                            {s.costPoints} pts
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Coluna direita: Lista de recompensas pessoais */}
              <div className="space-y-3 lg:col-span-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                    Suas recompensas
                  </h2>
                  <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-[11px]">
                    {(
                      [
                        ["active", "Ativas"],
                        ["ready", "Disponíveis"],
                        ["archived", "Concluídas"],
                      ] as const
                    ).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setRewardFilter(k)}
                        className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                          rewardFilter === k
                            ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredRewards.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
                    {rewardFilter === "ready"
                      ? "Nenhuma recompensa liberada ainda. Continue concluindo suas metas para juntar pontos!"
                      : rewardFilter === "archived"
                        ? "Nenhuma recompensa única resgatada ainda."
                        : "Crie sua primeira recompensa ao lado ou escolha uma ideia rápida."}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredRewards.map((item) => {
                      const linkedNode = item.linkedResolutionNodeId
                        ? nodeById.get(item.linkedResolutionNodeId)
                        : null;
                      const ready = isRewardReadyToRedeem(
                        item,
                        availablePoints,
                        completedNodeIds
                      );
                      const pct =
                        item.costPoints > 0
                          ? Math.min(
                              100,
                              Math.round((availablePoints / item.costPoints) * 100)
                            )
                          : linkedNode?.completed
                            ? 100
                            : 0;

                      return (
                        <div
                          key={item.id}
                          className={`w-full min-w-0 overflow-hidden rounded-2xl border p-4 transition ${
                            item.pinned
                              ? "border-[var(--accent)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="break-words text-sm font-semibold text-[var(--ink-primary)] [overflow-wrap:anywhere]">
                                  {item.title}
                                </span>
                                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                                  {CATEGORY_LABELS[item.category]}
                                </span>
                                <span className="rounded-md bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                                  {item.repeatable ? "Recorrente" : "Única"}
                                </span>
                              </div>
                              {item.description && (
                                <p className="mt-1 break-words text-xs text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
                                  {item.description}
                                </p>
                              )}
                              {linkedNode && (
                                <div className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded-md border border-[var(--mist-border)] bg-[var(--mist-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--mist-ink)]">
                                  <GitBranch
                                    aria-hidden={true}
                                    className="h-3 w-3 shrink-0"
                                  />
                                  <span className="truncate">
                                    Resolução: {linkedNode.title}
                                  </span>
                                </div>
                              )}
                            </div>

                            <span
                              className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                                ready
                                  ? "border-[var(--sage-border)] bg-[var(--sage-bg)] text-[var(--sage-ink)]"
                                  : "border-[var(--honey-border)] bg-[var(--honey-bg)] text-[var(--honey-ink)]"
                              }`}
                            >
                              {item.costPoints > 0
                                ? `${item.costPoints} pts`
                                : "Por meta"}
                            </span>
                          </div>

                          {!item.archived && (
                            <>
                              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    ready
                                      ? "bg-[var(--sage-ink)]"
                                      : "bg-[var(--accent)]"
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>

                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyId === item.id}
                                    onClick={() => void handleTogglePin(item)}
                                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition ${
                                      item.pinned
                                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                                    }`}
                                  >
                                    <Pin
                                      aria-hidden={true}
                                      className="h-3 w-3"
                                    />
                                    <span>
                                      {item.pinned ? "Alvo fixado" : "Fixar no Agora"}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      void deleteWithUndo({
                                        type: "reward",
                                        item,
                                      })
                                    }
                                    aria-label={`Excluir recompensa ${item.title}`}
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                                  >
                                    <Trash2
                                      aria-hidden={true}
                                      className="h-3.5 w-3.5"
                                    />
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  disabled={!ready || busyId === item.id}
                                  onClick={() => void handleRedeem(item)}
                                  className="min-h-[34px] rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-45"
                                >
                                  {ready
                                    ? "Resgatar"
                                    : item.costPoints > availablePoints
                                      ? `Faltam ${item.costPoints - availablePoints} pts`
                                      : "Conclua a resolução"}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SUB-ABA 2: INVENTÁRIO DO CIRO (CORPO COMPLETO + PRÉVIA MEIO-CORPO) */}
        {subTab === "inventory" && (
          <div className="ciro-reveal ciro-reveal-4 grid items-start gap-6 lg:grid-cols-[290px_minmax(0,1fr)]">
            {/* Palco do Ciro (Corpo Completo, olhar fixo!) */}
            <div className="flex w-full min-w-0 flex-col items-center rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 text-center lg:sticky lg:top-6">
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1 text-[11px] font-semibold text-[var(--ink-secondary)]">
                Corpo completo · Inventário
              </span>

              <div className="my-3 flex h-44 w-44 items-center justify-center">
                <CiroCharacter
                  variant="full"
                  size={156}
                  cosmetics={equipped}
                  expression="calm"
                />
              </div>

              <h2 className="font-editorial text-2xl font-medium text-[var(--ink-primary)]">
                Ciro
              </h2>
              <p className="mt-1 break-words text-xs text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
                {equippedNames.length > 0
                  ? equippedNames.join(" · ")
                  : "Visual clássico"}
              </p>

              {/* Prévia de como aparece em meio-corpo no Agora e Chat */}
              <div className="mt-4 flex w-full items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left">
                <CiroCharacter
                  variant="bust"
                  size={46}
                  cosmetics={equipped}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--ink-primary)]">
                    No Agora e no Chat
                  </div>
                  <div className="text-[11px] leading-snug text-[var(--ink-muted)]">
                    Meio-corpo exibindo apenas os acessórios de cima.
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleResetClassic()}
                className="mt-3 min-h-[38px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              >
                Voltar ao visual clássico
              </button>
            </div>

            {/* Grade de Cosméticos */}
            <div className="w-full min-w-0 space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-xl font-medium text-[var(--ink-primary)]">
                    Cosméticos do Ciro
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Itens exclusivos conquistados em metas de grande importância + itens raros por pontos altos.
                  </p>
                </div>

                <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSlotFilter("all")}
                    className={`shrink-0 rounded-lg px-2.5 py-1 font-semibold ${
                      slotFilter === "all"
                        ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                        : "text-[var(--ink-secondary)]"
                    }`}
                  >
                    Todos
                  </button>
                  {COSMETIC_SLOTS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSlotFilter(s.id)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 font-semibold ${
                        slotFilter === s.id
                          ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                          : "text-[var(--ink-secondary)]"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {filteredCosmetics.map((item) => {
                  const slotLabel =
                    COSMETIC_SLOTS.find((s) => s.id === item.slot)?.label ??
                    item.slot;
                  const canBuy =
                    !item.unlocked &&
                    item.unlockType === "points" &&
                    typeof item.costPoints === "number" &&
                    availablePoints >= item.costPoints;
                  const pct =
                    item.target > 0
                      ? Math.min(
                          100,
                          Math.round((item.current / item.target) * 100)
                        )
                      : 0;

                  return (
                    <div
                      key={item.id}
                      className={`flex w-full min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-2xl border p-3.5 transition ${
                        item.equipped
                          ? "border-[var(--accent)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--ink-muted)]">
                            {slotLabel}
                            {!item.visibleInBust ? " · Corpo completo" : ""}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                              item.equipped
                                ? "border-[var(--sage-border)] bg-[var(--sage-bg)] text-[var(--sage-ink)]"
                                : item.unlocked
                                  ? "border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                                  : item.unlockType === "points"
                                    ? "border-[var(--honey-border)] bg-[var(--honey-bg)] text-[var(--honey-ink)]"
                                    : "border-[var(--mist-border)] bg-[var(--mist-bg)] text-[var(--mist-ink)]"
                            }`}
                          >
                            {item.equipped
                              ? "Equipado"
                              : item.unlocked
                                ? "Liberado"
                                : item.unlockType === "points"
                                  ? `${item.costPoints} pts`
                                  : "Grande Meta"}
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                            <CiroCharacter
                              variant={item.visibleInBust ? "bust" : "full"}
                              size={item.visibleInBust ? 42 : 36}
                              cosmetics={{ [item.slot]: item.id }}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                              {item.name}
                            </div>
                            <div className="break-words text-[11px] leading-snug text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
                              {item.requirementLabel}
                            </div>
                          </div>
                        </div>

                        {!item.unlocked && item.unlockType === "milestone" && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px] font-semibold tabular-nums text-[var(--ink-muted)]">
                              <span>Progresso</span>
                              <span>
                                {item.current} / {item.target}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                              <div
                                className="h-full rounded-full bg-[var(--mist-ink)]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={
                          busyId === item.id ||
                          (!item.unlocked && item.unlockType === "milestone") ||
                          (!item.unlocked &&
                            item.unlockType === "points" &&
                            !canBuy)
                        }
                        onClick={() => void handleCosmeticAction(item)}
                        className={`flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition ${
                          item.equipped
                            ? "border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:border-[var(--accent)]"
                            : item.unlocked || canBuy
                              ? "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                              : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-muted)] opacity-70"
                        }`}
                      >
                        {item.equipped ? (
                          <>
                            <Check aria-hidden={true} className="h-3.5 w-3.5" />
                            <span>Remover item</span>
                          </>
                        ) : item.unlocked ? (
                          <span>Equipar no Ciro</span>
                        ) : item.unlockType === "points" ? (
                          canBuy ? (
                            <span>Desbloquear por {item.costPoints} pts</span>
                          ) : (
                            <>
                              <Lock aria-hidden={true} className="h-3.5 w-3.5" />
                              <span>
                                Faltam{" "}
                                {(item.costPoints ?? 0) - availablePoints} pts
                              </span>
                            </>
                          )
                        ) : (
                          <>
                            <Lock aria-hidden={true} className="h-3.5 w-3.5" />
                            <span>Conquiste a meta</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* SUB-ABA 3: MARCOS EDITORIAIS E EXTRATO */}
        {subTab === "milestones" && (
          <div className="ciro-reveal ciro-reveal-4 space-y-6">
            <div className="space-y-3">
              <div>
                <h2 className="font-editorial text-xl font-medium text-[var(--ink-primary)]">
                  Marcos de Consistência
                </h2>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Bônus únicos concedidos automaticamente quando você atinge cada etapa.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {milestones.map((m) => {
                  const pct =
                    m.target > 0
                      ? Math.min(100, Math.round((m.current / m.target) * 100))
                      : 0;
                  return (
                    <div
                      key={m.id}
                      className={`w-full min-w-0 overflow-hidden rounded-2xl border p-4 ${
                        m.unlocked
                          ? "border-[var(--sage-border)] bg-[var(--bg-surface)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                              m.unlocked
                                ? "bg-[var(--sage-bg)] text-[var(--sage-ink)]"
                                : "bg-[var(--bg-subtle)] text-[var(--ink-muted)]"
                            }`}
                          >
                            {m.unlocked ? (
                              <Check aria-hidden={true} className="h-4 w-4" />
                            ) : (
                              <Award aria-hidden={true} className="h-4 w-4" />
                            )}
                          </span>
                          <span className="text-sm font-semibold text-[var(--ink-primary)]">
                            {m.title}
                          </span>
                        </div>
                        <span className="shrink-0 rounded-full bg-[var(--honey-bg)] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[var(--honey-ink)]">
                          +{m.bonusPoints} pts
                        </span>
                      </div>
                      <p className="mt-2 break-words text-xs text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
                        {m.description}
                      </p>
                      <div className="mt-3 flex items-center justify-between text-[11px] font-semibold tabular-nums text-[var(--ink-muted)]">
                        <span>{m.unlocked ? "Conquistado" : "Em progresso"}</span>
                        <span>
                          {m.current} / {m.target}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className={`h-full rounded-full ${
                            m.unlocked
                              ? "bg-[var(--sage-ink)]"
                              : "bg-[var(--accent)]"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              {/* Extrato de Pontos */}
              <div className="w-full min-w-0 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                  Extrato de Pontos de Ritmo
                </h3>
                {events.length === 0 ? (
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Conclua tarefas, hábitos ou resoluções para ver seu extrato aqui.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {events.slice(0, 20).map((ev) => (
                      <div
                        key={ev.id}
                        className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-[var(--ink-primary)]">
                            {ev.title}
                          </div>
                          <div className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                            {formatDateShort(ev.occurredDate)}
                          </div>
                        </div>
                        <span className="shrink-0 font-bold tabular-nums text-[var(--sage-ink)]">
                          +{ev.points} pts
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Histórico de Resgates */}
              <div className="w-full min-w-0 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                  Histórico de Resgates
                </h3>
                {redemptions.length === 0 ? (
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Seus resgates de recompensas e cosméticos raros aparecerão aqui.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {redemptions.slice(0, 20).map((r) => (
                      <div
                        key={r.id}
                        className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-[var(--ink-primary)]">
                            {r.rewardTitle}
                          </div>
                          <div className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                            {formatDateShort(r.redeemedAt)}
                            {r.linkedResolutionTitle
                              ? ` · Resolução: ${r.linkedResolutionTitle}`
                              : ""}
                          </div>
                        </div>
                        <span className="shrink-0 font-bold tabular-nums text-[var(--accent)]">
                          {r.pointsSpent > 0 ? `-${r.pointsSpent} pts` : "Por meta"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
