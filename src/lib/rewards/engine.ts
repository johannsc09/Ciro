import type {
  EquippedCosmetics,
  HabitLog,
  ResolutionBoard,
  ResolutionNode,
  RewardCategory,
  RewardEvent,
  RewardMilestoneStatus,
  RewardRedemption,
  RewardsOverviewPayload,
  TaskItem,
  TaskPriority,
  UserCosmetic,
  UserReward,
} from "@/types/domain";
import {
  evaluateCosmeticsCatalog,
  getMilestoneUnlockedCosmeticIds,
  sanitizeEquippedCosmetics,
  type CosmeticProgressMetrics,
} from "./cosmetics";

export const REWARD_POINTS = {
  task: {
    low: 10,
    medium: 20,
    high: 35,
  } satisfies Record<TaskPriority, number>,
  habitCheckin: 15,
  resolutionSub: 40,
  resolutionMain: 120,
  moduleUse: 5,
} as const;

export type PresenceModuleKey =
  | "finances"
  | "diet"
  | "journal"
  | "reminders"
  | "chat";

export const PRESENCE_MODULE_LABELS: Record<PresenceModuleKey, string> = {
  finances: "Finanças",
  diet: "Dieta",
  journal: "Diário",
  reminders: "Lembretes",
  chat: "Conversa com o Ciro",
};

export const REWARD_COST_TIERS = [
  { id: "small", label: "Pequeno mimo", points: 80 },
  { id: "medium", label: "Pausa especial", points: 200 },
  { id: "large", label: "Grande conquista", points: 450 },
] as const;

export const REWARD_SUGGESTIONS: Array<{
  title: string;
  description: string;
  costPoints: number;
  category: RewardCategory;
  repeatable: boolean;
}> = [
  {
    title: "Café ou doce especial",
    description: "Uma pausa gostosa depois de manter o ritmo nos hábitos.",
    costPoints: 80,
    category: "mimo",
    repeatable: true,
  },
  {
    title: "Noite de filme sem culpa",
    description: "Desconectar totalmente e aproveitar uma boa história.",
    costPoints: 180,
    category: "pausa",
    repeatable: true,
  },
  {
    title: "Compra que estou adiando",
    description: "Aquele livro, item de casa ou detalhe especial da sua lista.",
    costPoints: 320,
    category: "compra",
    repeatable: false,
  },
  {
    title: "Dia livre de tarefas extras",
    description: "Um dia inteiro reservado só para descanso e lazer.",
    costPoints: 500,
    category: "experiencia",
    repeatable: true,
  },
];

export function pointsForTask(priority: TaskPriority): number {
  return REWARD_POINTS.task[priority] ?? REWARD_POINTS.task.medium;
}

export function pointsForResolutionNode(kind: "main" | "sub"): number {
  return kind === "main"
    ? REWARD_POINTS.resolutionMain
    : REWARD_POINTS.resolutionSub;
}

export function buildTaskSourceKey(taskId: string): string {
  return `task:${taskId}`;
}

export function buildHabitLogSourceKey(habitId: string, dateKey: string): string {
  return `habit_log:${habitId}:${dateKey}`;
}

export function buildResolutionSourceKey(nodeId: string): string {
  return `resolution_node:${nodeId}`;
}

export function buildModuleUseSourceKey(
  moduleKey: PresenceModuleKey,
  dateKey: string
): string {
  return `module_use:${moduleKey}:${dateKey}`;
}

export function buildMilestoneSourceKey(milestoneId: string): string {
  return `milestone:${milestoneId}`;
}

export function getTodaySaoPauloKey(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

export function toSaoPauloDateKey(isoOrDate?: string | null): string {
  if (!isoOrDate) return getTodaySaoPauloKey();
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return getTodaySaoPauloKey();
  return parsed.toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function computeBestHabitStreakEver(logs: HabitLog[]): number {
  const datesByHabit = new Map<string, Set<string>>();
  for (const log of logs) {
    if (!log.completedDate) continue;
    let set = datesByHabit.get(log.habitId);
    if (!set) {
      set = new Set<string>();
      datesByHabit.set(log.habitId, set);
    }
    set.add(log.completedDate);
  }

  let best = 0;
  for (const dateSet of datesByHabit.values()) {
    const sorted = Array.from(dateSet).sort();
    let run = 0;
    let prev = "";
    for (const dk of sorted) {
      if (prev && shiftDateKey(prev, 1) === dk) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > best) best = run;
      prev = dk;
    }
  }
  return best;
}

export function computeAppStreak(
  events: RewardEvent[],
  todayKey = getTodaySaoPauloKey()
): number {
  const activeDates = new Set<string>();
  for (const ev of events) {
    if (ev.sourceType === "milestone") continue;
    if (ev.occurredDate) activeDates.add(ev.occurredDate);
  }
  if (activeDates.size === 0) return 0;

  const yesterdayKey = shiftDateKey(todayKey, -1);
  let cursor = activeDates.has(todayKey)
    ? todayKey
    : activeDates.has(yesterdayKey)
      ? yesterdayKey
      : "";
  let streak = 0;
  while (cursor && activeDates.has(cursor)) {
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return streak;
}

export function computeBestAppStreakEver(events: RewardEvent[]): number {
  const activeDates = new Set<string>();
  for (const ev of events) {
    if (ev.sourceType === "milestone") continue;
    if (ev.occurredDate) activeDates.add(ev.occurredDate);
  }
  const sorted = Array.from(activeDates).sort();
  let best = 0;
  let run = 0;
  let prev = "";
  for (const dk of sorted) {
    if (prev && shiftDateKey(prev, 1) === dk) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prev = dk;
  }
  return best;
}

export function computeMaxModulesInOneDay(events: RewardEvent[]): number {
  const modulesByDay = new Map<string, Set<string>>();
  for (const ev of events) {
    if (ev.sourceType === "milestone") continue;
    let bucket = "";
    if (ev.sourceType === "task") bucket = "tasks";
    else if (ev.sourceType === "habit") bucket = "habits";
    else if (
      ev.sourceType === "resolution_main" ||
      ev.sourceType === "resolution_sub"
    ) {
      bucket = "resolutions";
    } else if (ev.sourceType === "module_use") {
      bucket = ev.sourceId || ev.sourceKey.split(":")[1] || "other";
    }
    if (!bucket || !ev.occurredDate) continue;
    let set = modulesByDay.get(ev.occurredDate);
    if (!set) {
      set = new Set<string>();
      modulesByDay.set(ev.occurredDate, set);
    }
    set.add(bucket);
  }
  let maxCount = 0;
  for (const set of modulesByDay.values()) {
    if (set.size > maxCount) maxCount = set.size;
  }
  return maxCount;
}

export interface MilestoneDefinition {
  id: string;
  title: string;
  description: string;
  bonusPoints: number;
  evaluate: (ctx: MilestoneMetrics) => { current: number; target: number };
}

export interface MilestoneMetrics {
  completedGoalsTotal: number;
  completedTasks: number;
  completedHighTasks: number;
  completedResolutions: number;
  completedMainResolutions: number;
  completedBoardsCount: number;
  bestHabitStreak: number;
  bestAppStreak: number;
  maxModulesInOneDay: number;
}

export const MILESTONE_DEFINITIONS: MilestoneDefinition[] = [
  {
    id: "first_step",
    title: "Primeiro Passo",
    description: "Concluir sua primeira tarefa, hábito ou resolução.",
    bonusPoints: 25,
    evaluate: (m) => ({ current: m.completedGoalsTotal, target: 1 }),
  },
  {
    id: "habit_streak_7",
    title: "Semana Firme",
    description: "Alcançar 7 dias seguidos em um hábito.",
    bonusPoints: 50,
    evaluate: (m) => ({ current: m.bestHabitStreak, target: 7 }),
  },
  {
    id: "habit_streak_21",
    title: "Ritmo Consolidado",
    description: "Alcançar 21 dias seguidos em um hábito.",
    bonusPoints: 120,
    evaluate: (m) => ({ current: m.bestHabitStreak, target: 21 }),
  },
  {
    id: "tasks_10",
    title: "Dez Entregas",
    description: "Concluir 10 tarefas na sua lista.",
    bonusPoints: 60,
    evaluate: (m) => ({ current: m.completedTasks, target: 10 }),
  },
  {
    id: "tasks_50",
    title: "Cinquenta Entregas",
    description: "Concluir 50 tarefas no total.",
    bonusPoints: 180,
    evaluate: (m) => ({ current: m.completedTasks, target: 50 }),
  },
  {
    id: "first_resolution",
    title: "Marco no Mapa",
    description: "Concluir sua primeira meta ou sub-meta em Resoluções.",
    bonusPoints: 60,
    evaluate: (m) => ({ current: m.completedResolutions, target: 1 }),
  },
  {
    id: "main_resolution",
    title: "Grande Conquista",
    description: "Concluir uma Meta Principal no Mapa de Resoluções.",
    bonusPoints: 150,
    evaluate: (m) => ({ current: m.completedMainResolutions, target: 1 }),
  },
  {
    id: "app_streak_7",
    title: "Presença Semanal",
    description: "Usar e pontuar no Ciro por 7 dias seguidos.",
    bonusPoints: 80,
    evaluate: (m) => ({ current: m.bestAppStreak, target: 7 }),
  },
  {
    id: "explorer_3",
    title: "Vida Integrada",
    description: "Usar 3 módulos diferentes do Ciro no mesmo dia.",
    bonusPoints: 40,
    evaluate: (m) => ({ current: m.maxModulesInOneDay, target: 3 }),
  },
];

export function computeMilestoneMetrics(params: {
  tasks: TaskItem[];
  habitLogs: HabitLog[];
  resolutionBoards: ResolutionBoard[];
  resolutionNodes: ResolutionNode[];
  events: RewardEvent[];
}): MilestoneMetrics {
  const completedTasks = params.tasks.filter((t) => t.status === "done").length;
  const completedHighTasks = params.tasks.filter(
    (t) => t.status === "done" && t.priority === "high"
  ).length;
  const completedResolutions = params.resolutionNodes.filter(
    (n) => n.completed
  ).length;
  const completedMainResolutions = params.resolutionNodes.filter(
    (n) => n.completed && n.kind === "main"
  ).length;

  let completedBoardsCount = 0;
  for (const board of params.resolutionBoards) {
    const boardNodes = params.resolutionNodes.filter(
      (n) => n.boardId === board.id
    );
    if (boardNodes.length > 0 && boardNodes.every((n) => n.completed)) {
      completedBoardsCount += 1;
    }
  }

  const bestHabitStreak = computeBestHabitStreakEver(params.habitLogs);
  const bestAppStreak = computeBestAppStreakEver(params.events);
  const maxModulesInOneDay = computeMaxModulesInOneDay(params.events);

  return {
    completedGoalsTotal:
      completedTasks + params.habitLogs.length + completedResolutions,
    completedTasks,
    completedHighTasks,
    completedResolutions,
    completedMainResolutions,
    completedBoardsCount,
    bestHabitStreak,
    bestAppStreak,
    maxModulesInOneDay,
  };
}

export function evaluateMilestones(
  metrics: MilestoneMetrics,
  existingMilestoneKeys: Set<string>
): RewardMilestoneStatus[] {
  return MILESTONE_DEFINITIONS.map((def) => {
    const { current, target } = def.evaluate(metrics);
    const unlocked =
      existingMilestoneKeys.has(buildMilestoneSourceKey(def.id)) ||
      current >= target;
    return {
      id: def.id,
      title: def.title,
      description: def.description,
      bonusPoints: def.bonusPoints,
      unlocked,
      current: Math.min(target, current),
      target,
    };
  });
}

export function toCosmeticProgressMetrics(
  metrics: MilestoneMetrics
): CosmeticProgressMetrics {
  return {
    completedMainResolutions: metrics.completedMainResolutions,
    completedBoardsCount: metrics.completedBoardsCount,
    bestHabitStreak: metrics.bestHabitStreak,
    completedHighTasks: metrics.completedHighTasks,
    appStreak: metrics.bestAppStreak,
  };
}

export function getCosmeticsEarnedByMilestones(
  metrics: MilestoneMetrics
) {
  return getMilestoneUnlockedCosmeticIds(toCosmeticProgressMetrics(metrics));
}

export function isRewardReadyToRedeem(
  reward: UserReward,
  availablePoints: number,
  completedResolutionNodeIds: Set<string>
): boolean {
  if (reward.archived) return false;
  if (
    reward.linkedResolutionNodeId &&
    completedResolutionNodeIds.has(reward.linkedResolutionNodeId)
  ) {
    return reward.costPoints === 0 || availablePoints >= reward.costPoints;
  }
  if (reward.linkedResolutionNodeId) {
    return false;
  }
  return availablePoints >= reward.costPoints;
}

export function buildRewardsOverview(params: {
  items: UserReward[];
  events: RewardEvent[];
  redemptions: RewardRedemption[];
  unlockedCosmetics: UserCosmetic[];
  equippedCosmetics?: EquippedCosmetics;
  tasks: TaskItem[];
  habitLogs: HabitLog[];
  resolutionBoards: ResolutionBoard[];
  resolutionNodes: ResolutionNode[];
  todayKey?: string;
}): RewardsOverviewPayload {
  const todayKey = params.todayKey ?? getTodaySaoPauloKey();
  const lifetimePoints = params.events.reduce((sum, ev) => sum + ev.points, 0);
  const spentPoints = params.redemptions.reduce(
    (sum, r) => sum + r.pointsSpent,
    0
  );
  const availablePoints = Math.max(0, lifetimePoints - spentPoints);
  const appStreak = computeAppStreak(params.events, todayKey);

  const activeModulesSet = new Set<string>();
  for (const ev of params.events) {
    if (ev.occurredDate !== todayKey || ev.sourceType === "milestone") continue;
    if (ev.sourceType === "task") activeModulesSet.add("Tarefas");
    else if (ev.sourceType === "habit") activeModulesSet.add("Hábitos");
    else if (
      ev.sourceType === "resolution_main" ||
      ev.sourceType === "resolution_sub"
    ) {
      activeModulesSet.add("Resoluções");
    } else if (ev.sourceType === "module_use") {
      const modKey = (ev.sourceId ||
        ev.sourceKey.split(":")[1] ||
        "") as PresenceModuleKey;
      activeModulesSet.add(PRESENCE_MODULE_LABELS[modKey] ?? "Ciro");
    }
  }

  const metrics = computeMilestoneMetrics({
    tasks: params.tasks,
    habitLogs: params.habitLogs,
    resolutionBoards: params.resolutionBoards,
    resolutionNodes: params.resolutionNodes,
    events: params.events,
  });

  const existingMilestoneKeys = new Set(
    params.events
      .filter((e) => e.sourceType === "milestone")
      .map((e) => e.sourceKey)
  );
  const milestones = evaluateMilestones(metrics, existingMilestoneKeys);

  const unlockedSet = new Set(params.unlockedCosmetics.map((u) => u.cosmeticId));
  const cleanEquipped = sanitizeEquippedCosmetics(
    params.equippedCosmetics,
    unlockedSet
  );
  const cosmeticsCatalog = evaluateCosmeticsCatalog(
    toCosmeticProgressMetrics(metrics),
    params.unlockedCosmetics,
    cleanEquipped
  );

  const completedNodeIds = new Set(
    params.resolutionNodes.filter((n) => n.completed).map((n) => n.id)
  );
  const activeItems = params.items.filter((i) => !i.archived);
  const readyRewardsCount = activeItems.filter((item) =>
    isRewardReadyToRedeem(item, availablePoints, completedNodeIds)
  ).length;
  const pinnedItem = activeItems.find((i) => i.pinned) ?? null;

  return {
    items: params.items,
    events: params.events,
    redemptions: params.redemptions,
    unlockedCosmetics: params.unlockedCosmetics,
    cosmeticsCatalog,
    milestones,
    equippedCosmetics: cleanEquipped,
    summary: {
      availablePoints,
      lifetimePoints,
      spentPoints,
      appStreak,
      activeModulesToday: Array.from(activeModulesSet),
      readyRewardsCount,
      pinnedRewardId: pinnedItem?.id ?? null,
      unlockedCosmeticsCount: cosmeticsCatalog.filter((c) => c.unlocked).length,
      totalCosmeticsCount: cosmeticsCatalog.length,
      redemptionsCount: params.redemptions.length,
    },
  };
}
