import crypto from "node:crypto";
import type {
  AiTone,
  AppStatus,
  BillPayment,
  CardInvoice,
  ChatMessage,
  CreditCard,
  EquippedCosmetics,
  FinanceScope,
  FocusModule,
  Habit,
  HabitLog,
  HabitWithStats,
  JournalEntry,
  JournalEntryType,
  MealEntry,
  MealFoodItem,
  MealType,
  OverviewPayload,
  ReminderItem,
  ReminderRecurrence,
  ResolutionBoard,
  ResolutionEdge,
  ResolutionNode,
  SavingsGoal,
  Subscription,
  TaskItem,
  TaskPriority,
  TaskStatus,
  ToolActionCard,
  Transaction,
  TransactionType,
  UserProfile,
  WeeklySummary,
  WeeklySummaryMetrics,
} from "@/types/domain";
import {
  isGeminiConfigured,
  isSupabaseConfigured,
  LOCAL_DEMO_USER_ID,
} from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { readLocalStore, updateLocalStore } from "./local-store";
import {
  createUserReward,
  deleteUserReward,
  equipUserCosmetics,
  getRewardsOverviewFromContext,
  getRewardsOverviewStandalone,
  purchaseRareCosmetic,
  recordModulePresenceBonus,
  redeemUserReward,
  syncHabitLogReward,
  syncResolutionNodeReward,
  syncTaskReward,
  updateUserReward,
} from "./rewards-repository";

export {
  createUserReward,
  deleteUserReward,
  equipUserCosmetics,
  getRewardsOverviewStandalone,
  purchaseRareCosmetic,
  redeemUserReward,
  updateUserReward,
};

function todayDateKey(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function computeHabitStats(
  habits: Habit[],
  logs: HabitLog[]
): HabitWithStats[] {
  const today = todayDateKey();
  const yesterday = shiftDateKey(today, -1);

  return habits.map((habit) => {
    const dates = Array.from(
      new Set(
        logs
          .filter((l) => l.habitId === habit.id)
          .map((l) => l.completedDate)
      )
    ).sort();
    const dateSet = new Set(dates);
    const completedToday = dateSet.has(today);

    let streak = 0;
    let cursor = completedToday ? today : dateSet.has(yesterday) ? yesterday : "";
    while (cursor && dateSet.has(cursor)) {
      streak += 1;
      cursor = shiftDateKey(cursor, -1);
    }

    return {
      ...habit,
      streak,
      completedToday,
      completedDates: dates,
    };
  });
}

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

export async function getPromptContext(
  userId: string
): Promise<{ profile: UserProfile; habits: HabitWithStats[] }> {
  if (isLocalMode(userId)) {
    const store = readLocalStore();
    return {
      profile: store.profile,
      habits: computeHabitStats(store.habits, store.habitLogs),
    };
  }

  const supabase = await getDb();
  const [profileRes, habitsRes, habitLogsRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase.from("habit_logs").select("*").eq("user_id", userId),
  ]);

  const p = profileRes.data;
  const profile: UserProfile = p
    ? {
        userId: p.user_id,
        displayName: p.display_name,
        dailyCalorieGoal: p.daily_calorie_goal,
        dailyProteinGoal: p.daily_protein_goal,
        dailyCarbsGoal: p.daily_carbs_goal,
        dailyFatGoal: p.daily_fat_goal,
        monthlyIncomePersonal: Number(p.monthly_income_personal ?? 0),
        monthlyIncomeBusiness: Number(p.monthly_income_business ?? 0),
        voiceMinutesLimit: p.voice_minutes_limit,
        voiceMinutesUsed: Number(p.voice_minutes_used ?? 0),
        planTier: p.plan_tier,
        aiMemory: typeof p.ai_memory === "string" ? p.ai_memory : "",
        aiTone: (p.ai_tone as AiTone | undefined) ?? "equilibrado",
        dailyBriefingDate: p.daily_briefing_date ?? null,
        dailyBriefingText: p.daily_briefing_text ?? null,
        equippedCosmetics:
          p.ciro_equipped_cosmetics &&
          typeof p.ciro_equipped_cosmetics === "object"
            ? (p.ciro_equipped_cosmetics as EquippedCosmetics)
            : {},
        onboardingCompleted: Boolean(p.onboarding_completed ?? false),
        focusModules: Array.isArray(p.focus_modules)
          ? (p.focus_modules as FocusModule[])
          : null,
      }
    : {
        userId,
        displayName: "Você",
        dailyCalorieGoal: 2100,
        dailyProteinGoal: 140,
        dailyCarbsGoal: 220,
        dailyFatGoal: 70,
        monthlyIncomePersonal: 0,
        monthlyIncomeBusiness: 0,
        voiceMinutesLimit: 60,
        voiceMinutesUsed: 0,
        planTier: "basico",
        aiMemory: "",
        aiTone: "equilibrado",
        dailyBriefingDate: null,
        dailyBriefingText: null,
        equippedCosmetics: {},
        onboardingCompleted: false,
        focusModules: null,
      };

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

  return {
    profile,
    habits: computeHabitStats(habits, habitLogs),
  };
}

export async function getOverview(
  userId: string,
  appStatus: AppStatus
): Promise<OverviewPayload> {
  if (isLocalMode(userId)) {
    const store = readLocalStore();
    const rewards = await getRewardsOverviewFromContext(userId, {
      tasks: store.tasks,
      habits: store.habits,
      habitLogs: store.habitLogs,
      resolutionBoards: store.resolutionBoards ?? [],
      resolutionNodes: store.resolutionNodes ?? [],
      equippedCosmetics: store.profile.equippedCosmetics ?? {},
    });
    const profileWithCosmetics: UserProfile = {
      ...store.profile,
      equippedCosmetics: rewards.equippedCosmetics,
    };
    return {
      profile: profileWithCosmetics,
      messages: store.messages,
      transactions: [...store.transactions].sort((a, b) =>
        b.occurredAt.localeCompare(a.occurredAt)
      ),
      savingsGoals: store.savingsGoals,
      subscriptions: store.subscriptions,
      billPayments: store.billPayments ?? [],
      creditCards: store.creditCards ?? [],
      cardInvoices: store.cardInvoices ?? [],
      habits: computeHabitStats(store.habits, store.habitLogs),
      tasks: [...store.tasks].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
      reminders: [...store.reminders].sort((a, b) =>
        a.remindAt.localeCompare(b.remindAt)
      ),
      meals: [...store.meals].sort((a, b) =>
        b.eatenAt.localeCompare(a.eatenAt)
      ),
      journalEntries: [...store.journalEntries].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
      weeklySummaries: [...store.weeklySummaries].sort((a, b) =>
        b.weekEnd.localeCompare(a.weekEnd)
      ),
      resolutionBoards: store.resolutionBoards ?? [],
      resolutionNodes: store.resolutionNodes ?? [],
      resolutionEdges: store.resolutionEdges ?? [],
      rewards,
      appStatus: {
        ...appStatus,
        aiMode: isGeminiConfigured() ? "gemini" : "demo",
      },
    };
  }

  const supabase = await getDb();
  const [
    profileRes,
    messagesRes,
    txRes,
    goalsRes,
    subsRes,
    billPaymentsRes,
    cardsRes,
    invoicesRes,
    habitsRes,
    habitLogsRes,
    tasksRes,
    remindersRes,
    mealsRes,
    journalRes,
    summariesRes,
    resBoardsRes,
    resNodesRes,
    resEdgesRes,
    rewardsRes,
    rewardEventsRes,
    rewardRedemptionsRes,
    userCosmeticsRes,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
    supabase
      .from("messages")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(100),
    supabase
      .from("transactions")
      .select("*")
      .eq("user_id", userId)
      .order("occurred_at", { ascending: false })
      .limit(500),
    supabase.from("savings_goals").select("*").eq("user_id", userId),
    supabase.from("subscriptions").select("*").eq("user_id", userId),
    supabase.from("bill_payments").select("*").eq("user_id", userId),
    supabase
      .from("credit_cards")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase.from("card_invoices").select("*").eq("user_id", userId),
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase.from("habit_logs").select("*").eq("user_id", userId),
    supabase
      .from("tasks")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("reminders")
      .select("*")
      .eq("user_id", userId)
      .order("remind_at", { ascending: true }),
    supabase
      .from("meals")
      .select("*")
      .eq("user_id", userId)
      .order("eaten_at", { ascending: false })
      .limit(150),
    supabase
      .from("journal_entries")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("weekly_summaries")
      .select("*")
      .eq("user_id", userId)
      .order("week_end", { ascending: false })
      .limit(20),
    supabase
      .from("resolution_boards")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("resolution_nodes")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase.from("resolution_edges").select("*").eq("user_id", userId),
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

  const p = profileRes.data;
  const profile: UserProfile = p
    ? {
        userId: p.user_id,
        displayName: p.display_name,
        dailyCalorieGoal: p.daily_calorie_goal,
        dailyProteinGoal: p.daily_protein_goal,
        dailyCarbsGoal: p.daily_carbs_goal,
        dailyFatGoal: p.daily_fat_goal,
        monthlyIncomePersonal: Number(p.monthly_income_personal ?? 0),
        monthlyIncomeBusiness: Number(p.monthly_income_business ?? 0),
        voiceMinutesLimit: p.voice_minutes_limit,
        voiceMinutesUsed: Number(p.voice_minutes_used ?? 0),
        planTier: p.plan_tier,
        aiMemory: typeof p.ai_memory === "string" ? p.ai_memory : "",
        aiTone: (p.ai_tone as AiTone | undefined) ?? "equilibrado",
        dailyBriefingDate: p.daily_briefing_date ?? null,
        dailyBriefingText: p.daily_briefing_text ?? null,
        equippedCosmetics:
          p.ciro_equipped_cosmetics &&
          typeof p.ciro_equipped_cosmetics === "object"
            ? (p.ciro_equipped_cosmetics as EquippedCosmetics)
            : {},
        onboardingCompleted: Boolean(p.onboarding_completed ?? false),
        focusModules: Array.isArray(p.focus_modules)
          ? (p.focus_modules as FocusModule[])
          : null,
      }
    : {
        userId,
        displayName: "Você",
        dailyCalorieGoal: 2100,
        dailyProteinGoal: 140,
        dailyCarbsGoal: 220,
        dailyFatGoal: 70,
        monthlyIncomePersonal: 0,
        monthlyIncomeBusiness: 0,
        voiceMinutesLimit: 60,
        voiceMinutesUsed: 0,
        planTier: "basico",
        aiMemory: "",
        aiTone: "equilibrado",
        dailyBriefingDate: null,
        dailyBriefingText: null,
        equippedCosmetics: {},
        onboardingCompleted: false,
        focusModules: null,
      };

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

  const tasksList: TaskItem[] = (tasksRes.data ?? []).map((t) => ({
    id: t.id,
    userId: t.user_id,
    title: t.title,
    description: t.description,
    status: t.status,
    priority: t.priority,
    dueDate: t.due_date,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
  }));

  const resolutionBoardsList: ResolutionBoard[] = (
    resBoardsRes.error ? [] : resBoardsRes.data ?? []
  ).map((b) => ({
    id: b.id,
    userId: b.user_id,
    title: b.title,
    description: b.description ?? "",
    createdAt: b.created_at,
  }));

  const resolutionNodesList: ResolutionNode[] = (
    resNodesRes.error ? [] : resNodesRes.data ?? []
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

  const rewards = await getRewardsOverviewFromContext(userId, {
    tasks: tasksList,
    habits,
    habitLogs,
    resolutionBoards: resolutionBoardsList,
    resolutionNodes: resolutionNodesList,
    equippedCosmetics: profile.equippedCosmetics ?? {},
    prefetched: {
      rewardsRes,
      eventsRes: rewardEventsRes,
      redemptionsRes: rewardRedemptionsRes,
      cosmeticsRes: userCosmeticsRes,
    },
  });

  profile.equippedCosmetics = rewards.equippedCosmetics;

  return {
    profile,
    messages: (messagesRes.data ?? []).map((m) => ({
      id: m.id,
      userId: m.user_id,
      role: m.role,
      content: m.content,
      mediaType: m.media_type,
      mediaUrl: m.media_url,
      toolActions: Array.isArray(m.tool_actions) ? m.tool_actions : [],
      interactionId: m.interaction_id,
      createdAt: m.created_at,
    })),
    transactions: (txRes.data ?? []).map((t) => ({
      id: t.id,
      userId: t.user_id,
      scope: t.scope,
      type: t.type,
      amount: Number(t.amount),
      category: t.category,
      description: t.description,
      subscriptionId: t.subscription_id ?? null,
      savingsGoalId: t.savings_goal_id ?? null,
      occurredAt: t.occurred_at,
      createdAt: t.created_at,
    })),
    savingsGoals: (goalsRes.data ?? []).map((g) => ({
      id: g.id,
      userId: g.user_id,
      scope: g.scope,
      name: g.name,
      targetAmount: Number(g.target_amount),
      currentAmount: Number(g.current_amount),
      deadline: g.deadline,
      createdAt: g.created_at,
    })),
    subscriptions: (subsRes.data ?? []).map((s) => ({
      id: s.id,
      userId: s.user_id,
      scope: s.scope,
      kind: s.kind === "budget" ? "budget" : "fixed",
      name: s.name,
      amount: Number(s.amount),
      billingCycle: s.billing_cycle,
      billingDay: s.billing_day,
      category: s.category,
      active: s.active,
      createdAt: s.created_at,
    })),
    billPayments: (billPaymentsRes.error ? [] : billPaymentsRes.data ?? []).map(
      (bp): BillPayment => ({
        id: bp.id,
        userId: bp.user_id,
        subscriptionId: bp.subscription_id,
        monthKey: bp.month_key,
        paid: Boolean(bp.paid),
        paidAt: bp.paid_at,
      })
    ),
    creditCards: (cardsRes.error ? [] : cardsRes.data ?? []).map(
      (c): CreditCard => ({
        id: c.id,
        userId: c.user_id,
        scope: c.scope,
        name: c.name,
        brand: c.brand,
        creditLimit: Number(c.credit_limit ?? 0),
        closingDay: c.closing_day,
        dueDay: c.due_day,
        color: c.color,
        createdAt: c.created_at,
      })
    ),
    cardInvoices: (invoicesRes.error ? [] : invoicesRes.data ?? []).map(
      (inv): CardInvoice => ({
        id: inv.id,
        userId: inv.user_id,
        cardId: inv.card_id,
        monthKey: inv.month_key,
        amount: Number(inv.amount ?? 0),
        paid: Boolean(inv.paid),
        updatedAt: inv.updated_at,
      })
    ),
    habits: computeHabitStats(habits, habitLogs),
    tasks: tasksList,
    reminders: (remindersRes.data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      title: r.title,
      remindAt: r.remind_at,
      recurrence: r.recurrence,
      completed: r.completed,
      createdAt: r.created_at,
    })),
    meals: (mealsRes.data ?? []).map((m) => ({
      id: m.id,
      userId: m.user_id,
      name: m.name,
      mealType: m.meal_type,
      calories: m.calories,
      proteinG: Number(m.protein_g),
      carbsG: Number(m.carbs_g),
      fatG: Number(m.fat_g),
      items: Array.isArray(m.items) ? m.items : [],
      imageUrl: m.image_url,
      eatenAt: m.eaten_at,
      createdAt: m.created_at,
    })),
    journalEntries: (journalRes.data ?? []).map((j) => ({
      id: j.id,
      userId: j.user_id,
      title: j.title,
      content: j.content,
      mood: j.mood,
      tags: Array.isArray(j.tags) ? j.tags : [],
      entryType: j.entry_type,
      createdAt: j.created_at,
    })),
    weeklySummaries: (summariesRes.data ?? []).map((w) => ({
      id: w.id,
      userId: w.user_id,
      weekStart: w.week_start,
      weekEnd: w.week_end,
      summaryMarkdown: w.summary_markdown,
      metrics: w.metrics,
      createdAt: w.created_at,
    })),
    resolutionBoards: resolutionBoardsList,
    resolutionNodes: resolutionNodesList,
    resolutionEdges: (resEdgesRes.error ? [] : resEdgesRes.data ?? []).map(
      (e): ResolutionEdge => ({
        id: e.id,
        userId: e.user_id,
        boardId: e.board_id,
        sourceNodeId: e.source_node_id,
        targetNodeId: e.target_node_id,
        createdAt: e.created_at,
      })
    ),
    rewards,
    appStatus: {
      ...appStatus,
      aiMode: isGeminiConfigured() ? "gemini" : "demo",
    },
  };
}

export async function addChatMessage(
  userId: string,
  input: {
    role: "user" | "assistant";
    content: string;
    mediaType?: "none" | "audio" | "image";
    mediaUrl?: string | null;
    toolActions?: ToolActionCard[];
    interactionId?: string | null;
  }
): Promise<ChatMessage> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    const msg = await updateLocalStore((store) => {
      const createdMsg: ChatMessage = {
        id: crypto.randomUUID(),
        userId,
        role: input.role,
        content: input.content,
        mediaType: input.mediaType ?? "none",
        mediaUrl: input.mediaUrl ?? null,
        toolActions: input.toolActions ?? [],
        interactionId: input.interactionId ?? null,
        createdAt: now,
      };
      store.messages.push(createdMsg);
      return createdMsg;
    });
    if (input.role === "user") {
      await recordModulePresenceBonus(userId, "chat");
    }
    return msg;
  }

  const supabase = await getDb();
  const { data, error } = await supabase
    .from("messages")
    .insert({
      user_id: userId,
      role: input.role,
      content: input.content,
      media_type: input.mediaType ?? "none",
      media_url: input.mediaUrl ?? null,
      tool_actions: input.toolActions ?? [],
      interaction_id: input.interactionId ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;
  if (input.role === "user") {
    void recordModulePresenceBonus(userId, "chat").catch(() => {});
  }
  return {
    id: data.id,
    userId: data.user_id,
    role: data.role,
    content: data.content,
    mediaType: data.media_type,
    mediaUrl: data.media_url,
    toolActions: Array.isArray(data.tool_actions) ? data.tool_actions : [],
    interactionId: data.interaction_id,
    createdAt: data.created_at,
  };
}

export async function getLastInteractionId(
  userId: string
): Promise<string | null> {
  if (isLocalMode(userId)) {
    const store = readLocalStore();
    for (let i = store.messages.length - 1; i >= 0; i--) {
      if (store.messages[i].interactionId) {
        return store.messages[i].interactionId ?? null;
      }
    }
    return null;
  }

  const supabase = await getDb();
  const { data } = await supabase
    .from("messages")
    .select("interaction_id")
    .eq("user_id", userId)
    .not("interaction_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.interaction_id ?? null;
}

export async function getRecentChatMessages(
  userId: string,
  limit = 12
): Promise<ChatMessage[]> {
  if (isLocalMode(userId)) {
    const store = readLocalStore();
    return store.messages.slice(-limit);
  }

  const supabase = await getDb();
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];

  return data
    .reverse()
    .map((m) => ({
      id: m.id,
      userId: m.user_id,
      role: m.role,
      content: m.content,
      mediaType: m.media_type,
      mediaUrl: m.media_url,
      toolActions: Array.isArray(m.tool_actions) ? m.tool_actions : [],
      interactionId: m.interaction_id,
      createdAt: m.created_at,
    }));
}

export async function clearChatMessages(userId: string): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.messages = [];
    });
    return;
  }

  const supabase = await getDb();
  const { error } = await supabase
    .from("messages")
    .delete()
    .eq("user_id", userId);
  if (error) throw error;
}

// --- Transactions ---
function goalDeltaForTransaction(
  type: TransactionType,
  amount: number,
  savingsGoalId: string | null | undefined
): number {
  if (!savingsGoalId) return 0;
  const val = Math.abs(Number(amount) || 0);
  return type === "expense" ? val : -val;
}

async function applySavingsGoalDelta(
  userId: string,
  goalId: string,
  delta: number
): Promise<void> {
  if (!delta) return;
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      const g = store.savingsGoals.find((item) => item.id === goalId);
      if (g) {
        g.currentAmount = Math.max(0, Number(g.currentAmount) + delta);
      }
    });
    return;
  }
  const supabase = await getDb();
  const { data: existing } = await supabase
    .from("savings_goals")
    .select("current_amount")
    .eq("id", goalId)
    .eq("user_id", userId)
    .single();
  if (!existing) return;
  const nextAmount = Math.max(0, Number(existing.current_amount) + delta);
  await supabase
    .from("savings_goals")
    .update({ current_amount: nextAmount })
    .eq("id", goalId)
    .eq("user_id", userId);
}

export async function createTransaction(
  userId: string,
  input: {
    scope: FinanceScope;
    type: TransactionType;
    amount: number;
    category: string;
    description: string;
    subscriptionId?: string | null;
    savingsGoalId?: string | null;
    occurredAt?: string;
    skipGoalSync?: boolean;
  }
): Promise<Transaction> {
  const now = new Date().toISOString();
  const occurredAt = input.occurredAt ?? now;
  const savingsGoalId = input.savingsGoalId ? String(input.savingsGoalId) : null;
  const subscriptionId = savingsGoalId
    ? null
    : input.subscriptionId
      ? String(input.subscriptionId)
      : null;

  if (isLocalMode(userId)) {
    const tx = await updateLocalStore((store) => {
      const createdTx: Transaction = {
        id: crypto.randomUUID(),
        userId,
        scope: input.scope,
        type: input.type,
        amount: Number(input.amount),
        category: input.category || "Outros",
        description: input.description,
        subscriptionId,
        savingsGoalId,
        occurredAt,
        createdAt: now,
      };
      store.transactions.unshift(createdTx);
      if (!input.skipGoalSync && savingsGoalId) {
        const g = store.savingsGoals.find((item) => item.id === savingsGoalId);
        if (g) {
          const delta = goalDeltaForTransaction(input.type, Number(input.amount), savingsGoalId);
          g.currentAmount = Math.max(0, Number(g.currentAmount) + delta);
        }
      }
      return createdTx;
    });
    await recordModulePresenceBonus(userId, "finances");
    return tx;
  }

  const supabase = await getDb();
  const { data, error } = await supabase
    .from("transactions")
    .insert({
      user_id: userId,
      scope: input.scope,
      type: input.type,
      amount: input.amount,
      category: input.category || "Outros",
      description: input.description,
      subscription_id: subscriptionId,
      savings_goal_id: savingsGoalId,
      occurred_at: occurredAt,
    })
    .select("*")
    .single();
  if (error) throw error;

  if (!input.skipGoalSync && savingsGoalId) {
    const delta = goalDeltaForTransaction(input.type, Number(input.amount), savingsGoalId);
    await applySavingsGoalDelta(userId, savingsGoalId, delta);
  }

  void recordModulePresenceBonus(userId, "finances").catch(() => {});
  return {
    id: data.id,
    userId: data.user_id,
    scope: data.scope,
    type: data.type,
    amount: Number(data.amount),
    category: data.category,
    description: data.description,
    subscriptionId: data.subscription_id ?? null,
    savingsGoalId: data.savings_goal_id ?? null,
    occurredAt: data.occurred_at,
    createdAt: data.created_at,
  };
}

export async function updateTransaction(
  userId: string,
  id: string,
  patch: Partial<{
    scope: FinanceScope;
    type: TransactionType;
    amount: number;
    category: string;
    description: string;
    subscriptionId: string | null;
    savingsGoalId: string | null;
    occurredAt: string;
  }>
): Promise<Transaction | null> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const tx = store.transactions.find((t) => t.id === id);
      if (!tx) return null;

      const prevType = tx.type;
      const prevAmount = Number(tx.amount);
      const prevGoalId = tx.savingsGoalId ?? null;

      if (patch.scope !== undefined) tx.scope = patch.scope;
      if (patch.type !== undefined) tx.type = patch.type;
      if (patch.amount !== undefined) tx.amount = Number(patch.amount);
      if (patch.category !== undefined) tx.category = patch.category;
      if (patch.description !== undefined) tx.description = patch.description;
      if (patch.savingsGoalId !== undefined) {
        tx.savingsGoalId = patch.savingsGoalId;
        if (patch.savingsGoalId) tx.subscriptionId = null;
      }
      if (patch.subscriptionId !== undefined) {
        tx.subscriptionId = patch.subscriptionId;
        if (patch.subscriptionId) tx.savingsGoalId = null;
      }
      if (patch.occurredAt !== undefined) tx.occurredAt = patch.occurredAt;

      const nextGoalId = tx.savingsGoalId ?? null;
      const prevDelta = goalDeltaForTransaction(prevType, prevAmount, prevGoalId);
      const nextDelta = goalDeltaForTransaction(tx.type, tx.amount, nextGoalId);

      if (prevGoalId === nextGoalId) {
        if (nextGoalId && nextDelta - prevDelta !== 0) {
          const g = store.savingsGoals.find((item) => item.id === nextGoalId);
          if (g) g.currentAmount = Math.max(0, Number(g.currentAmount) + (nextDelta - prevDelta));
        }
      } else {
        if (prevGoalId && prevDelta !== 0) {
          const prevGoal = store.savingsGoals.find((item) => item.id === prevGoalId);
          if (prevGoal) prevGoal.currentAmount = Math.max(0, Number(prevGoal.currentAmount) - prevDelta);
        }
        if (nextGoalId && nextDelta !== 0) {
          const nextGoal = store.savingsGoals.find((item) => item.id === nextGoalId);
          if (nextGoal) nextGoal.currentAmount = Math.max(0, Number(nextGoal.currentAmount) + nextDelta);
        }
      }

      return tx;
    });
  }

  const supabase = await getDb();
  const { data: existing } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .single();
  if (!existing) return null;

  const payload: Record<string, unknown> = {};
  if (patch.scope !== undefined) payload.scope = patch.scope;
  if (patch.type !== undefined) payload.type = patch.type;
  if (patch.amount !== undefined) payload.amount = patch.amount;
  if (patch.category !== undefined) payload.category = patch.category;
  if (patch.description !== undefined) payload.description = patch.description;
  if (patch.savingsGoalId !== undefined) {
    payload.savings_goal_id = patch.savingsGoalId;
    if (patch.savingsGoalId) payload.subscription_id = null;
  }
  if (patch.subscriptionId !== undefined) {
    payload.subscription_id = patch.subscriptionId;
    if (patch.subscriptionId) payload.savings_goal_id = null;
  }
  if (patch.occurredAt !== undefined) payload.occurred_at = patch.occurredAt;

  const { data, error } = await supabase
    .from("transactions")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error || !data) return null;

  const prevGoalId: string | null = existing.savings_goal_id ?? null;
  const nextGoalId: string | null = data.savings_goal_id ?? null;
  const prevDelta = goalDeltaForTransaction(existing.type, Number(existing.amount), prevGoalId);
  const nextDelta = goalDeltaForTransaction(data.type, Number(data.amount), nextGoalId);

  if (prevGoalId === nextGoalId) {
    if (nextGoalId && nextDelta - prevDelta !== 0) {
      await applySavingsGoalDelta(userId, nextGoalId, nextDelta - prevDelta);
    }
  } else {
    if (prevGoalId && prevDelta !== 0) {
      await applySavingsGoalDelta(userId, prevGoalId, -prevDelta);
    }
    if (nextGoalId && nextDelta !== 0) {
      await applySavingsGoalDelta(userId, nextGoalId, nextDelta);
    }
  }

  return {
    id: data.id,
    userId: data.user_id,
    scope: data.scope,
    type: data.type,
    amount: Number(data.amount),
    category: data.category,
    description: data.description,
    subscriptionId: data.subscription_id ?? null,
    savingsGoalId: data.savings_goal_id ?? null,
    occurredAt: data.occurred_at,
    createdAt: data.created_at,
  };
}

export async function deleteTransaction(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      const existing = store.transactions.find((t) => t.id === id);
      if (existing?.savingsGoalId) {
        const delta = goalDeltaForTransaction(existing.type, Number(existing.amount), existing.savingsGoalId);
        const g = store.savingsGoals.find((item) => item.id === existing.savingsGoalId);
        if (g) g.currentAmount = Math.max(0, Number(g.currentAmount) - delta);
      }
      store.transactions = store.transactions.filter((t) => t.id !== id);
    });
    return;
  }
  const supabase = await getDb();
  const { data: existing } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .single();
  await supabase.from("transactions").delete().eq("id", id).eq("user_id", userId);
  if (existing?.savings_goal_id) {
    const delta = goalDeltaForTransaction(
      existing.type,
      Number(existing.amount),
      existing.savings_goal_id
    );
    await applySavingsGoalDelta(userId, existing.savings_goal_id, -delta);
  }
}

// --- Savings Goals ---
export async function createSavingsGoal(
  userId: string,
  input: {
    scope: FinanceScope;
    name: string;
    targetAmount: number;
    currentAmount?: number;
    deadline?: string | null;
  }
): Promise<SavingsGoal> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const goal: SavingsGoal = {
        id: crypto.randomUUID(),
        userId,
        scope: input.scope,
        name: input.name,
        targetAmount: Number(input.targetAmount),
        currentAmount: Number(input.currentAmount ?? 0),
        deadline: input.deadline ?? null,
        createdAt: now,
      };
      store.savingsGoals.push(goal);
      return goal;
    });
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("savings_goals")
    .insert({
      user_id: userId,
      scope: input.scope,
      name: input.name,
      target_amount: input.targetAmount,
      current_amount: input.currentAmount ?? 0,
      deadline: input.deadline ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    userId: data.user_id,
    scope: data.scope,
    name: data.name,
    targetAmount: Number(data.target_amount),
    currentAmount: Number(data.current_amount),
    deadline: data.deadline,
    createdAt: data.created_at,
  };
}

export async function updateSavingsGoal(
  userId: string,
  id: string,
  patch: {
    name?: string;
    scope?: FinanceScope;
    targetAmount?: number;
    currentAmount?: number;
    addAmount?: number;
    recordTransaction?: boolean;
    deadline?: string | null;
  }
): Promise<SavingsGoal | null> {
  if (isLocalMode(userId)) {
    let actualDelta = 0;
    const updated = await updateLocalStore((store) => {
      const g = store.savingsGoals.find((item) => item.id === id);
      if (!g) return null;
      const prevAmount = Number(g.currentAmount);
      if (patch.name !== undefined) g.name = patch.name;
      if (patch.scope !== undefined) g.scope = patch.scope;
      if (typeof patch.targetAmount === "number") g.targetAmount = Math.max(1, patch.targetAmount);
      if (patch.deadline !== undefined) g.deadline = patch.deadline;
      if (typeof patch.addAmount === "number") {
        g.currentAmount = Math.max(0, prevAmount + patch.addAmount);
        actualDelta = g.currentAmount - prevAmount;
      } else if (typeof patch.currentAmount === "number") {
        g.currentAmount = Math.max(0, patch.currentAmount);
      }
      return { ...g };
    });
    if (updated && patch.recordTransaction && typeof patch.addAmount === "number" && actualDelta !== 0) {
      await createTransaction(userId, {
        scope: updated.scope,
        type: actualDelta > 0 ? "expense" : "income",
        amount: Math.abs(actualDelta),
        category: "Metas",
        description:
          actualDelta > 0
            ? `Depósito em ${updated.name}`
            : `Resgate de ${updated.name}`,
        savingsGoalId: updated.id,
        skipGoalSync: true,
      });
    }
    return updated;
  }
  const supabase = await getDb();
  const { data: existing } = await supabase
    .from("savings_goals")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .single();
  if (!existing) return null;

  const prevAmount = Number(existing.current_amount);
  const nextAmount =
    typeof patch.addAmount === "number"
      ? Math.max(0, prevAmount + patch.addAmount)
      : Math.max(0, patch.currentAmount ?? prevAmount);
  const actualDelta = typeof patch.addAmount === "number" ? nextAmount - prevAmount : 0;

  const payload: Record<string, unknown> = { current_amount: nextAmount };
  if (patch.name !== undefined) payload.name = patch.name;
  if (patch.scope !== undefined) payload.scope = patch.scope;
  if (typeof patch.targetAmount === "number") payload.target_amount = Math.max(1, patch.targetAmount);
  if (patch.deadline !== undefined) payload.deadline = patch.deadline;

  const { data, error } = await supabase
    .from("savings_goals")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error) throw error;

  const updated: SavingsGoal = {
    id: data.id,
    userId: data.user_id,
    scope: data.scope,
    name: data.name,
    targetAmount: Number(data.target_amount),
    currentAmount: Number(data.current_amount),
    deadline: data.deadline,
    createdAt: data.created_at,
  };

  if (patch.recordTransaction && typeof patch.addAmount === "number" && actualDelta !== 0) {
    await createTransaction(userId, {
      scope: updated.scope,
      type: actualDelta > 0 ? "expense" : "income",
      amount: Math.abs(actualDelta),
      category: "Metas",
      description:
        actualDelta > 0
          ? `Depósito em ${updated.name}`
          : `Resgate de ${updated.name}`,
      savingsGoalId: updated.id,
      skipGoalSync: true,
    });
  }

  return updated;
}

export async function deleteSavingsGoal(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.savingsGoals = store.savingsGoals.filter((g) => g.id !== id);
      for (const tx of store.transactions) {
        if (tx.savingsGoalId === id) {
          tx.savingsGoalId = null;
        }
      }
    });
    return;
  }
  const supabase = await getDb();
  await supabase.from("savings_goals").delete().eq("id", id).eq("user_id", userId);
}

// --- Subscriptions ---
export async function createSubscription(
  userId: string,
  input: {
    scope: FinanceScope;
    kind?: "fixed" | "budget";
    name: string;
    amount: number;
    billingCycle?: "monthly" | "yearly";
    billingDay?: number;
    category?: string;
  }
): Promise<Subscription> {
  const now = new Date().toISOString();
  const kind = input.kind === "budget" ? "budget" : "fixed";
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const sub: Subscription = {
        id: crypto.randomUUID(),
        userId,
        scope: input.scope,
        kind,
        name: input.name,
        amount: Number(input.amount),
        billingCycle: input.billingCycle ?? "monthly",
        billingDay: input.billingDay ?? 1,
        category: input.category ?? "Assinaturas",
        active: true,
        createdAt: now,
      };
      store.subscriptions.push(sub);
      return sub;
    });
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("subscriptions")
    .insert({
      user_id: userId,
      scope: input.scope,
      kind,
      name: input.name,
      amount: input.amount,
      billing_cycle: input.billingCycle ?? "monthly",
      billing_day: input.billingDay ?? 1,
      category: input.category ?? "Assinaturas",
      active: true,
    })
    .select("*")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    userId: data.user_id,
    scope: data.scope,
    kind: data.kind === "budget" ? "budget" : "fixed",
    name: data.name,
    amount: Number(data.amount),
    billingCycle: data.billing_cycle,
    billingDay: data.billing_day,
    category: data.category,
    active: data.active,
    createdAt: data.created_at,
  };
}

export async function updateSubscription(
  userId: string,
  id: string,
  patch: Partial<{
    scope: FinanceScope;
    kind: "fixed" | "budget";
    name: string;
    amount: number;
    billingCycle: "monthly" | "yearly";
    billingDay: number;
    category: string;
    active: boolean;
  }>
): Promise<Subscription | null> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const s = store.subscriptions.find((item) => item.id === id);
      if (!s) return null;
      if (patch.scope !== undefined) s.scope = patch.scope;
      if (patch.kind !== undefined) s.kind = patch.kind;
      if (patch.name !== undefined) s.name = patch.name;
      if (patch.amount !== undefined) s.amount = Number(patch.amount);
      if (patch.billingCycle !== undefined) s.billingCycle = patch.billingCycle;
      if (patch.billingDay !== undefined) s.billingDay = Math.min(31, Math.max(1, patch.billingDay));
      if (patch.category !== undefined) s.category = patch.category;
      if (patch.active !== undefined) s.active = patch.active;
      return s;
    });
  }
  const supabase = await getDb();
  const payload: Record<string, unknown> = {};
  if (patch.scope !== undefined) payload.scope = patch.scope;
  if (patch.kind !== undefined) payload.kind = patch.kind;
  if (patch.name !== undefined) payload.name = patch.name;
  if (patch.amount !== undefined) payload.amount = patch.amount;
  if (patch.billingCycle !== undefined) payload.billing_cycle = patch.billingCycle;
  if (patch.billingDay !== undefined) payload.billing_day = Math.min(31, Math.max(1, patch.billingDay));
  if (patch.category !== undefined) payload.category = patch.category;
  if (patch.active !== undefined) payload.active = patch.active;

  const { data, error } = await supabase
    .from("subscriptions")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error || !data) return null;
  return {
    id: data.id,
    userId: data.user_id,
    scope: data.scope,
    kind: data.kind === "budget" ? "budget" : "fixed",
    name: data.name,
    amount: Number(data.amount),
    billingCycle: data.billing_cycle,
    billingDay: data.billing_day,
    category: data.category,
    active: data.active,
    createdAt: data.created_at,
  };
}

export async function setBillPayment(
  userId: string,
  subscriptionId: string,
  monthKey: string,
  paid: boolean
): Promise<BillPayment> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      if (!store.billPayments) store.billPayments = [];
      const existing = store.billPayments.find(
        (b) => b.subscriptionId === subscriptionId && b.monthKey === monthKey
      );
      if (existing) {
        existing.paid = paid;
        existing.paidAt = now;
        return existing;
      }
      const created: BillPayment = {
        id: crypto.randomUUID(),
        userId,
        subscriptionId,
        monthKey,
        paid,
        paidAt: now,
      };
      store.billPayments.push(created);
      return created;
    });
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("bill_payments")
    .upsert(
      {
        user_id: userId,
        subscription_id: subscriptionId,
        month_key: monthKey,
        paid,
        paid_at: now,
      },
      { onConflict: "subscription_id,month_key" }
    )
    .select("*")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    userId: data.user_id,
    subscriptionId: data.subscription_id,
    monthKey: data.month_key,
    paid: Boolean(data.paid),
    paidAt: data.paid_at,
  };
}

// --- Credit Cards & Invoices ---
export async function createCreditCard(
  userId: string,
  input: {
    scope: FinanceScope;
    name: string;
    brand?: string;
    creditLimit: number;
    closingDay: number;
    dueDay: number;
    color?: string;
  }
): Promise<CreditCard> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      if (!store.creditCards) store.creditCards = [];
      const card: CreditCard = {
        id: crypto.randomUUID(),
        userId,
        scope: input.scope,
        name: input.name,
        brand: input.brand ?? "Visa",
        creditLimit: Number(input.creditLimit),
        closingDay: Math.min(31, Math.max(1, input.closingDay)),
        dueDay: Math.min(31, Math.max(1, input.dueDay)),
        color: input.color ?? "violet",
        createdAt: now,
      };
      store.creditCards.push(card);
      return card;
    });
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("credit_cards")
    .insert({
      user_id: userId,
      scope: input.scope,
      name: input.name,
      brand: input.brand ?? "Visa",
      credit_limit: input.creditLimit,
      closing_day: Math.min(31, Math.max(1, input.closingDay)),
      due_day: Math.min(31, Math.max(1, input.dueDay)),
      color: input.color ?? "violet",
    })
    .select("*")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    userId: data.user_id,
    scope: data.scope,
    name: data.name,
    brand: data.brand,
    creditLimit: Number(data.credit_limit),
    closingDay: data.closing_day,
    dueDay: data.due_day,
    color: data.color,
    createdAt: data.created_at,
  };
}

export async function updateCreditCard(
  userId: string,
  id: string,
  patch: Partial<{
    scope: FinanceScope;
    name: string;
    brand: string;
    creditLimit: number;
    closingDay: number;
    dueDay: number;
    color: string;
  }>
): Promise<CreditCard | null> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const c = (store.creditCards ?? []).find((item) => item.id === id);
      if (!c) return null;
      if (patch.scope !== undefined) c.scope = patch.scope;
      if (patch.name !== undefined) c.name = patch.name;
      if (patch.brand !== undefined) c.brand = patch.brand;
      if (patch.creditLimit !== undefined) c.creditLimit = Number(patch.creditLimit);
      if (patch.closingDay !== undefined) c.closingDay = Math.min(31, Math.max(1, patch.closingDay));
      if (patch.dueDay !== undefined) c.dueDay = Math.min(31, Math.max(1, patch.dueDay));
      if (patch.color !== undefined) c.color = patch.color;
      return c;
    });
  }
  const supabase = await getDb();
  const payload: Record<string, unknown> = {};
  if (patch.scope !== undefined) payload.scope = patch.scope;
  if (patch.name !== undefined) payload.name = patch.name;
  if (patch.brand !== undefined) payload.brand = patch.brand;
  if (patch.creditLimit !== undefined) payload.credit_limit = patch.creditLimit;
  if (patch.closingDay !== undefined) payload.closing_day = Math.min(31, Math.max(1, patch.closingDay));
  if (patch.dueDay !== undefined) payload.due_day = Math.min(31, Math.max(1, patch.dueDay));
  if (patch.color !== undefined) payload.color = patch.color;

  const { data, error } = await supabase
    .from("credit_cards")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error || !data) return null;
  return {
    id: data.id,
    userId: data.user_id,
    scope: data.scope,
    name: data.name,
    brand: data.brand,
    creditLimit: Number(data.credit_limit),
    closingDay: data.closing_day,
    dueDay: data.due_day,
    color: data.color,
    createdAt: data.created_at,
  };
}

export async function deleteCreditCard(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.creditCards = (store.creditCards ?? []).filter((c) => c.id !== id);
      store.cardInvoices = (store.cardInvoices ?? []).filter((inv) => inv.cardId !== id);
    });
    return;
  }
  const supabase = await getDb();
  await supabase.from("credit_cards").delete().eq("id", id).eq("user_id", userId);
}

export async function upsertCardInvoice(
  userId: string,
  cardId: string,
  monthKey: string,
  input: { amount?: number; paid?: boolean }
): Promise<CardInvoice> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      if (!store.cardInvoices) store.cardInvoices = [];
      const existing = store.cardInvoices.find(
        (inv) => inv.cardId === cardId && inv.monthKey === monthKey
      );
      if (existing) {
        if (input.amount !== undefined) existing.amount = Math.max(0, Number(input.amount));
        if (input.paid !== undefined) existing.paid = input.paid;
        existing.updatedAt = now;
        return existing;
      }
      const created: CardInvoice = {
        id: crypto.randomUUID(),
        userId,
        cardId,
        monthKey,
        amount: Math.max(0, Number(input.amount ?? 0)),
        paid: Boolean(input.paid ?? false),
        updatedAt: now,
      };
      store.cardInvoices.push(created);
      return created;
    });
  }
  const supabase = await getDb();
  let amount: number;
  let paid: boolean;

  // Quando ambos os campos vêm preenchidos, pula o SELECT extra e vai direto para um único upsert
  if (input.amount !== undefined && input.paid !== undefined) {
    amount = Math.max(0, Number(input.amount));
    paid = input.paid;
  } else {
    const { data: existing } = await supabase
      .from("card_invoices")
      .select("amount, paid")
      .eq("card_id", cardId)
      .eq("month_key", monthKey)
      .eq("user_id", userId)
      .maybeSingle();

    amount =
      input.amount !== undefined
        ? Math.max(0, Number(input.amount))
        : Number(existing?.amount ?? 0);
    paid =
      input.paid !== undefined ? input.paid : Boolean(existing?.paid ?? false);
  }

  const { data, error } = await supabase
    .from("card_invoices")
    .upsert(
      {
        user_id: userId,
        card_id: cardId,
        month_key: monthKey,
        amount,
        paid,
        updated_at: now,
      },
      { onConflict: "card_id,month_key" }
    )
    .select("*")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    userId: data.user_id,
    cardId: data.card_id,
    monthKey: data.month_key,
    amount: Number(data.amount),
    paid: Boolean(data.paid),
    updatedAt: data.updated_at,
  };
}

// --- Profile settings (Renda fixa e Metas) ---
export async function updateUserProfile(
  userId: string,
  patch: Partial<{
    displayName: string;
    monthlyIncomePersonal: number;
    monthlyIncomeBusiness: number;
    dailyCalorieGoal: number;
    dailyProteinGoal: number;
    dailyCarbsGoal: number;
    dailyFatGoal: number;
    aiMemory: string;
    aiTone: AiTone;
    dailyBriefingDate: string | null;
    dailyBriefingText: string | null;
    onboardingCompleted: boolean;
    focusModules: FocusModule[] | null;
  }>
): Promise<UserProfile> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      if (patch.displayName !== undefined) store.profile.displayName = patch.displayName;
      if (patch.monthlyIncomePersonal !== undefined)
        store.profile.monthlyIncomePersonal = Math.max(0, Number(patch.monthlyIncomePersonal));
      if (patch.monthlyIncomeBusiness !== undefined)
        store.profile.monthlyIncomeBusiness = Math.max(0, Number(patch.monthlyIncomeBusiness));
      if (patch.dailyCalorieGoal !== undefined)
        store.profile.dailyCalorieGoal = Math.max(500, Math.round(patch.dailyCalorieGoal));
      if (patch.dailyProteinGoal !== undefined)
        store.profile.dailyProteinGoal = Math.max(10, Math.round(patch.dailyProteinGoal));
      if (patch.dailyCarbsGoal !== undefined)
        store.profile.dailyCarbsGoal = Math.max(10, Math.round(patch.dailyCarbsGoal));
      if (patch.dailyFatGoal !== undefined)
        store.profile.dailyFatGoal = Math.max(10, Math.round(patch.dailyFatGoal));
      if (patch.aiMemory !== undefined)
        store.profile.aiMemory = patch.aiMemory.slice(0, 3000);
      if (patch.aiTone !== undefined)
        store.profile.aiTone = patch.aiTone;
      if (patch.dailyBriefingDate !== undefined)
        store.profile.dailyBriefingDate = patch.dailyBriefingDate;
      if (patch.dailyBriefingText !== undefined)
        store.profile.dailyBriefingText = patch.dailyBriefingText;
      if (patch.onboardingCompleted !== undefined)
        store.profile.onboardingCompleted = patch.onboardingCompleted;
      if (patch.focusModules !== undefined)
        store.profile.focusModules = patch.focusModules;
      return store.profile;
    });
  }
  const supabase = await getDb();
  const payload: Record<string, unknown> = {
    user_id: userId,
    updated_at: new Date().toISOString(),
  };
  if (patch.displayName !== undefined) payload.display_name = patch.displayName;
  if (patch.monthlyIncomePersonal !== undefined)
    payload.monthly_income_personal = Math.max(0, Number(patch.monthlyIncomePersonal));
  if (patch.monthlyIncomeBusiness !== undefined)
    payload.monthly_income_business = Math.max(0, Number(patch.monthlyIncomeBusiness));
  if (patch.dailyCalorieGoal !== undefined)
    payload.daily_calorie_goal = Math.max(500, Math.round(patch.dailyCalorieGoal));
  if (patch.dailyProteinGoal !== undefined)
    payload.daily_protein_goal = Math.max(10, Math.round(patch.dailyProteinGoal));
  if (patch.dailyCarbsGoal !== undefined)
    payload.daily_carbs_goal = Math.max(10, Math.round(patch.dailyCarbsGoal));
  if (patch.dailyFatGoal !== undefined)
    payload.daily_fat_goal = Math.max(10, Math.round(patch.dailyFatGoal));
  if (patch.aiMemory !== undefined)
    payload.ai_memory = patch.aiMemory.slice(0, 3000);
  if (patch.aiTone !== undefined)
    payload.ai_tone = patch.aiTone;
  if (patch.dailyBriefingDate !== undefined)
    payload.daily_briefing_date = patch.dailyBriefingDate;
  if (patch.dailyBriefingText !== undefined)
    payload.daily_briefing_text = patch.dailyBriefingText;
  if (patch.onboardingCompleted !== undefined)
    payload.onboarding_completed = patch.onboardingCompleted;
  if (patch.focusModules !== undefined)
    payload.focus_modules = patch.focusModules;

  const { data, error } = await supabase
    .from("profiles")
    .upsert(payload, { onConflict: "user_id" })
    .select("*")
    .single();
  if (error) throw error;
  return {
    userId: data.user_id,
    displayName: data.display_name,
    dailyCalorieGoal: data.daily_calorie_goal,
    dailyProteinGoal: data.daily_protein_goal,
    dailyCarbsGoal: data.daily_carbs_goal,
    dailyFatGoal: data.daily_fat_goal,
    monthlyIncomePersonal: Number(data.monthly_income_personal ?? 0),
    monthlyIncomeBusiness: Number(data.monthly_income_business ?? 0),
    voiceMinutesLimit: data.voice_minutes_limit,
    voiceMinutesUsed: Number(data.voice_minutes_used ?? 0),
    planTier: data.plan_tier,
    aiMemory: typeof data.ai_memory === "string" ? data.ai_memory : "",
    aiTone: (data.ai_tone as AiTone | undefined) ?? "equilibrado",
    dailyBriefingDate: data.daily_briefing_date ?? null,
    dailyBriefingText: data.daily_briefing_text ?? null,
    equippedCosmetics:
      data.ciro_equipped_cosmetics &&
      typeof data.ciro_equipped_cosmetics === "object"
        ? (data.ciro_equipped_cosmetics as EquippedCosmetics)
        : {},
    onboardingCompleted: Boolean(data.onboarding_completed ?? false),
    focusModules: Array.isArray(data.focus_modules)
      ? (data.focus_modules as FocusModule[])
      : null,
  };
}

export async function toggleSubscription(
  userId: string,
  id: string,
  active: boolean
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      const s = store.subscriptions.find((item) => item.id === id);
      if (s) s.active = active;
    });
    return;
  }
  const supabase = await getDb();
  await supabase
    .from("subscriptions")
    .update({ active })
    .eq("id", id)
    .eq("user_id", userId);
}

export async function deleteSubscription(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.subscriptions = store.subscriptions.filter((s) => s.id !== id);
    });
    return;
  }
  const supabase = await getDb();
  await supabase.from("subscriptions").delete().eq("id", id).eq("user_id", userId);
}

// --- Tasks ---
export async function createTask(
  userId: string,
  input: {
    title: string;
    description?: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    dueDate?: string | null;
  }
): Promise<TaskItem> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    const task = await updateLocalStore((store) => {
      const created: TaskItem = {
        id: crypto.randomUUID(),
        userId,
        title: input.title,
        description: input.description ?? "",
        status: input.status ?? "todo",
        priority: input.priority ?? "medium",
        dueDate: input.dueDate ?? null,
        createdAt: now,
        updatedAt: now,
      };
      store.tasks.unshift(created);
      return created;
    });
    if (task.status === "done") {
      await syncTaskReward(userId, task);
    }
    return task;
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      user_id: userId,
      title: input.title,
      description: input.description ?? "",
      status: input.status ?? "todo",
      priority: input.priority ?? "medium",
      due_date: input.dueDate ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;
  const createdTask: TaskItem = {
    id: data.id,
    userId: data.user_id,
    title: data.title,
    description: data.description,
    status: data.status,
    priority: data.priority,
    dueDate: data.due_date,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
  if (createdTask.status === "done") {
    await syncTaskReward(userId, createdTask);
  }
  return createdTask;
}

export async function updateTask(
  userId: string,
  id: string,
  patch: Partial<Pick<TaskItem, "title" | "description" | "status" | "priority" | "dueDate">>
): Promise<TaskItem | null> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    const updated = await updateLocalStore((store) => {
      const t = store.tasks.find((item) => item.id === id);
      if (!t) return null;
      if (patch.title !== undefined) t.title = patch.title;
      if (patch.description !== undefined) t.description = patch.description;
      if (patch.status !== undefined) t.status = patch.status;
      if (patch.priority !== undefined) t.priority = patch.priority;
      if (patch.dueDate !== undefined) t.dueDate = patch.dueDate;
      t.updatedAt = now;
      return { ...t };
    });
    if (updated) {
      await syncTaskReward(userId, updated);
    }
    return updated;
  }
  const supabase = await getDb();
  const updatePayload: Record<string, unknown> = { updated_at: now };
  if (patch.title !== undefined) updatePayload.title = patch.title;
  if (patch.description !== undefined) updatePayload.description = patch.description;
  if (patch.status !== undefined) updatePayload.status = patch.status;
  if (patch.priority !== undefined) updatePayload.priority = patch.priority;
  if (patch.dueDate !== undefined) updatePayload.due_date = patch.dueDate;

  const { data, error } = await supabase
    .from("tasks")
    .update(updatePayload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error) return null;
  const updatedTask: TaskItem = {
    id: data.id,
    userId: data.user_id,
    title: data.title,
    description: data.description,
    status: data.status,
    priority: data.priority,
    dueDate: data.due_date,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
  if (patch.status !== undefined || patch.priority !== undefined || updatedTask.status === "done") {
    await syncTaskReward(userId, updatedTask);
  }
  return updatedTask;
}

export async function findAndUpdateTaskByTitle(
  userId: string,
  query: string,
  status: TaskStatus
): Promise<TaskItem | null> {
  if (isLocalMode(userId)) {
    const updated = await updateLocalStore((store) => {
      const q = query.toLowerCase();
      const match = store.tasks.find((t) =>
        t.title.toLowerCase().includes(q)
      );
      if (!match) return null;
      match.status = status;
      match.updatedAt = new Date().toISOString();
      return { ...match };
    });
    if (updated) {
      await syncTaskReward(userId, updated);
    }
    return updated;
  }
  const supabase = await getDb();
  const { data: rows } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", userId)
    .ilike("title", `%${query}%`)
    .limit(1);
  const first = rows?.[0];
  if (!first) return null;
  return updateTask(userId, first.id, { status });
}

export async function deleteTask(userId: string, id: string): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.tasks = store.tasks.filter((t) => t.id !== id);
    });
    return;
  }
  const supabase = await getDb();
  await supabase.from("tasks").delete().eq("id", id).eq("user_id", userId);
}

// --- Reminders ---
export async function createReminder(
  userId: string,
  input: {
    title: string;
    remindAt: string;
    recurrence?: ReminderRecurrence;
  }
): Promise<ReminderItem> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    const reminder = await updateLocalStore((store) => {
      const created: ReminderItem = {
        id: crypto.randomUUID(),
        userId,
        title: input.title,
        remindAt: input.remindAt,
        recurrence: input.recurrence ?? "once",
        completed: false,
        createdAt: now,
      };
      store.reminders.push(created);
      return created;
    });
    await recordModulePresenceBonus(userId, "reminders");
    return reminder;
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("reminders")
    .insert({
      user_id: userId,
      title: input.title,
      remind_at: input.remindAt,
      recurrence: input.recurrence ?? "once",
      completed: false,
    })
    .select("*")
    .single();
  if (error) throw error;
  void recordModulePresenceBonus(userId, "reminders").catch(() => {});
  return {
    id: data.id,
    userId: data.user_id,
    title: data.title,
    remindAt: data.remind_at,
    recurrence: data.recurrence,
    completed: data.completed,
    createdAt: data.created_at,
  };
}

function computeNextRecurrenceIso(
  baseIso: string,
  recurrence: ReminderRecurrence
): string {
  const base = new Date(baseIso);
  if (Number.isNaN(base.getTime())) {
    return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  }
  const nowMs = Date.now();
  const next = new Date(base.getTime());

  const stepOnce = () => {
    if (recurrence === "daily") {
      next.setUTCDate(next.getUTCDate() + 1);
    } else if (recurrence === "weekly") {
      next.setUTCDate(next.getUTCDate() + 7);
    } else if (recurrence === "monthly") {
      const origDay = next.getUTCDate();
      next.setUTCDate(1);
      next.setUTCMonth(next.getUTCMonth() + 1);
      const daysInTargetMonth = new Date(
        Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)
      ).getUTCDate();
      next.setUTCDate(Math.min(origDay, daysInTargetMonth));
    }
  };

  stepOnce();
  // Se o lembrete estava atrasado há vários ciclos, avança até a próxima data futura mantendo o horário
  let guard = 0;
  while (next.getTime() <= nowMs && guard < 400) {
    stepOnce();
    guard += 1;
  }
  return next.toISOString();
}

export async function updateReminder(
  userId: string,
  id: string,
  patch: {
    completed?: boolean;
    title?: string;
    remindAt?: string;
    recurrence?: ReminderRecurrence;
  }
): Promise<ReminderItem | null> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const r = store.reminders.find((item) => item.id === id);
      if (!r) return null;
      const wasCompleted = r.completed;
      if (patch.completed !== undefined) r.completed = patch.completed;
      if (patch.title !== undefined) r.title = patch.title;
      if (patch.remindAt !== undefined) r.remindAt = patch.remindAt;
      if (patch.recurrence !== undefined) r.recurrence = patch.recurrence;

      if (!wasCompleted && r.completed && r.recurrence !== "once") {
        const nextItem: ReminderItem = {
          id: crypto.randomUUID(),
          userId,
          title: r.title,
          remindAt: computeNextRecurrenceIso(r.remindAt, r.recurrence),
          recurrence: r.recurrence,
          completed: false,
          createdAt: new Date().toISOString(),
        };
        store.reminders.push(nextItem);
      }
      return r;
    });
  }
  const supabase = await getDb();

  const { data: existing } = await supabase
    .from("reminders")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  const payload: Record<string, unknown> = {};
  if (patch.completed !== undefined) {
    payload.completed = patch.completed;
    if (patch.completed === false) {
      payload.notified_at = null;
    }
  }
  if (patch.title !== undefined) payload.title = patch.title;
  if (patch.remindAt !== undefined) {
    payload.remind_at = patch.remindAt;
    payload.notified_at = null;
  }
  if (patch.recurrence !== undefined) payload.recurrence = patch.recurrence;

  const { data, error } = await supabase
    .from("reminders")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error) return null;

  const updated: ReminderItem = {
    id: data.id,
    userId: data.user_id,
    title: data.title,
    remindAt: data.remind_at,
    recurrence: data.recurrence,
    completed: data.completed,
    createdAt: data.created_at,
  };

  if (
    existing &&
    !existing.completed &&
    updated.completed &&
    updated.recurrence !== "once"
  ) {
    await createReminder(userId, {
      title: updated.title,
      remindAt: computeNextRecurrenceIso(updated.remindAt, updated.recurrence),
      recurrence: updated.recurrence,
    });
  }

  return updated;
}

export async function deleteReminder(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.reminders = store.reminders.filter((r) => r.id !== id);
    });
    return;
  }
  const supabase = await getDb();
  await supabase.from("reminders").delete().eq("id", id).eq("user_id", userId);
}

// --- Habits ---
export async function createHabit(
  userId: string,
  input: {
    name: string;
    icon?: string;
    color?: string;
    frequency?: "daily" | "weekly";
  }
): Promise<Habit> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const habit: Habit = {
        id: crypto.randomUUID(),
        userId,
        name: input.name,
        icon: input.icon ?? "sparkles",
        color: input.color ?? "emerald",
        frequency: input.frequency ?? "daily",
        createdAt: now,
      };
      store.habits.push(habit);
      return habit;
    });
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("habits")
    .insert({
      user_id: userId,
      name: input.name,
      icon: input.icon ?? "sparkles",
      color: input.color ?? "emerald",
      frequency: input.frequency ?? "daily",
    })
    .select("*")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    userId: data.user_id,
    name: data.name,
    icon: data.icon,
    color: data.color,
    frequency: data.frequency,
    createdAt: data.created_at,
  };
}

export async function updateHabit(
  userId: string,
  id: string,
  patch: Partial<{
    name: string;
    icon: string;
    color: string;
    frequency: "daily" | "weekly";
  }>
): Promise<Habit | null> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const h = store.habits.find((item) => item.id === id);
      if (!h) return null;
      if (patch.name !== undefined) h.name = patch.name;
      if (patch.icon !== undefined) h.icon = patch.icon;
      if (patch.color !== undefined) h.color = patch.color;
      if (patch.frequency !== undefined) h.frequency = patch.frequency;
      return h;
    });
  }
  const supabase = await getDb();
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name;
  if (patch.icon !== undefined) payload.icon = patch.icon;
  if (patch.color !== undefined) payload.color = patch.color;
  if (patch.frequency !== undefined) payload.frequency = patch.frequency;

  const { data, error } = await supabase
    .from("habits")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error || !data) return null;
  return {
    id: data.id,
    userId: data.user_id,
    name: data.name,
    icon: data.icon,
    color: data.color,
    frequency: data.frequency,
    createdAt: data.created_at,
  };
}

export async function toggleHabitForDate(
  userId: string,
  habitId: string,
  dateKey = todayDateKey(),
  desiredCompleted?: boolean
): Promise<{ completed: boolean; habit: HabitWithStats | null }> {
  if (isLocalMode(userId)) {
    const res = await updateLocalStore((store) => {
      const idx = store.habitLogs.findIndex(
        (l) => l.habitId === habitId && l.completedDate === dateKey
      );
      let completed = false;
      const shouldComplete =
        desiredCompleted !== undefined ? desiredCompleted : idx < 0;

      if (!shouldComplete && idx >= 0) {
        store.habitLogs.splice(idx, 1);
      } else if (shouldComplete && idx < 0) {
        store.habitLogs.push({
          id: crypto.randomUUID(),
          userId,
          habitId,
          completedDate: dateKey,
          createdAt: new Date().toISOString(),
        });
        completed = true;
      } else {
        completed = shouldComplete;
      }
      const habit =
        computeHabitStats(store.habits, store.habitLogs).find(
          (h) => h.id === habitId
        ) ?? null;
      return { completed, habit };
    });
    await syncHabitLogReward(
      userId,
      habitId,
      res.habit?.name ?? "Hábito",
      dateKey,
      res.completed
    );
    return res;
  }

  const supabase = await getDb();
  const { data: habitMeta } = await supabase
    .from("habits")
    .select("name")
    .eq("id", habitId)
    .eq("user_id", userId)
    .maybeSingle();
  const habitTitle = habitMeta?.name ?? "Hábito";

  // Caminho rápido (1 única ida ao banco quando o cliente já informa o estado desejado)
  if (desiredCompleted === true) {
    await supabase.from("habit_logs").upsert(
      {
        user_id: userId,
        habit_id: habitId,
        completed_date: dateKey,
      },
      { onConflict: "habit_id,completed_date" }
    );
    await syncHabitLogReward(userId, habitId, habitTitle, dateKey, true);
    return { completed: true, habit: null };
  }

  if (desiredCompleted === false) {
    await supabase
      .from("habit_logs")
      .delete()
      .eq("user_id", userId)
      .eq("habit_id", habitId)
      .eq("completed_date", dateKey);
    await syncHabitLogReward(userId, habitId, habitTitle, dateKey, false);
    return { completed: false, habit: null };
  }

  const { data: existing } = await supabase
    .from("habit_logs")
    .select("id")
    .eq("user_id", userId)
    .eq("habit_id", habitId)
    .eq("completed_date", dateKey)
    .maybeSingle();

  let completed = false;
  if (existing) {
    await supabase.from("habit_logs").delete().eq("id", existing.id);
  } else {
    await supabase.from("habit_logs").insert({
      user_id: userId,
      habit_id: habitId,
      completed_date: dateKey,
    });
    completed = true;
  }

  await syncHabitLogReward(userId, habitId, habitTitle, dateKey, completed);
  return { completed, habit: null };
}

export async function logHabitByName(
  userId: string,
  habitName: string,
  dateKey = todayDateKey()
): Promise<{ habit: HabitWithStats; created: boolean }> {
  if (isLocalMode(userId)) {
    const res = await updateLocalStore((store) => {
      const q = habitName.toLowerCase();
      let habit = store.habits.find((h) => h.name.toLowerCase().includes(q));
      let created = false;
      if (!habit) {
        habit = {
          id: crypto.randomUUID(),
          userId,
          name: habitName,
          icon: "sparkles",
          color: "emerald",
          frequency: "daily",
          createdAt: new Date().toISOString(),
        };
        store.habits.push(habit);
        created = true;
      }
      const already = store.habitLogs.some(
        (l) => l.habitId === habit.id && l.completedDate === dateKey
      );
      if (!already) {
        store.habitLogs.push({
          id: crypto.randomUUID(),
          userId,
          habitId: habit.id,
          completedDate: dateKey,
          createdAt: new Date().toISOString(),
        });
      }
      const stats = computeHabitStats([habit], store.habitLogs)[0];
      return { habit: stats, created };
    });
    await syncHabitLogReward(
      userId,
      res.habit.id,
      res.habit.name,
      dateKey,
      true
    );
    return res;
  }

  const supabase = await getDb();
  const { data: found } = await supabase
    .from("habits")
    .select("*")
    .eq("user_id", userId)
    .ilike("name", `%${habitName}%`)
    .limit(1);

  let created = false;
  let habitRow = found?.[0];
  if (!habitRow) {
    const newHabit = await createHabit(userId, { name: habitName });
    habitRow = {
      id: newHabit.id,
      user_id: newHabit.userId,
      name: newHabit.name,
      icon: newHabit.icon,
      color: newHabit.color,
      frequency: newHabit.frequency,
      created_at: newHabit.createdAt,
    };
    created = true;
  }

  const { data: existingLog } = await supabase
    .from("habit_logs")
    .select("id")
    .eq("habit_id", habitRow.id)
    .eq("completed_date", dateKey)
    .maybeSingle();
  if (!existingLog) {
    await supabase.from("habit_logs").insert({
      user_id: userId,
      habit_id: habitRow.id,
      completed_date: dateKey,
    });
  }
  await syncHabitLogReward(userId, habitRow.id, habitRow.name, dateKey, true);

  const { data: logsRows } = await supabase
    .from("habit_logs")
    .select("*")
    .eq("habit_id", habitRow.id);
  const stats = computeHabitStats(
    [
      {
        id: habitRow.id,
        userId: habitRow.user_id,
        name: habitRow.name,
        icon: habitRow.icon,
        color: habitRow.color,
        frequency: habitRow.frequency,
        createdAt: habitRow.created_at,
      },
    ],
    (logsRows ?? []).map((l) => ({
      id: l.id,
      userId: l.user_id,
      habitId: l.habit_id,
      completedDate: l.completed_date,
      createdAt: l.created_at,
    }))
  )[0];

  return { habit: stats, created };
}

export async function deleteHabit(userId: string, id: string): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.habits = store.habits.filter((h) => h.id !== id);
      store.habitLogs = store.habitLogs.filter((l) => l.habitId !== id);
    });
    return;
  }
  const supabase = await getDb();
  await supabase.from("habits").delete().eq("id", id).eq("user_id", userId);
}

// --- Meals ---
export async function createMeal(
  userId: string,
  input: {
    name: string;
    mealType: MealType;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    items?: MealFoodItem[];
    imageUrl?: string | null;
    eatenAt?: string;
  }
): Promise<MealEntry> {
  const now = new Date().toISOString();
  const eatenAt = input.eatenAt ?? now;
  if (isLocalMode(userId)) {
    const meal = await updateLocalStore((store) => {
      const created: MealEntry = {
        id: crypto.randomUUID(),
        userId,
        name: input.name,
        mealType: input.mealType,
        calories: Math.round(input.calories),
        proteinG: Number(input.proteinG),
        carbsG: Number(input.carbsG),
        fatG: Number(input.fatG),
        items: input.items ?? [],
        imageUrl: input.imageUrl ?? null,
        eatenAt,
        createdAt: now,
      };
      store.meals.unshift(created);
      return created;
    });
    await recordModulePresenceBonus(userId, "diet");
    return meal;
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("meals")
    .insert({
      user_id: userId,
      name: input.name,
      meal_type: input.mealType,
      calories: Math.round(input.calories),
      protein_g: input.proteinG,
      carbs_g: input.carbsG,
      fat_g: input.fatG,
      items: input.items ?? [],
      image_url: input.imageUrl ?? null,
      eaten_at: eatenAt,
    })
    .select("*")
    .single();
  if (error) throw error;
  void recordModulePresenceBonus(userId, "diet").catch(() => {});
  return {
    id: data.id,
    userId: data.user_id,
    name: data.name,
    mealType: data.meal_type,
    calories: data.calories,
    proteinG: Number(data.protein_g),
    carbsG: Number(data.carbs_g),
    fatG: Number(data.fat_g),
    items: Array.isArray(data.items) ? data.items : [],
    imageUrl: data.image_url,
    eatenAt: data.eaten_at,
    createdAt: data.created_at,
  };
}

export async function deleteMeal(userId: string, id: string): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.meals = store.meals.filter((m) => m.id !== id);
    });
    return;
  }
  const supabase = await getDb();
  await supabase.from("meals").delete().eq("id", id).eq("user_id", userId);
}

// --- Journal ---
export async function createJournalEntry(
  userId: string,
  input: {
    title?: string;
    content: string;
    mood?: string;
    tags?: string[];
    entryType?: JournalEntryType;
  }
): Promise<JournalEntry> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    const entry = await updateLocalStore((store) => {
      const created: JournalEntry = {
        id: crypto.randomUUID(),
        userId,
        title: input.title ?? "",
        content: input.content,
        mood: input.mood ?? "neutro",
        tags: input.tags ?? [],
        entryType: input.entryType ?? "note",
        createdAt: now,
      };
      store.journalEntries.unshift(created);
      return created;
    });
    await recordModulePresenceBonus(userId, "journal");
    return entry;
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("journal_entries")
    .insert({
      user_id: userId,
      title: input.title ?? "",
      content: input.content,
      mood: input.mood ?? "neutro",
      tags: input.tags ?? [],
      entry_type: input.entryType ?? "note",
    })
    .select("*")
    .single();
  if (error) throw error;
  void recordModulePresenceBonus(userId, "journal").catch(() => {});
  return {
    id: data.id,
    userId: data.user_id,
    title: data.title,
    content: data.content,
    mood: data.mood,
    tags: Array.isArray(data.tags) ? data.tags : [],
    entryType: data.entry_type,
    createdAt: data.created_at,
  };
}

export async function deleteJournalEntry(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.journalEntries = store.journalEntries.filter((j) => j.id !== id);
    });
    return;
  }
  const supabase = await getDb();
  await supabase
    .from("journal_entries")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
}

// --- Weekly Summaries ---
export async function saveWeeklySummary(
  userId: string,
  input: {
    weekStart: string;
    weekEnd: string;
    summaryMarkdown: string;
    metrics: WeeklySummaryMetrics;
  }
): Promise<WeeklySummary> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const summary: WeeklySummary = {
        id: crypto.randomUUID(),
        userId,
        weekStart: input.weekStart,
        weekEnd: input.weekEnd,
        summaryMarkdown: input.summaryMarkdown,
        metrics: input.metrics,
        createdAt: now,
      };
      store.weeklySummaries.unshift(summary);
      return summary;
    });
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("weekly_summaries")
    .insert({
      user_id: userId,
      week_start: input.weekStart,
      week_end: input.weekEnd,
      summary_markdown: input.summaryMarkdown,
      metrics: input.metrics,
    })
    .select("*")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    userId: data.user_id,
    weekStart: data.week_start,
    weekEnd: data.week_end,
    summaryMarkdown: data.summary_markdown,
    metrics: data.metrics,
    createdAt: data.created_at,
  };
}

export async function updateMeal(
  userId: string,
  id: string,
  patch: Partial<{
    name: string;
    mealType: MealType;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }>
): Promise<MealEntry | null> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const m = store.meals.find((item) => item.id === id);
      if (!m) return null;
      if (patch.name !== undefined) m.name = patch.name;
      if (patch.mealType !== undefined) m.mealType = patch.mealType;
      if (patch.calories !== undefined) m.calories = Math.round(patch.calories);
      if (patch.proteinG !== undefined) m.proteinG = Number(patch.proteinG);
      if (patch.carbsG !== undefined) m.carbsG = Number(patch.carbsG);
      if (patch.fatG !== undefined) m.fatG = Number(patch.fatG);
      return m;
    });
  }
  const supabase = await getDb();
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name;
  if (patch.mealType !== undefined) payload.meal_type = patch.mealType;
  if (patch.calories !== undefined) payload.calories = Math.round(patch.calories);
  if (patch.proteinG !== undefined) payload.protein_g = patch.proteinG;
  if (patch.carbsG !== undefined) payload.carbs_g = patch.carbsG;
  if (patch.fatG !== undefined) payload.fat_g = patch.fatG;

  const { data, error } = await supabase
    .from("meals")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error || !data) return null;
  return {
    id: data.id,
    userId: data.user_id,
    name: data.name,
    mealType: data.meal_type,
    calories: data.calories,
    proteinG: Number(data.protein_g),
    carbsG: Number(data.carbs_g),
    fatG: Number(data.fat_g),
    items: Array.isArray(data.items) ? data.items : [],
    imageUrl: data.image_url,
    eatenAt: data.eaten_at,
    createdAt: data.created_at,
  };
}

export async function updateJournalEntry(
  userId: string,
  id: string,
  patch: Partial<{
    title: string;
    content: string;
    mood: string;
    entryType: JournalEntryType;
  }>
): Promise<JournalEntry | null> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const j = store.journalEntries.find((item) => item.id === id);
      if (!j) return null;
      if (patch.title !== undefined) j.title = patch.title;
      if (patch.content !== undefined) j.content = patch.content;
      if (patch.mood !== undefined) j.mood = patch.mood;
      if (patch.entryType !== undefined) j.entryType = patch.entryType;
      return j;
    });
  }
  const supabase = await getDb();
  const payload: Record<string, unknown> = {};
  if (patch.title !== undefined) payload.title = patch.title;
  if (patch.content !== undefined) payload.content = patch.content;
  if (patch.mood !== undefined) payload.mood = patch.mood;
  if (patch.entryType !== undefined) payload.entry_type = patch.entryType;

  const { data, error } = await supabase
    .from("journal_entries")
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
    content: data.content,
    mood: data.mood,
    tags: Array.isArray(data.tags) ? data.tags : [],
    entryType: data.entry_type,
    createdAt: data.created_at,
  };
}

export type ClearableModule =
  | "transactions"
  | "subscriptions"
  | "savings_goals"
  | "credit_cards"
  | "tasks"
  | "reminders"
  | "habits"
  | "meals"
  | "journal_entries";

export async function clearModuleRecords(
  userId: string,
  target: ClearableModule
): Promise<number> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      switch (target) {
        case "transactions": {
          const n = store.transactions.length;
          store.transactions = [];
          return n;
        }
        case "subscriptions": {
          const n = store.subscriptions.length;
          store.subscriptions = [];
          store.billPayments = [];
          return n;
        }
        case "savings_goals": {
          const n = store.savingsGoals.length;
          store.savingsGoals = [];
          return n;
        }
        case "credit_cards": {
          const n = (store.creditCards ?? []).length;
          store.creditCards = [];
          store.cardInvoices = [];
          return n;
        }
        case "tasks": {
          const n = store.tasks.length;
          store.tasks = [];
          return n;
        }
        case "reminders": {
          const n = store.reminders.length;
          store.reminders = [];
          return n;
        }
        case "habits": {
          const n = store.habits.length;
          store.habits = [];
          store.habitLogs = [];
          return n;
        }
        case "meals": {
          const n = store.meals.length;
          store.meals = [];
          return n;
        }
        case "journal_entries": {
          const n = store.journalEntries.length;
          store.journalEntries = [];
          return n;
        }
      }
    });
  }

  const supabase = await getDb();
  const { count } = await supabase
    .from(target)
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId);

  const { error } = await supabase.from(target).delete().eq("user_id", userId);
  if (error) throw error;
  return count ?? 0;
}

// --- Resoluções (Quadros, Nós e Conexões/Setas) ---
export async function createResolutionBoard(
  userId: string,
  input: { title: string; description?: string }
): Promise<ResolutionBoard> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      if (!store.resolutionBoards) store.resolutionBoards = [];
      const board: ResolutionBoard = {
        id: crypto.randomUUID(),
        userId,
        title: input.title,
        description: input.description ?? "",
        createdAt: now,
      };
      store.resolutionBoards.push(board);
      return board;
    });
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("resolution_boards")
    .insert({
      user_id: userId,
      title: input.title,
      description: input.description ?? "",
    })
    .select("*")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    userId: data.user_id,
    title: data.title,
    description: data.description ?? "",
    createdAt: data.created_at,
  };
}

export async function updateResolutionBoard(
  userId: string,
  id: string,
  patch: { title?: string; description?: string }
): Promise<ResolutionBoard | null> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const b = (store.resolutionBoards ?? []).find((x) => x.id === id);
      if (!b) return null;
      if (patch.title !== undefined) b.title = patch.title;
      if (patch.description !== undefined) b.description = patch.description;
      return b;
    });
  }
  const supabase = await getDb();
  const payload: Record<string, unknown> = {};
  if (patch.title !== undefined) payload.title = patch.title;
  if (patch.description !== undefined) payload.description = patch.description;
  const { data, error } = await supabase
    .from("resolution_boards")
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
    createdAt: data.created_at,
  };
}

export async function deleteResolutionBoard(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.resolutionBoards = (store.resolutionBoards ?? []).filter((b) => b.id !== id);
      store.resolutionNodes = (store.resolutionNodes ?? []).filter((n) => n.boardId !== id);
      store.resolutionEdges = (store.resolutionEdges ?? []).filter((e) => e.boardId !== id);
    });
    return;
  }
  const supabase = await getDb();
  await supabase.from("resolution_boards").delete().eq("id", id).eq("user_id", userId);
}

export async function createResolutionNode(
  userId: string,
  input: {
    boardId: string;
    title: string;
    notes?: string;
    kind?: "main" | "sub";
    category?: string;
    color?: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    completed?: boolean;
  }
): Promise<ResolutionNode> {
  const now = new Date().toISOString();
  const kind = input.kind ?? "main";
  const defaultW = kind === "main" ? 290 : 230;
  const defaultH = kind === "main" ? 155 : 118;

  if (isLocalMode(userId)) {
    const node = await updateLocalStore((store) => {
      if (!store.resolutionNodes) store.resolutionNodes = [];
      const created: ResolutionNode = {
        id: crypto.randomUUID(),
        userId,
        boardId: input.boardId,
        title: input.title,
        notes: input.notes ?? "",
        kind,
        category: input.category ?? "Pessoal",
        color: input.color ?? (kind === "main" ? "emerald" : "sky"),
        x: Math.round(input.x ?? 220),
        y: Math.round(input.y ?? 160),
        width: Math.round(input.width ?? defaultW),
        height: Math.round(input.height ?? defaultH),
        completed: Boolean(input.completed ?? false),
        createdAt: now,
        updatedAt: now,
      };
      store.resolutionNodes.push(created);
      return created;
    });
    if (node.completed) {
      await syncResolutionNodeReward(userId, node);
    }
    return node;
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("resolution_nodes")
    .insert({
      user_id: userId,
      board_id: input.boardId,
      title: input.title,
      notes: input.notes ?? "",
      kind,
      category: input.category ?? "Pessoal",
      color: input.color ?? (kind === "main" ? "emerald" : "sky"),
      x: Math.round(input.x ?? 220),
      y: Math.round(input.y ?? 160),
      width: Math.round(input.width ?? defaultW),
      height: Math.round(input.height ?? defaultH),
      completed: Boolean(input.completed ?? false),
    })
    .select("*")
    .single();
  if (error) throw error;
  const createdNode: ResolutionNode = {
    id: data.id,
    userId: data.user_id,
    boardId: data.board_id,
    title: data.title,
    notes: data.notes ?? "",
    kind: data.kind,
    category: data.category,
    color: data.color,
    x: Number(data.x),
    y: Number(data.y),
    width: Number(data.width),
    height: Number(data.height),
    completed: Boolean(data.completed),
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
  if (createdNode.completed) {
    await syncResolutionNodeReward(userId, createdNode);
  }
  return createdNode;
}

export async function updateResolutionNode(
  userId: string,
  id: string,
  patch: Partial<{
    title: string;
    notes: string;
    kind: "main" | "sub";
    category: string;
    color: string;
    x: number;
    y: number;
    width: number;
    height: number;
    completed: boolean;
  }>
): Promise<ResolutionNode | null> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    const updated = await updateLocalStore((store) => {
      const n = (store.resolutionNodes ?? []).find((x) => x.id === id);
      if (!n) return null;
      if (patch.title !== undefined) n.title = patch.title;
      if (patch.notes !== undefined) n.notes = patch.notes;
      if (patch.kind !== undefined) n.kind = patch.kind;
      if (patch.category !== undefined) n.category = patch.category;
      if (patch.color !== undefined) n.color = patch.color;
      if (patch.x !== undefined) n.x = Math.round(patch.x);
      if (patch.y !== undefined) n.y = Math.round(patch.y);
      if (patch.width !== undefined) n.width = Math.max(170, Math.round(patch.width));
      if (patch.height !== undefined) n.height = Math.max(96, Math.round(patch.height));
      if (patch.completed !== undefined) n.completed = patch.completed;
      n.updatedAt = now;
      return { ...n };
    });
    if (updated && (patch.completed !== undefined || patch.kind !== undefined || patch.title !== undefined)) {
      await syncResolutionNodeReward(userId, updated);
    }
    return updated;
  }
  const supabase = await getDb();
  const payload: Record<string, unknown> = { updated_at: now };
  if (patch.title !== undefined) payload.title = patch.title;
  if (patch.notes !== undefined) payload.notes = patch.notes;
  if (patch.kind !== undefined) payload.kind = patch.kind;
  if (patch.category !== undefined) payload.category = patch.category;
  if (patch.color !== undefined) payload.color = patch.color;
  if (patch.x !== undefined) payload.x = Math.round(patch.x);
  if (patch.y !== undefined) payload.y = Math.round(patch.y);
  if (patch.width !== undefined) payload.width = Math.max(170, Math.round(patch.width));
  if (patch.height !== undefined) payload.height = Math.max(96, Math.round(patch.height));
  if (patch.completed !== undefined) payload.completed = patch.completed;

  const { data, error } = await supabase
    .from("resolution_nodes")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error || !data) return null;
  const updatedNode: ResolutionNode = {
    id: data.id,
    userId: data.user_id,
    boardId: data.board_id,
    title: data.title,
    notes: data.notes ?? "",
    kind: data.kind,
    category: data.category,
    color: data.color,
    x: Number(data.x),
    y: Number(data.y),
    width: Number(data.width),
    height: Number(data.height),
    completed: Boolean(data.completed),
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
  if (
    patch.completed !== undefined ||
    (updatedNode.completed && (patch.kind !== undefined || patch.title !== undefined))
  ) {
    await syncResolutionNodeReward(userId, updatedNode);
  }
  return updatedNode;
}

export async function deleteResolutionNode(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.resolutionNodes = (store.resolutionNodes ?? []).filter((n) => n.id !== id);
      store.resolutionEdges = (store.resolutionEdges ?? []).filter(
        (e) => e.sourceNodeId !== id && e.targetNodeId !== id
      );
    });
    return;
  }
  const supabase = await getDb();
  await supabase.from("resolution_nodes").delete().eq("id", id).eq("user_id", userId);
}

export async function createResolutionEdge(
  userId: string,
  input: { boardId: string; sourceNodeId: string; targetNodeId: string }
): Promise<ResolutionEdge> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      if (!store.resolutionEdges) store.resolutionEdges = [];
      const existing = store.resolutionEdges.find(
        (e) =>
          e.sourceNodeId === input.sourceNodeId &&
          e.targetNodeId === input.targetNodeId
      );
      if (existing) return existing;
      const edge: ResolutionEdge = {
        id: crypto.randomUUID(),
        userId,
        boardId: input.boardId,
        sourceNodeId: input.sourceNodeId,
        targetNodeId: input.targetNodeId,
        createdAt: now,
      };
      store.resolutionEdges.push(edge);
      return edge;
    });
  }
  const supabase = await getDb();
  const { data, error } = await supabase
    .from("resolution_edges")
    .upsert(
      {
        user_id: userId,
        board_id: input.boardId,
        source_node_id: input.sourceNodeId,
        target_node_id: input.targetNodeId,
      },
      { onConflict: "source_node_id,target_node_id" }
    )
    .select("*")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    userId: data.user_id,
    boardId: data.board_id,
    sourceNodeId: data.source_node_id,
    targetNodeId: data.target_node_id,
    createdAt: data.created_at,
  };
}

export async function deleteResolutionEdge(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.resolutionEdges = (store.resolutionEdges ?? []).filter((e) => e.id !== id);
    });
    return;
  }
  const supabase = await getDb();
  await supabase.from("resolution_edges").delete().eq("id", id).eq("user_id", userId);
}
