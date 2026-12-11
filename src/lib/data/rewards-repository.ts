import crypto from "node:crypto";
import type {
  CosmeticId,
  EquippedCosmetics,
  Habit,
  HabitLog,
  ResolutionBoard,
  ResolutionNode,
  RewardCategory,
  RewardEvent,
  RewardRedemption,
  RewardSourceType,
  RewardsOverviewPayload,
  TaskItem,
  UserCosmetic,
  UserReward,
} from "@/types/domain";
import { isSupabaseConfigured, LOCAL_DEMO_USER_ID } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { readLocalStore, updateLocalStore } from "./local-store";
import {
  ANTI_FARM_RULES,
  buildCalendarEventSourceKey,
  buildHabitLogSourceKey,
  buildMilestoneSourceKey,
  buildModuleUseSourceKey,
  buildResolutionSourceKey,
  buildRewardsOverview,
  buildRoutineBlockSourceKey,
  buildRoutineDayBonusSourceKey,
  buildTaskSourceKey,
  computeAwardableTaskPoints,
  computeMilestoneMetrics,
  getCosmeticsEarnedByMilestones,
  getTodaySaoPauloKey,
  isHabitLogEligibleForRewards,
  isResolutionNodeSubstantive,
  isRewardReadyToRedeem,
  isTaskMatureForRewards,
  MILESTONE_DEFINITIONS,
  pointsForResolutionNode,
  pointsForTask,
  PRESENCE_MODULE_LABELS,
  REWARD_POINTS,
  toSaoPauloDateKey,
  type PresenceModuleKey,
} from "@/lib/rewards/engine";
import {
  COSMETIC_BY_ID,
  isCosmeticId,
  sanitizeEquippedCosmetics,
} from "@/lib/rewards/cosmetics";

function isLocalMode(userId: string): boolean {
  return !isSupabaseConfigured() || userId === LOCAL_DEMO_USER_ID;
}

async function getDb() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase client unavailable");
  }
  return supabase;
}

export interface PrefetchedRewardsTables {
  rewardsRes: { data: any[] | null; error: unknown };
  eventsRes: { data: any[] | null; error: unknown };
  redemptionsRes: { data: any[] | null; error: unknown };
  cosmeticsRes: { data: any[] | null; error: unknown };
}

interface ReconcileContext {
  tasks: TaskItem[];
  habits: Habit[];
  habitLogs: HabitLog[];
  resolutionBoards: ResolutionBoard[];
  resolutionNodes: ResolutionNode[];
  equippedCosmetics?: EquippedCosmetics;
  prefetched?: PrefetchedRewardsTables;
}

interface PendingRewardEvent {
  sourceKey: string;
  sourceType: RewardSourceType;
  sourceId?: string | null;
  title: string;
  points: number;
  occurredDate: string;
}

function collectMissingGoalEvents(
  existingEvents: RewardEvent[],
  ctx: ReconcileContext
): PendingRewardEvent[] {
  const existingKeys = new Set(existingEvents.map((e) => e.sourceKey));
  const missing: PendingRewardEvent[] = [];
  const habitNameById = new Map(ctx.habits.map((h) => [h.id, h.name]));

  // Controle de teto diário de pontos de tarefas (100 pts/dia) também no crédito retroativo
  const taskPointsByDay = new Map<string, number>();
  for (const ev of existingEvents) {
    if (ev.sourceType !== "task") continue;
    taskPointsByDay.set(
      ev.occurredDate,
      (taskPointsByDay.get(ev.occurredDate) ?? 0) + ev.points
    );
  }

  for (const task of ctx.tasks) {
    if (task.status !== "done") continue;
    const key = buildTaskSourceKey(task.id);
    if (existingKeys.has(key)) continue;
    if (!isTaskMatureForRewards(task)) continue;

    const dk = toSaoPauloDateKey(task.updatedAt || task.createdAt);
    const used = taskPointsByDay.get(dk) ?? 0;
    const remaining = Math.max(0, ANTI_FARM_RULES.dailyTaskPointsCap - used);
    if (remaining <= 0) continue;

    const pts = Math.min(pointsForTask(task.priority), remaining);
    taskPointsByDay.set(dk, used + pts);
    missing.push({
      sourceKey: key,
      sourceType: "task",
      sourceId: task.id,
      title: `Tarefa: ${task.title}`,
      points: pts,
      occurredDate: dk,
    });
  }

  for (const log of ctx.habitLogs) {
    const key = buildHabitLogSourceKey(log.habitId, log.completedDate);
    if (existingKeys.has(key)) continue;
    if (!isHabitLogEligibleForRewards(log)) continue;
    const hName = habitNameById.get(log.habitId) || "Hábito";
    missing.push({
      sourceKey: key,
      sourceType: "habit",
      sourceId: log.habitId,
      title: `Hábito: ${hName}`,
      points: REWARD_POINTS.habitCheckin,
      occurredDate: log.completedDate,
    });
  }

  for (const node of ctx.resolutionNodes) {
    if (!node.completed) continue;
    const key = buildResolutionSourceKey(node.id);
    if (existingKeys.has(key)) continue;
    if (!isResolutionNodeSubstantive(node, ctx.resolutionNodes).eligible) {
      continue;
    }
    missing.push({
      sourceKey: key,
      sourceType: node.kind === "main" ? "resolution_main" : "resolution_sub",
      sourceId: node.id,
      title:
        node.kind === "main"
          ? `Meta Principal: ${node.title}`
          : `Sub-meta: ${node.title}`,
      points: pointsForResolutionNode(node.kind),
      occurredDate: toSaoPauloDateKey(node.updatedAt || node.createdAt),
    });
  }

  return missing;
}

function collectMissingMilestones(
  existingKeys: Set<string>,
  events: RewardEvent[],
  ctx: ReconcileContext
): {
  missingMilestoneEvents: PendingRewardEvent[];
  missingCosmeticIds: CosmeticId[];
} {
  const todayKey = getTodaySaoPauloKey();
  const metrics = computeMilestoneMetrics({
    tasks: ctx.tasks,
    habitLogs: ctx.habitLogs,
    resolutionBoards: ctx.resolutionBoards,
    resolutionNodes: ctx.resolutionNodes,
    events,
  });

  const missingMilestoneEvents: PendingRewardEvent[] = [];
  for (const def of MILESTONE_DEFINITIONS) {
    const key = buildMilestoneSourceKey(def.id);
    if (existingKeys.has(key)) continue;
    const { current, target } = def.evaluate(metrics);
    if (current >= target) {
      missingMilestoneEvents.push({
        sourceKey: key,
        sourceType: "milestone",
        sourceId: def.id,
        title: `Marco: ${def.title}`,
        points: def.bonusPoints,
        occurredDate: todayKey,
      });
    }
  }

  const missingCosmeticIds = getCosmeticsEarnedByMilestones(metrics);
  return { missingMilestoneEvents, missingCosmeticIds };
}

export async function upsertRewardEvent(
  userId: string,
  event: PendingRewardEvent
): Promise<void> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      if (!store.rewardEvents) store.rewardEvents = [];
      const existing = store.rewardEvents.find(
        (e) => e.sourceKey === event.sourceKey
      );
      if (existing) {
        existing.points = event.points;
        existing.title = event.title;
        return;
      }
      store.rewardEvents.unshift({
        id: crypto.randomUUID(),
        userId,
        sourceKey: event.sourceKey,
        sourceType: event.sourceType,
        sourceId: event.sourceId ?? null,
        title: event.title,
        points: event.points,
        occurredDate: event.occurredDate,
        createdAt: now,
      });
    });
    return;
  }

  try {
    const supabase = await getDb();
    await supabase.from("reward_events").upsert(
      {
        user_id: userId,
        source_key: event.sourceKey,
        source_type: event.sourceType,
        source_id: event.sourceId ?? null,
        title: event.title,
        points: event.points,
        occurred_date: event.occurredDate,
      },
      { onConflict: "user_id,source_key" }
    );
  } catch (err) {
    console.warn("[Ciro Rewards] Falha ao salvar evento de pontos:", err);
  }
}

export async function hasRewardEventBySourceKey(
  userId: string,
  sourceKey: string
): Promise<boolean> {
  if (isLocalMode(userId)) {
    const store = readLocalStore();
    return (store.rewardEvents ?? []).some((e) => e.sourceKey === sourceKey);
  }
  try {
    const supabase = await getDb();
    const { data } = await supabase
      .from("reward_events")
      .select("id")
      .eq("user_id", userId)
      .eq("source_key", sourceKey)
      .maybeSingle();
    return Boolean(data?.id);
  } catch {
    return false;
  }
}

export async function getRewardEventPointsBySourceKey(
  userId: string,
  sourceKey: string
): Promise<number> {
  if (isLocalMode(userId)) {
    const store = readLocalStore();
    const found = (store.rewardEvents ?? []).find(
      (e) => e.sourceKey === sourceKey
    );
    return found?.points ?? 0;
  }
  try {
    const supabase = await getDb();
    const { data } = await supabase
      .from("reward_events")
      .select("points")
      .eq("user_id", userId)
      .eq("source_key", sourceKey)
      .maybeSingle();
    return Number(data?.points ?? 0);
  } catch {
    return 0;
  }
}

export async function syncRoutineBlockRewardEvent(params: {
  userId: string;
  blockId: string;
  blockTitle: string;
  dateKey: string;
  completed: boolean;
  skipBasePointsBecauseLinkedRewardExists: boolean;
}): Promise<number> {
  const key = buildRoutineBlockSourceKey(params.blockId, params.dateKey);
  if (!params.completed) {
    await deleteRewardEventBySourceKey(params.userId, key);
    return 0;
  }

  // Pontuacao base apenas na data atual e sem duplicar com habito/resolucao vinculado
  const todayKey = getTodaySaoPauloKey();
  if (
    params.dateKey !== todayKey ||
    params.skipBasePointsBecauseLinkedRewardExists
  ) {
    await deleteRewardEventBySourceKey(params.userId, key);
    return 0;
  }

  const pts = REWARD_POINTS.routineBlock;
  await upsertRewardEvent(params.userId, {
    sourceKey: key,
    sourceType: "module_use",
    sourceId: "routine",
    title: `Rotina: ${params.blockTitle}`,
    points: pts,
    occurredDate: params.dateKey,
  });
  return pts;
}

export async function maybeAwardRoutineDailyConsistencyBonus(
  userId: string,
  dateKey: string,
  allDayBlocksCompleted: boolean
): Promise<number> {
  if (!allDayBlocksCompleted) return 0;
  const todayKey = getTodaySaoPauloKey();
  if (dateKey !== todayKey) return 0;

  const bonusKey = buildRoutineDayBonusSourceKey(dateKey);
  const alreadyAwarded = await hasRewardEventBySourceKey(userId, bonusKey);
  if (alreadyAwarded) return 0;

  const bonusPts = REWARD_POINTS.routineDayCompleteBonus;
  await upsertRewardEvent(userId, {
    sourceKey: bonusKey,
    sourceType: "milestone",
    sourceId: "routine_day_100",
    title: "Rotina: Dia 100% Concluído",
    points: bonusPts,
    occurredDate: dateKey,
  });
  return bonusPts;
}

export async function deleteRewardEventBySourceKey(
  userId: string,
  sourceKey: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      if (!store.rewardEvents) return;
      store.rewardEvents = store.rewardEvents.filter(
        (e) => e.sourceKey !== sourceKey
      );
    });
    return;
  }

  try {
    const supabase = await getDb();
    await supabase
      .from("reward_events")
      .delete()
      .eq("user_id", userId)
      .eq("source_key", sourceKey);
  } catch (err) {
    console.warn("[Ciro Rewards] Falha ao estornar evento de pontos:", err);
  }
}

export async function syncTaskReward(
  userId: string,
  task: TaskItem
): Promise<void> {
  const key = buildTaskSourceKey(task.id);
  if (task.status !== "done") {
    await deleteRewardEventBySourceKey(userId, key);
    return;
  }

  const dateKey = toSaoPauloDateKey(task.updatedAt || task.createdAt);
  let dayEvents: RewardEvent[] = [];

  if (isLocalMode(userId)) {
    const store = readLocalStore();
    dayEvents = (store.rewardEvents ?? []).filter(
      (e) => e.sourceType === "task" && e.occurredDate === dateKey
    );
  } else {
    try {
      const supabase = await getDb();
      const { data } = await supabase
        .from("reward_events")
        .select("*")
        .eq("user_id", userId)
        .eq("source_type", "task")
        .eq("occurred_date", dateKey);
      dayEvents = (data ?? []).map((e) => ({
        id: e.id,
        userId: e.user_id,
        sourceKey: e.source_key,
        sourceType: "task" as const,
        sourceId: e.source_id ?? null,
        title: e.title,
        points: Number(e.points ?? 0),
        occurredDate: e.occurred_date,
        createdAt: e.created_at,
      }));
    } catch {
      dayEvents = [];
    }
  }

  const award = computeAwardableTaskPoints(task, dayEvents, dateKey);
  if (award.points <= 0) {
    await deleteRewardEventBySourceKey(userId, key);
    return;
  }

  await upsertRewardEvent(userId, {
    sourceKey: key,
    sourceType: "task",
    sourceId: task.id,
    title:
      task.isRoutineBreaker && award.doubled
        ? `Quebra de Rotina: ${task.title}`
        : `Tarefa: ${task.title}`,
    points: award.points,
    occurredDate: dateKey,
  });
}

export async function syncTaskOccurrenceReward(params: {
  userId: string;
  task: TaskItem;
  dateKey: string;
  status: TaskItem["status"];
}): Promise<number> {
  const key = `task_occ:${params.task.id}:${params.dateKey}`;
  if (params.status !== "done") {
    await deleteRewardEventBySourceKey(params.userId, key);
    return 0;
  }

  const todayKey = getTodaySaoPauloKey();
  if (params.dateKey !== todayKey) {
    await deleteRewardEventBySourceKey(params.userId, key);
    return 0;
  }

  let dayEvents: RewardEvent[] = [];
  if (isLocalMode(params.userId)) {
    const store = readLocalStore();
    dayEvents = (store.rewardEvents ?? []).filter(
      (e) => e.sourceType === "task" && e.occurredDate === params.dateKey
    );
  } else {
    try {
      const supabase = await getDb();
      const { data } = await supabase
        .from("reward_events")
        .select("*")
        .eq("user_id", params.userId)
        .eq("source_type", "task")
        .eq("occurred_date", params.dateKey);
      dayEvents = (data ?? []).map((e) => ({
        id: e.id,
        userId: e.user_id,
        sourceKey: e.source_key,
        sourceType: "task" as const,
        sourceId: e.source_id ?? null,
        title: e.title,
        points: Number(e.points ?? 0),
        occurredDate: e.occurred_date,
        createdAt: e.created_at,
      }));
    } catch {
      dayEvents = [];
    }
  }

  const award = computeAwardableTaskPoints(
    params.task,
    dayEvents,
    params.dateKey
  );
  if (award.points <= 0) {
    await deleteRewardEventBySourceKey(params.userId, key);
    return 0;
  }

  await upsertRewardEvent(params.userId, {
    sourceKey: key,
    sourceType: "task",
    sourceId: params.task.id,
    title:
      params.task.isRoutineBreaker && award.doubled
        ? `Quebra de Rotina: ${params.task.title}`
        : `Tarefa: ${params.task.title}`,
    points: award.points,
    occurredDate: params.dateKey,
  });
  return award.points;
}

export async function syncCalendarEventReward(params: {
  userId: string;
  eventId: string;
  title: string;
  eventDate: string;
  completed: boolean;
}): Promise<number> {
  const key = buildCalendarEventSourceKey(params.eventId);
  if (!params.completed) {
    await deleteRewardEventBySourceKey(params.userId, key);
    return 0;
  }
  const todayKey = getTodaySaoPauloKey();
  if (params.eventDate !== todayKey) {
    await deleteRewardEventBySourceKey(params.userId, key);
    return 0;
  }
  const pts = REWARD_POINTS.routineBlock;
  await upsertRewardEvent(params.userId, {
    sourceKey: key,
    sourceType: "module_use",
    sourceId: "routine",
    title: `Evento: ${params.title}`,
    points: pts,
    occurredDate: params.eventDate,
  });
  return pts;
}

export async function syncHabitLogReward(
  userId: string,
  habitId: string,
  habitName: string,
  dateKey: string,
  completed: boolean
): Promise<void> {
  const key = buildHabitLogSourceKey(habitId, dateKey);
  if (!completed) {
    await deleteRewardEventBySourceKey(userId, key);
    return;
  }
  const eligible = isHabitLogEligibleForRewards({
    completedDate: dateKey,
    createdAt: new Date().toISOString(),
  });
  if (!eligible) {
    return;
  }
  await upsertRewardEvent(userId, {
    sourceKey: key,
    sourceType: "habit",
    sourceId: habitId,
    title: `Hábito: ${habitName || "Check-in"}`,
    points: REWARD_POINTS.habitCheckin,
    occurredDate: dateKey,
  });
}

export async function syncResolutionNodeReward(
  userId: string,
  node: ResolutionNode
): Promise<void> {
  const key = buildResolutionSourceKey(node.id);
  if (!node.completed) {
    await deleteRewardEventBySourceKey(userId, key);
    return;
  }

  let boardNodes: ResolutionNode[] = [node];
  if (node.kind === "main") {
    if (isLocalMode(userId)) {
      const store = readLocalStore();
      boardNodes = (store.resolutionNodes ?? []).filter(
        (n) => n.boardId === node.boardId
      );
    } else {
      try {
        const supabase = await getDb();
        const { data } = await supabase
          .from("resolution_nodes")
          .select("*")
          .eq("user_id", userId)
          .eq("board_id", node.boardId);
        boardNodes = (data ?? []).map((n) => ({
          id: n.id,
          userId: n.user_id,
          boardId: n.board_id,
          title: n.title,
          notes: n.notes ?? "",
          kind: n.kind === "sub" ? "sub" : "main",
          category: n.category ?? "Pessoal",
          color: n.color ?? "emerald",
          x: Number(n.x ?? 200),
          y: Number(n.y ?? 160),
          width: Number(n.width ?? 260),
          height: Number(n.height ?? 140),
          completed: Boolean(n.completed),
          createdAt: n.created_at,
          updatedAt: n.updated_at,
        }));
      } catch {
        boardNodes = [node];
      }
    }
    if (!isResolutionNodeSubstantive(node, boardNodes).eligible) {
      await deleteRewardEventBySourceKey(userId, key);
      return;
    }
  }

  await upsertRewardEvent(userId, {
    sourceKey: key,
    sourceType: node.kind === "main" ? "resolution_main" : "resolution_sub",
    sourceId: node.id,
    title:
      node.kind === "main"
        ? `Meta Principal: ${node.title}`
        : `Sub-meta: ${node.title}`,
    points: pointsForResolutionNode(node.kind),
    occurredDate: toSaoPauloDateKey(node.updatedAt || node.createdAt),
  });
}

export async function recordModulePresenceBonus(
  userId: string,
  moduleKey: PresenceModuleKey,
  dateKey = getTodaySaoPauloKey()
): Promise<void> {
  const key = buildModuleUseSourceKey(moduleKey, dateKey);
  await upsertRewardEvent(userId, {
    sourceKey: key,
    sourceType: "module_use",
    sourceId: moduleKey,
    title: `Presença diária: ${PRESENCE_MODULE_LABELS[moduleKey]}`,
    points: REWARD_POINTS.moduleUse,
    occurredDate: dateKey,
  });
}

export async function getRewardsOverviewFromContext(
  userId: string,
  ctx: ReconcileContext
): Promise<RewardsOverviewPayload> {
  if (isLocalMode(userId)) {
    const updated = await updateLocalStore((store) => {
      if (!store.userRewards) store.userRewards = [];
      if (!store.rewardEvents) store.rewardEvents = [];
      if (!store.rewardRedemptions) store.rewardRedemptions = [];
      if (!store.userCosmetics) store.userCosmetics = [];

      const now = new Date().toISOString();
      const existingKeys = new Set(store.rewardEvents.map((e) => e.sourceKey));
      const missingGoals = collectMissingGoalEvents(store.rewardEvents, ctx);
      for (const ev of missingGoals) {
        existingKeys.add(ev.sourceKey);
        store.rewardEvents.unshift({
          id: crypto.randomUUID(),
          userId,
          sourceKey: ev.sourceKey,
          sourceType: ev.sourceType,
          sourceId: ev.sourceId ?? null,
          title: ev.title,
          points: ev.points,
          occurredDate: ev.occurredDate,
          createdAt: now,
        });
      }

      const { missingMilestoneEvents, missingCosmeticIds } =
        collectMissingMilestones(existingKeys, store.rewardEvents, ctx);
      for (const ev of missingMilestoneEvents) {
        existingKeys.add(ev.sourceKey);
        store.rewardEvents.unshift({
          id: crypto.randomUUID(),
          userId,
          sourceKey: ev.sourceKey,
          sourceType: ev.sourceType,
          sourceId: ev.sourceId ?? null,
          title: ev.title,
          points: ev.points,
          occurredDate: ev.occurredDate,
          createdAt: now,
        });
      }

      const existingCosmeticIds = new Set(
        store.userCosmetics.map((c) => c.cosmeticId)
      );
      for (const cid of missingCosmeticIds) {
        if (existingCosmeticIds.has(cid)) continue;
        existingCosmeticIds.add(cid);
        store.userCosmetics.unshift({
          id: crypto.randomUUID(),
          userId,
          cosmeticId: cid,
          unlockedVia: "milestone",
          pointsSpent: 0,
          unlockedAt: now,
        });
      }

      return {
        items: [...store.userRewards].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        ),
        events: [...store.rewardEvents].sort((a, b) =>
          b.occurredDate.localeCompare(a.occurredDate) ||
          b.createdAt.localeCompare(a.createdAt)
        ),
        redemptions: [...store.rewardRedemptions].sort((a, b) =>
          b.redeemedAt.localeCompare(a.redeemedAt)
        ),
        unlockedCosmetics: [...store.userCosmetics],
        equippedCosmetics: store.profile.equippedCosmetics ?? {},
      };
    });

    return buildRewardsOverview({
      items: updated.items,
      events: updated.events,
      redemptions: updated.redemptions,
      unlockedCosmetics: updated.unlockedCosmetics,
      equippedCosmetics: updated.equippedCosmetics,
      tasks: ctx.tasks,
      habitLogs: ctx.habitLogs,
      resolutionBoards: ctx.resolutionBoards,
      resolutionNodes: ctx.resolutionNodes,
    });
  }

  const supabase = await getDb();
  const [rewardsRes, eventsRes, redemptionsRes, cosmeticsRes] = ctx.prefetched
    ? [
        ctx.prefetched.rewardsRes,
        ctx.prefetched.eventsRes,
        ctx.prefetched.redemptionsRes,
        ctx.prefetched.cosmeticsRes,
      ]
    : await Promise.all([
        supabase
          .from("user_rewards")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("reward_events")
          .select("*")
          .eq("user_id", userId)
          .order("occurred_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(800),
        supabase
          .from("reward_redemptions")
          .select("*")
          .eq("user_id", userId)
          .order("redeemed_at", { ascending: false })
          .limit(200),
        supabase
          .from("user_cosmetics")
          .select("*")
          .eq("user_id", userId)
          .order("unlocked_at", { ascending: false }),
      ]);

  const tablesReady =
    !rewardsRes.error &&
    !eventsRes.error &&
    !redemptionsRes.error &&
    !cosmeticsRes.error;

  const items: UserReward[] = (rewardsRes.error ? [] : rewardsRes.data ?? []).map(
    (r) => ({
      id: r.id,
      userId: r.user_id,
      title: r.title,
      description: r.description ?? "",
      costPoints: Number(r.cost_points ?? 0),
      repeatable: Boolean(r.repeatable),
      pinned: Boolean(r.pinned),
      linkedResolutionNodeId: r.linked_resolution_node_id ?? null,
      category: (r.category as RewardCategory) ?? "geral",
      archived: Boolean(r.archived),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })
  );

  const events: RewardEvent[] = (eventsRes.error ? [] : eventsRes.data ?? []).map(
    (e) => ({
      id: e.id,
      userId: e.user_id,
      sourceKey: e.source_key,
      sourceType: e.source_type as RewardSourceType,
      sourceId: e.source_id ?? null,
      title: e.title,
      points: Number(e.points ?? 0),
      occurredDate: e.occurred_date,
      createdAt: e.created_at,
    })
  );

  const redemptions: RewardRedemption[] = (
    redemptionsRes.error ? [] : redemptionsRes.data ?? []
  ).map((r) => ({
    id: r.id,
    userId: r.user_id,
    rewardId: r.reward_id ?? null,
    rewardTitle: r.reward_title,
    pointsSpent: Number(r.points_spent ?? 0),
    linkedResolutionTitle: r.linked_resolution_title ?? null,
    redeemedAt: r.redeemed_at,
  }));

  const unlockedCosmetics: UserCosmetic[] = (
    cosmeticsRes.error ? [] : cosmeticsRes.data ?? []
  )
    .filter((c) => isCosmeticId(c.cosmetic_id))
    .map((c) => ({
      id: c.id,
      userId: c.user_id,
      cosmeticId: c.cosmetic_id as CosmeticId,
      unlockedVia: c.unlocked_via === "points" ? "points" : "milestone",
      pointsSpent: Number(c.points_spent ?? 0),
      unlockedAt: c.unlocked_at,
    }));

  // Reconciliação retroativa idempotente (garante crédito total do histórico elegível)
  const existingKeys = new Set(events.map((e) => e.sourceKey));
  const missingGoals = collectMissingGoalEvents(events, ctx);
  const nowIso = new Date().toISOString();

  if (missingGoals.length > 0) {
    for (const ev of missingGoals) {
      existingKeys.add(ev.sourceKey);
      events.unshift({
        id: crypto.randomUUID(),
        userId,
        sourceKey: ev.sourceKey,
        sourceType: ev.sourceType,
        sourceId: ev.sourceId ?? null,
        title: ev.title,
        points: ev.points,
        occurredDate: ev.occurredDate,
        createdAt: nowIso,
      });
    }
    if (tablesReady) {
      await supabase.from("reward_events").upsert(
        missingGoals.map((ev) => ({
          user_id: userId,
          source_key: ev.sourceKey,
          source_type: ev.sourceType,
          source_id: ev.sourceId ?? null,
          title: ev.title,
          points: ev.points,
          occurred_date: ev.occurredDate,
        })),
        { onConflict: "user_id,source_key", ignoreDuplicates: true }
      );
    }
  }

  const { missingMilestoneEvents, missingCosmeticIds } =
    collectMissingMilestones(existingKeys, events, ctx);

  if (missingMilestoneEvents.length > 0) {
    for (const ev of missingMilestoneEvents) {
      existingKeys.add(ev.sourceKey);
      events.unshift({
        id: crypto.randomUUID(),
        userId,
        sourceKey: ev.sourceKey,
        sourceType: ev.sourceType,
        sourceId: ev.sourceId ?? null,
        title: ev.title,
        points: ev.points,
        occurredDate: ev.occurredDate,
        createdAt: nowIso,
      });
    }
    if (tablesReady) {
      await supabase.from("reward_events").upsert(
        missingMilestoneEvents.map((ev) => ({
          user_id: userId,
          source_key: ev.sourceKey,
          source_type: ev.sourceType,
          source_id: ev.sourceId ?? null,
          title: ev.title,
          points: ev.points,
          occurred_date: ev.occurredDate,
        })),
        { onConflict: "user_id,source_key", ignoreDuplicates: true }
      );
    }
  }

  const existingCosmeticSet = new Set(
    unlockedCosmetics.map((c) => c.cosmeticId)
  );
  const newCosmeticRows: CosmeticId[] = [];
  for (const cid of missingCosmeticIds) {
    if (existingCosmeticSet.has(cid)) continue;
    existingCosmeticSet.add(cid);
    newCosmeticRows.push(cid);
    unlockedCosmetics.unshift({
      id: crypto.randomUUID(),
      userId,
      cosmeticId: cid,
      unlockedVia: "milestone",
      pointsSpent: 0,
      unlockedAt: nowIso,
    });
  }

  if (newCosmeticRows.length > 0 && tablesReady) {
    await supabase.from("user_cosmetics").upsert(
      newCosmeticRows.map((cid) => ({
        user_id: userId,
        cosmetic_id: cid,
        unlocked_via: "milestone",
        points_spent: 0,
      })),
      { onConflict: "user_id,cosmetic_id", ignoreDuplicates: true }
    );
  }

  events.sort(
    (a, b) =>
      b.occurredDate.localeCompare(a.occurredDate) ||
      b.createdAt.localeCompare(a.createdAt)
  );

  return buildRewardsOverview({
    items,
    events,
    redemptions,
    unlockedCosmetics,
    equippedCosmetics: ctx.equippedCosmetics ?? {},
    tasks: ctx.tasks,
    habitLogs: ctx.habitLogs,
    resolutionBoards: ctx.resolutionBoards,
    resolutionNodes: ctx.resolutionNodes,
  });
}

export async function getRewardsOverviewStandalone(
  userId: string
): Promise<RewardsOverviewPayload> {
  if (isLocalMode(userId)) {
    const store = readLocalStore();
    return getRewardsOverviewFromContext(userId, {
      tasks: store.tasks,
      habits: store.habits,
      habitLogs: store.habitLogs,
      resolutionBoards: store.resolutionBoards ?? [],
      resolutionNodes: store.resolutionNodes ?? [],
      equippedCosmetics: store.profile.equippedCosmetics ?? {},
    });
  }

  const supabase = await getDb();
  const [profileRes, tasksRes, habitsRes, habitLogsRes, boardsRes, nodesRes] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("ciro_equipped_cosmetics")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase.from("tasks").select("*").eq("user_id", userId),
      supabase.from("habits").select("*").eq("user_id", userId),
      supabase.from("habit_logs").select("*").eq("user_id", userId),
      supabase.from("resolution_boards").select("*").eq("user_id", userId),
      supabase.from("resolution_nodes").select("*").eq("user_id", userId),
    ]);

  const tasks: TaskItem[] = (tasksRes.data ?? []).map((t) => ({
    id: t.id,
    userId: t.user_id,
    title: t.title,
    description: t.description ?? "",
    status: t.status,
    priority: t.priority,
    dueDate: t.due_date,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
  }));
  const habits: Habit[] = (habitsRes.data ?? []).map((h) => ({
    id: h.id,
    userId: h.user_id,
    name: h.name,
    icon: h.icon,
    color: h.color,
    frequency: h.frequency,
    createdAt: h.created_at,
  }));
  const habitLogs: HabitLog[] = (habitLogsRes.data ?? []).map((l) => ({
    id: l.id,
    userId: l.user_id,
    habitId: l.habit_id,
    completedDate: l.completed_date,
    createdAt: l.created_at,
  }));
  const resolutionBoards: ResolutionBoard[] = (
    boardsRes.error ? [] : boardsRes.data ?? []
  ).map((b) => ({
    id: b.id,
    userId: b.user_id,
    title: b.title,
    description: b.description ?? "",
    createdAt: b.created_at,
  }));
  const resolutionNodes: ResolutionNode[] = (
    nodesRes.error ? [] : nodesRes.data ?? []
  ).map((n) => ({
    id: n.id,
    userId: n.user_id,
    boardId: n.board_id,
    title: n.title,
    notes: n.notes ?? "",
    kind: n.kind === "sub" ? "sub" : "main",
    category: n.category ?? "Pessoal",
    color: n.color ?? "emerald",
    x: Number(n.x ?? 200),
    y: Number(n.y ?? 160),
    width: Number(n.width ?? 260),
    height: Number(n.height ?? 140),
    completed: Boolean(n.completed),
    createdAt: n.created_at,
    updatedAt: n.updated_at,
  }));

  const rawEquipped =
    profileRes.data &&
    typeof profileRes.data.ciro_equipped_cosmetics === "object"
      ? (profileRes.data.ciro_equipped_cosmetics as EquippedCosmetics)
      : {};

  return getRewardsOverviewFromContext(userId, {
    tasks,
    habits,
    habitLogs,
    resolutionBoards,
    resolutionNodes,
    equippedCosmetics: rawEquipped,
  });
}

export async function createUserReward(
  userId: string,
  input: {
    title: string;
    description?: string;
    costPoints: number;
    repeatable?: boolean;
    pinned?: boolean;
    linkedResolutionNodeId?: string | null;
    category?: RewardCategory;
  }
): Promise<UserReward> {
  const now = new Date().toISOString();
  const costPoints = Math.max(0, Math.round(input.costPoints));
  const repeatable = input.repeatable ?? true;
  const pinned = Boolean(input.pinned);
  const linkedResolutionNodeId = input.linkedResolutionNodeId || null;
  const category: RewardCategory = input.category ?? "geral";

  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      if (!store.userRewards) store.userRewards = [];
      if (pinned) {
        for (const item of store.userRewards) item.pinned = false;
      }
      const reward: UserReward = {
        id: crypto.randomUUID(),
        userId,
        title: input.title.trim().slice(0, 120),
        description: (input.description ?? "").trim().slice(0, 400),
        costPoints,
        repeatable,
        pinned,
        linkedResolutionNodeId,
        category,
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      store.userRewards.unshift(reward);
      return reward;
    });
  }

  const supabase = await getDb();
  if (pinned) {
    await supabase
      .from("user_rewards")
      .update({ pinned: false, updated_at: now })
      .eq("user_id", userId)
      .eq("pinned", true);
  }

  const { data, error } = await supabase
    .from("user_rewards")
    .insert({
      user_id: userId,
      title: input.title.trim().slice(0, 120),
      description: (input.description ?? "").trim().slice(0, 400),
      cost_points: costPoints,
      repeatable,
      pinned,
      linked_resolution_node_id: linkedResolutionNodeId,
      category,
      archived: false,
    })
    .select("*")
    .single();
  if (error) throw error;

  return {
    id: data.id,
    userId: data.user_id,
    title: data.title,
    description: data.description ?? "",
    costPoints: Number(data.cost_points ?? 0),
    repeatable: Boolean(data.repeatable),
    pinned: Boolean(data.pinned),
    linkedResolutionNodeId: data.linked_resolution_node_id ?? null,
    category: (data.category as RewardCategory) ?? "geral",
    archived: Boolean(data.archived),
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function updateUserReward(
  userId: string,
  id: string,
  patch: Partial<{
    title: string;
    description: string;
    costPoints: number;
    repeatable: boolean;
    pinned: boolean;
    linkedResolutionNodeId: string | null;
    category: RewardCategory;
    archived: boolean;
  }>
): Promise<UserReward | null> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      if (!store.userRewards) store.userRewards = [];
      const target = store.userRewards.find((r) => r.id === id);
      if (!target) return null;
      if (patch.pinned === true) {
        for (const r of store.userRewards) r.pinned = false;
      }
      if (patch.title !== undefined) target.title = patch.title.trim().slice(0, 120);
      if (patch.description !== undefined)
        target.description = patch.description.trim().slice(0, 400);
      if (patch.costPoints !== undefined)
        target.costPoints = Math.max(0, Math.round(patch.costPoints));
      if (patch.repeatable !== undefined) target.repeatable = patch.repeatable;
      if (patch.pinned !== undefined) target.pinned = patch.pinned;
      if (patch.linkedResolutionNodeId !== undefined)
        target.linkedResolutionNodeId = patch.linkedResolutionNodeId;
      if (patch.category !== undefined) target.category = patch.category;
      if (patch.archived !== undefined) target.archived = patch.archived;
      target.updatedAt = now;
      return target;
    });
  }

  const supabase = await getDb();
  if (patch.pinned === true) {
    await supabase
      .from("user_rewards")
      .update({ pinned: false, updated_at: now })
      .eq("user_id", userId)
      .eq("pinned", true);
  }

  const payload: Record<string, unknown> = { updated_at: now };
  if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 120);
  if (patch.description !== undefined)
    payload.description = patch.description.trim().slice(0, 400);
  if (patch.costPoints !== undefined)
    payload.cost_points = Math.max(0, Math.round(patch.costPoints));
  if (patch.repeatable !== undefined) payload.repeatable = patch.repeatable;
  if (patch.pinned !== undefined) payload.pinned = patch.pinned;
  if (patch.linkedResolutionNodeId !== undefined)
    payload.linked_resolution_node_id = patch.linkedResolutionNodeId;
  if (patch.category !== undefined) payload.category = patch.category;
  if (patch.archived !== undefined) payload.archived = patch.archived;

  const { data, error } = await supabase
    .from("user_rewards")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error || !data) return null;

  return {
    id: data.id,
    userId: data.user_id,
    title: data.title,
    description: data.description ?? "",
    costPoints: Number(data.cost_points ?? 0),
    repeatable: Boolean(data.repeatable),
    pinned: Boolean(data.pinned),
    linkedResolutionNodeId: data.linked_resolution_node_id ?? null,
    category: (data.category as RewardCategory) ?? "geral",
    archived: Boolean(data.archived),
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function deleteUserReward(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      if (!store.userRewards) return;
      store.userRewards = store.userRewards.filter((r) => r.id !== id);
    });
    return;
  }
  const supabase = await getDb();
  await supabase
    .from("user_rewards")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
}

export async function redeemUserReward(
  userId: string,
  rewardId: string
): Promise<{
  ok: boolean;
  error?: string;
  redemption?: RewardRedemption;
  rewards?: RewardsOverviewPayload;
}> {
  const overview = await getRewardsOverviewStandalone(userId);
  const reward = overview.items.find((r) => r.id === rewardId);
  if (!reward) return { ok: false, error: "Recompensa não encontrada." };
  if (reward.archived)
    return { ok: false, error: "Esta recompensa já foi resgatada." };

  let linkedResolutionTitle: string | null = null;
  const completedNodeIds = new Set<string>();

  if (isLocalMode(userId)) {
    const store = readLocalStore();
    for (const n of store.resolutionNodes ?? []) {
      if (n.completed) completedNodeIds.add(n.id);
      if (n.id === reward.linkedResolutionNodeId) linkedResolutionTitle = n.title;
    }
  } else {
    const supabase = await getDb();
    const { data: nodes } = await supabase
      .from("resolution_nodes")
      .select("id, title, completed")
      .eq("user_id", userId);
    for (const n of nodes ?? []) {
      if (n.completed) completedNodeIds.add(n.id);
      if (n.id === reward.linkedResolutionNodeId) linkedResolutionTitle = n.title;
    }
  }

  if (
    !isRewardReadyToRedeem(
      reward,
      overview.summary.availablePoints,
      completedNodeIds
    )
  ) {
    if (
      reward.linkedResolutionNodeId &&
      !completedNodeIds.has(reward.linkedResolutionNodeId)
    ) {
      return {
        ok: false,
        error: "Conclua a resolução vinculada para liberar esta recompensa.",
      };
    }
    const missing = Math.max(
      0,
      reward.costPoints - overview.summary.availablePoints
    );
    return {
      ok: false,
      error: `Faltam ${missing} pts para resgatar esta recompensa.`,
    };
  }

  const now = new Date().toISOString();
  let redemption: RewardRedemption;

  if (isLocalMode(userId)) {
    redemption = await updateLocalStore((store) => {
      if (!store.rewardRedemptions) store.rewardRedemptions = [];
      const rec: RewardRedemption = {
        id: crypto.randomUUID(),
        userId,
        rewardId: reward.id,
        rewardTitle: reward.title,
        pointsSpent: reward.costPoints,
        linkedResolutionTitle,
        redeemedAt: now,
      };
      store.rewardRedemptions.unshift(rec);
      if (!reward.repeatable) {
        const target = store.userRewards.find((r) => r.id === reward.id);
        if (target) {
          target.archived = true;
          target.pinned = false;
          target.updatedAt = now;
        }
      }
      return rec;
    });
  } else {
    const supabase = await getDb();
    const { data, error } = await supabase
      .from("reward_redemptions")
      .insert({
        user_id: userId,
        reward_id: reward.id,
        reward_title: reward.title,
        points_spent: reward.costPoints,
        linked_resolution_title: linkedResolutionTitle,
      })
      .select("*")
      .single();
    if (error) throw error;

    if (!reward.repeatable) {
      await supabase
        .from("user_rewards")
        .update({ archived: true, pinned: false, updated_at: now })
        .eq("id", reward.id)
        .eq("user_id", userId);
    }

    redemption = {
      id: data.id,
      userId: data.user_id,
      rewardId: data.reward_id ?? null,
      rewardTitle: data.reward_title,
      pointsSpent: Number(data.points_spent ?? 0),
      linkedResolutionTitle: data.linked_resolution_title ?? null,
      redeemedAt: data.redeemed_at,
    };
  }

  const nextOverview = await getRewardsOverviewStandalone(userId);
  return { ok: true, redemption, rewards: nextOverview };
}

export async function purchaseRareCosmetic(
  userId: string,
  cosmeticId: CosmeticId
): Promise<{
  ok: boolean;
  error?: string;
  rewards?: RewardsOverviewPayload;
}> {
  const def = COSMETIC_BY_ID.get(cosmeticId);
  if (!def) return { ok: false, error: "Cosmético inválido." };
  if (def.unlockType !== "points" || !def.costPoints) {
    return {
      ok: false,
      error: "Este cosmético é conquistado exclusivamente por metas de grande importância.",
    };
  }

  const overview = await getRewardsOverviewStandalone(userId);
  const already = overview.unlockedCosmetics.some(
    (c) => c.cosmeticId === cosmeticId
  );
  if (already) {
    return { ok: false, error: "Você já desbloqueou este cosmético." };
  }

  if (overview.summary.availablePoints < def.costPoints) {
    const missing = def.costPoints - overview.summary.availablePoints;
    return {
      ok: false,
      error: `Faltam ${missing} pts para resgatar ${def.name}.`,
    };
  }

  const now = new Date().toISOString();
  const nextEquipped: EquippedCosmetics = {
    ...overview.equippedCosmetics,
    [def.slot]: cosmeticId,
  };

  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      if (!store.userCosmetics) store.userCosmetics = [];
      if (!store.rewardRedemptions) store.rewardRedemptions = [];
      store.userCosmetics.unshift({
        id: crypto.randomUUID(),
        userId,
        cosmeticId,
        unlockedVia: "points",
        pointsSpent: def.costPoints!,
        unlockedAt: now,
      });
      store.rewardRedemptions.unshift({
        id: crypto.randomUUID(),
        userId,
        rewardId: null,
        rewardTitle: `Cosmético do Ciro: ${def.name}`,
        pointsSpent: def.costPoints!,
        linkedResolutionTitle: null,
        redeemedAt: now,
      });
      store.profile.equippedCosmetics = nextEquipped;
    });
  } else {
    const supabase = await getDb();
    const { error: cosErr } = await supabase.from("user_cosmetics").insert({
      user_id: userId,
      cosmetic_id: cosmeticId,
      unlocked_via: "points",
      points_spent: def.costPoints,
    });
    if (cosErr) throw cosErr;

    await supabase.from("reward_redemptions").insert({
      user_id: userId,
      reward_id: null,
      reward_title: `Cosmético do Ciro: ${def.name}`,
      points_spent: def.costPoints,
      linked_resolution_title: null,
    });

    await supabase
      .from("profiles")
      .upsert(
        {
          user_id: userId,
          ciro_equipped_cosmetics: nextEquipped,
          updated_at: now,
        },
        { onConflict: "user_id" }
      );
  }

  const nextOverview = await getRewardsOverviewStandalone(userId);
  return { ok: true, rewards: nextOverview };
}

export async function equipUserCosmetics(
  userId: string,
  patch: EquippedCosmetics
): Promise<{
  ok: boolean;
  equippedCosmetics: EquippedCosmetics;
  rewards: RewardsOverviewPayload;
}> {
  const overview = await getRewardsOverviewStandalone(userId);
  const unlockedSet = new Set(
    overview.unlockedCosmetics.map((c) => c.cosmeticId)
  );
  const merged = {
    ...overview.equippedCosmetics,
    ...patch,
  };
  const sanitized = sanitizeEquippedCosmetics(merged, unlockedSet);
  const now = new Date().toISOString();

  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.profile.equippedCosmetics = sanitized;
    });
  } else {
    const supabase = await getDb();
    await supabase
      .from("profiles")
      .upsert(
        {
          user_id: userId,
          ciro_equipped_cosmetics: sanitized,
          updated_at: now,
        },
        { onConflict: "user_id" }
      );
  }

  const nextOverview = await getRewardsOverviewStandalone(userId);
  return {
    ok: true,
    equippedCosmetics: sanitized,
    rewards: nextOverview,
  };
}
