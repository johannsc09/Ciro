import type {
  CosmeticId,
  CosmeticSlot,
  CosmeticStatus,
  EquippedCosmetics,
  UserCosmetic,
} from "@/types/domain";

export interface CosmeticProgressMetrics {
  completedMainResolutions: number;
  completedBoardsCount: number;
  bestHabitStreak: number;
  completedHighTasks: number;
  appStreak: number;
}

export interface CosmeticCatalogDefinition {
  id: CosmeticId;
  slot: CosmeticSlot;
  name: string;
  description: string;
  unlockType: "milestone" | "points";
  requirementLabel: string;
  costPoints?: number;
  visibleInBust: boolean;
  progress?: (m: CosmeticProgressMetrics) => { current: number; target: number };
}

export const COSMETIC_SLOTS: Array<{ id: CosmeticSlot; label: string }> = [
  { id: "head", label: "Cabeça" },
  { id: "eyewear", label: "Óculos" },
  { id: "accessory", label: "Corpo" },
  { id: "aura", label: "Detalhe" },
];

export const COSMETICS_CATALOG: CosmeticCatalogDefinition[] = [
  // CABEÇA (visível no meio-corpo e no corpo completo)
  {
    id: "beret",
    slot: "head",
    name: "Boina Editorial",
    description: "Clássica em terracota feita à mão para celebrar sua primeira grande conquista.",
    unlockType: "milestone",
    requirementLabel: "Concluir 1 Meta Principal em Resoluções",
    visibleInBust: true,
    progress: (m) => ({ current: m.completedMainResolutions, target: 1 }),
  },
  {
    id: "headphones",
    slot: "head",
    name: "Fone Studio",
    description: "Para quem encontrou foco constante na rotina de hábitos.",
    unlockType: "milestone",
    requirementLabel: "Alcançar 7 dias seguidos em um Hábito",
    visibleInBust: true,
    progress: (m) => ({ current: m.bestHabitStreak, target: 7 }),
  },
  {
    id: "explorer_hat",
    slot: "head",
    name: "Chapéu de Explorador",
    description: "Conquistado por quem transforma mapas de metas em realidade.",
    unlockType: "milestone",
    requirementLabel: "Concluir 3 Metas Principais em Resoluções",
    visibleInBust: true,
    progress: (m) => ({ current: m.completedMainResolutions, target: 3 }),
  },
  {
    id: "laurel",
    slot: "head",
    name: "Coroa de Louros",
    description: "Símbolo máximo de disciplina prolongada ou de um quadro inteiro concluído.",
    unlockType: "milestone",
    requirementLabel: "45 dias seguidos em um Hábito ou 100% de um Quadro",
    visibleInBust: true,
    progress: (m) =>
      m.completedBoardsCount >= 1
        ? { current: 45, target: 45 }
        : { current: m.bestHabitStreak, target: 45 },
  },
  {
    id: "beanie",
    slot: "head",
    name: "Gorro Terracota",
    description: "Edição rara em tricô terracota resgatável com Pontos de Ritmo.",
    unlockType: "points",
    requirementLabel: "Item raro por Pontos de Ritmo",
    costPoints: 450,
    visibleInBust: true,
  },

  // ÓCULOS (visível no meio-corpo e no corpo completo)
  {
    id: "gold_rim",
    slot: "eyewear",
    name: "Armação Dourada",
    description: "Um toque dourado nos óculos assimétricos do Ciro para entregas decisivas.",
    unlockType: "milestone",
    requirementLabel: "Concluir 5 Tarefas de Prioridade Alta",
    visibleInBust: true,
    progress: (m) => ({ current: m.completedHighTasks, target: 5 }),
  },
  {
    id: "retro_shades",
    slot: "eyewear",
    name: "Lentes Âmbar Retrô",
    description: "Lentes âmbar suaves para quem limpa a fila de prioridades altas.",
    unlockType: "milestone",
    requirementLabel: "Concluir 15 Tarefas de Prioridade Alta",
    visibleInBust: true,
    progress: (m) => ({ current: m.completedHighTasks, target: 15 }),
  },
  {
    id: "scholar_chain",
    slot: "eyewear",
    name: "Cordinha Editorial",
    description: "Acessório raro de óculos resgatável com Pontos de Ritmo.",
    unlockType: "points",
    requirementLabel: "Item raro por Pontos de Ritmo",
    costPoints: 650,
    visibleInBust: true,
  },

  // CORPO / ACESSÓRIO (aparece no Inventário e no Ciro Flutuante)
  {
    id: "coffee_mug",
    slot: "accessory",
    name: "Caneca de Café",
    description: "Companhia quente para duas semanas firmes no mesmo hábito.",
    unlockType: "milestone",
    requirementLabel: "Alcançar 14 dias seguidos em um Hábito",
    visibleInBust: false,
    progress: (m) => ({ current: m.bestHabitStreak, target: 14 }),
  },
  {
    id: "terracotta_scarf",
    slot: "accessory",
    name: "Cachecol Terracota",
    description: "Marca de quem consolidou um hábito por três semanas seguidas.",
    unlockType: "milestone",
    requirementLabel: "Alcançar 21 dias seguidos em um Hábito",
    visibleInBust: false,
    progress: (m) => ({ current: m.bestHabitStreak, target: 21 }),
  },
  {
    id: "bow_tie",
    slot: "accessory",
    name: "Gravata Borboleta",
    description: "Elegância editorial conquistada com trinta entregas de prioridade alta.",
    unlockType: "milestone",
    requirementLabel: "Concluir 30 Tarefas de Prioridade Alta",
    visibleInBust: false,
    progress: (m) => ({ current: m.completedHighTasks, target: 30 }),
  },
  {
    id: "cape",
    slot: "accessory",
    name: "Capa de Viajante",
    description: "Capa leve de aventurar-se pelos planos, resgatável com pontos altos.",
    unlockType: "points",
    requirementLabel: "Item raro por Pontos de Ritmo",
    costPoints: 950,
    visibleInBust: false,
  },

  // DETALHE / AURA (visível no meio-corpo e no corpo completo)
  {
    id: "hand_stars",
    slot: "aura",
    name: "Estrelinhas à Mão",
    description: "Traços sutis de brilho para quem combina visão grande e execução diária.",
    unlockType: "milestone",
    requirementLabel: "1 Meta Principal e 10 Tarefas de Prioridade Alta",
    visibleInBust: true,
    progress: (m) => {
      const mainDone = m.completedMainResolutions >= 1 ? 1 : 0;
      const highClamped = Math.min(10, m.completedHighTasks);
      return { current: mainDone + highClamped, target: 11 };
    },
  },
  {
    id: "botanical_leaves",
    slot: "aura",
    name: "Folhinhas de Ritmo",
    description: "Pequenas folhas desenhadas à mão celebrando duas semanas vivas no Ciro.",
    unlockType: "milestone",
    requirementLabel: "14 dias seguidos de presença ativa no Ciro",
    visibleInBust: true,
    progress: (m) => ({ current: m.appStreak, target: 14 }),
  },
  {
    id: "focus_halo",
    slot: "aura",
    name: "Halo Editorial",
    description: "Anel dourado sutil desenhado à mão, item raro de colecionador.",
    unlockType: "points",
    requirementLabel: "Item raro por Pontos de Ritmo",
    costPoints: 1200,
    visibleInBust: true,
  },
];

export const COSMETIC_BY_ID = new Map<CosmeticId, CosmeticCatalogDefinition>(
  COSMETICS_CATALOG.map((item) => [item.id, item])
);

export function isCosmeticId(value: unknown): value is CosmeticId {
  return typeof value === "string" && COSMETIC_BY_ID.has(value as CosmeticId);
}

export function getMilestoneUnlockedCosmeticIds(
  metrics: CosmeticProgressMetrics
): CosmeticId[] {
  const unlocked: CosmeticId[] = [];
  for (const item of COSMETICS_CATALOG) {
    if (item.unlockType !== "milestone" || !item.progress) continue;
    const { current, target } = item.progress(metrics);
    if (current >= target) {
      unlocked.push(item.id);
    }
  }
  return unlocked;
}

export function sanitizeEquippedCosmetics(
  raw: unknown,
  unlockedIds: Set<CosmeticId>
): EquippedCosmetics {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const clean: EquippedCosmetics = {};
  for (const { id: slot } of COSMETIC_SLOTS) {
    const val = obj[slot];
    if (val === null || val === undefined || val === "") {
      clean[slot] = null;
      continue;
    }
    if (isCosmeticId(val) && unlockedIds.has(val)) {
      const def = COSMETIC_BY_ID.get(val);
      if (def && def.slot === slot) {
        clean[slot] = val;
      }
    }
  }
  return clean;
}

export function evaluateCosmeticsCatalog(
  metrics: CosmeticProgressMetrics,
  unlockedRecords: UserCosmetic[],
  equipped: EquippedCosmetics
): CosmeticStatus[] {
  const byId = new Map<CosmeticId, UserCosmetic>(
    unlockedRecords.map((r) => [r.cosmeticId, r])
  );

  return COSMETICS_CATALOG.map((def) => {
    const rec = byId.get(def.id);
    const prog = def.progress
      ? def.progress(metrics)
      : { current: rec ? 1 : 0, target: 1 };
    const unlocked = Boolean(rec);
    const isEquipped = unlocked && equipped[def.slot] === def.id;

    return {
      id: def.id,
      slot: def.slot,
      name: def.name,
      description: def.description,
      unlockType: def.unlockType,
      requirementLabel: def.requirementLabel,
      costPoints: def.costPoints,
      visibleInBust: def.visibleInBust,
      unlocked,
      unlockedVia: rec?.unlockedVia ?? null,
      equipped: isEquipped,
      current: Math.min(prog.target, prog.current),
      target: prog.target,
    };
  });
}
