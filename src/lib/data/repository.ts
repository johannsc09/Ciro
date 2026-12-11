import crypto from "node:crypto";
import type {
  AiTone,
  AppStatus,
  BillPayment,
  CalendarEvent,
  CalendarEventKind,
  CardInvoice,
  CardInvoiceItem,
  ChatMessage,
  CreditCard,
  CurrencyCodePref,
  DateFormatPref,
  EquippedCosmetics,
  FinanceScope,
  FocusModule,
  Habit,
  HabitFrequencyType,
  HabitGoalType,
  HabitLog,
  HabitLogStatus,
  HabitWithStats,
  JournalEntry,
  JournalEntryType,
  MealEntry,
  MealFoodItem,
  MealType,
  OverviewPayload,
  RecurrenceDurationUnit,
  RecurrenceEndType,
  RecurrenceFields,
  RecurrenceFrequency,
  ReminderItem,
  ReminderRecurrence,
  ResolutionBoard,
  ResolutionEdge,
  ResolutionNode,
  RoutineBlock,
  RoutineBlockLog,
  RoutineColorVariant,
  RoutineDayOfWeek,
  SavingsGoal,
  Subscription,
  TaskItem,
  TaskOccurrenceLog,
  TaskPriority,
  TaskStatus,
  TimeFormatPref,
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
  addMonthsToKey,
  calculateInstallmentPlan,
  formatMonthKeyShort,
  resolveInvoiceMonthKey,
  type InstallmentInterestMode,
} from "@/lib/finances/card-math";
import {
  computeHabitWithStats,
  convertHabitUnit,
  normalizeUnitAlias,
  resolveLogStatusForQuant,
} from "@/lib/habits/habit-math";
import {
  DEFAULT_CURRENCY_CODE,
  DEFAULT_DATE_FORMAT,
  DEFAULT_TIME_FORMAT,
  VALID_CURRENCY_CODES,
  VALID_DATE_FORMATS,
  VALID_TIME_FORMATS,
} from "@/lib/formatters";
import {
  isValidRoutineColor,
  isValidRoutineDay,
  normalizeTimeHHMM,
} from "@/lib/routine/helpers";
import {
  isRoutineBlockActiveOnDate,
  isValidIsoDateKey,
  normalizeRecurrenceFields,
} from "@/lib/recurrence";
import { isArchivedTaskExpired } from "@/lib/tasks/archive";
import {
  buildHabitLogSourceKey,
  buildResolutionSourceKey,
} from "@/lib/rewards/engine";
import {
  createUserReward,
  deleteUserReward,
  equipUserCosmetics,
  getRewardEventPointsBySourceKey,
  getRewardsOverviewFromContext,
  getRewardsOverviewStandalone,
  hasRewardEventBySourceKey,
  maybeAwardRoutineDailyConsistencyBonus,
  purchaseRareCosmetic,
  recordModulePresenceBonus,
  redeemUserReward,
  syncCalendarEventReward,
  syncHabitLogReward,
  syncResolutionNodeReward,
  syncRoutineBlockRewardEvent,
  syncTaskOccurrenceReward,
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

function mapHabitRow(h: Record<string, any>): Habit {
  const freqType: HabitFrequencyType =
    h.frequency_type === "days" || h.frequency_type === "weekly" || h.frequency_type === "daily"
      ? h.frequency_type
      : h.frequency === "weekly"
        ? "weekly"
        : "daily";
  const freqDays = Array.isArray(h.frequency_days)
    ? h.frequency_days.map(Number).filter((d: number) => d >= 0 && d <= 6)
    : [1, 2, 3, 4, 5];
  const goalType: HabitGoalType = h.goal_type === "quant" ? "quant" : "check";
  return {
    id: h.id,
    userId: h.user_id,
    name: h.name,
    icon: h.icon ?? "sparkles",
    color: h.color ?? "#E2A068",
    frequency: h.frequency === "weekly" ? "weekly" : "daily",
    frequencyType: freqType,
    frequencyDays: freqDays.length > 0 ? freqDays : [1, 2, 3, 4, 5],
    weeklyTarget: Math.min(6, Math.max(1, Number(h.weekly_target ?? 3))),
    goalType,
    targetValue: Math.max(0.01, Number(h.target_value ?? 1)),
    stepValue: Math.max(0.01, Number(h.step_value ?? 1)),
    unit: normalizeUnitAlias(h.unit ?? ""),
    showOnNow: h.show_on_now !== false,
    createdAt: h.created_at,
  };
}

function mapHabitLogRow(l: Record<string, any>): HabitLog {
  const status: HabitLogStatus =
    l.status === "partial" || l.status === "excused" || l.status === "done"
      ? l.status
      : "done";
  return {
    id: l.id,
    userId: l.user_id,
    habitId: l.habit_id,
    completedDate: String(l.completed_date).slice(0, 10),
    progressValue: Number(l.progress_value ?? 1),
    status,
    createdAt: l.created_at,
  };
}

export function computeHabitStats(
  habits: Habit[],
  logs: HabitLog[]
): HabitWithStats[] {
  const today = todayDateKey();
  return habits.map((habit) => computeHabitWithStats(habit, logs, today));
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

function mapProfileRow(p: Record<string, any> | null, userId: string): UserProfile {
  if (!p) {
    return {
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
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
      currencyCode: DEFAULT_CURRENCY_CODE,
      hideZeroCents: false,
      autoArchiveTasks: true,
    };
  }
  const dateFormat = VALID_DATE_FORMATS.includes(p.date_format as DateFormatPref)
    ? (p.date_format as DateFormatPref)
    : DEFAULT_DATE_FORMAT;
  const timeFormat = VALID_TIME_FORMATS.includes(p.time_format as TimeFormatPref)
    ? (p.time_format as TimeFormatPref)
    : DEFAULT_TIME_FORMAT;
  const currencyCode = VALID_CURRENCY_CODES.includes(
    p.currency_code as CurrencyCodePref
  )
    ? (p.currency_code as CurrencyCodePref)
    : DEFAULT_CURRENCY_CODE;
  return {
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
    dateFormat,
    timeFormat,
    currencyCode,
    hideZeroCents: Boolean(p.hide_zero_cents ?? false),
    autoArchiveTasks:
      typeof p.auto_archive_tasks === "boolean" ? p.auto_archive_tasks : true,
  };
}

function mapRecurrenceFromRow(
  row: Record<string, any>,
  defaultFrequency: RecurrenceFrequency
): RecurrenceFields {
  const validFreqs: RecurrenceFrequency[] = [
    "none",
    "daily",
    "weekly",
    "monthly",
    "yearly",
  ];
  const rawFreq = String(row.recurrence_frequency ?? defaultFrequency);
  const recurrenceFrequency: RecurrenceFrequency = validFreqs.includes(
    rawFreq as RecurrenceFrequency
  )
    ? (rawFreq as RecurrenceFrequency)
    : defaultFrequency;

  const validEndTypes: RecurrenceEndType[] = [
    "never",
    "until",
    "count",
    "duration",
  ];
  const rawEndType = String(row.recurrence_end_type ?? "never");
  const recurrenceEndType: RecurrenceEndType = validEndTypes.includes(
    rawEndType as RecurrenceEndType
  )
    ? (rawEndType as RecurrenceEndType)
    : "never";

  const validUnits: RecurrenceDurationUnit[] = [
    "days",
    "weeks",
    "months",
    "years",
  ];
  const rawUnit =
    typeof row.recurrence_duration_unit === "string"
      ? row.recurrence_duration_unit
      : null;
  const recurrenceDurationUnit: RecurrenceDurationUnit | null =
    rawUnit && validUnits.includes(rawUnit as RecurrenceDurationUnit)
      ? (rawUnit as RecurrenceDurationUnit)
      : null;

  const recurrenceWeekdays: RoutineDayOfWeek[] | null = Array.isArray(
    row.recurrence_weekdays
  )
    ? Array.from(
        new Set(
          row.recurrence_weekdays
            .map((d: unknown) => Number(d))
            .filter((d: number): d is RoutineDayOfWeek => isValidRoutineDay(d))
        )
      ).sort((a, b) => a - b)
    : null;

  const recurrenceExcludedDates: string[] = Array.isArray(
    row.recurrence_excluded_dates
  )
    ? row.recurrence_excluded_dates
        .filter((d: unknown): d is string => isValidIsoDateKey(d))
        .map((d: string) => d.slice(0, 10))
    : [];

  return {
    seriesId: typeof row.series_id === "string" ? row.series_id : null,
    recurrenceFrequency,
    recurrenceInterval: Math.max(1, Number(row.recurrence_interval ?? 1) || 1),
    recurrenceWeekdays:
      recurrenceWeekdays && recurrenceWeekdays.length > 0
        ? recurrenceWeekdays
        : null,
    recurrenceStartDate: row.recurrence_start_date
      ? String(row.recurrence_start_date).slice(0, 10)
      : null,
    recurrenceEndType,
    recurrenceEndDate: row.recurrence_end_date
      ? String(row.recurrence_end_date).slice(0, 10)
      : null,
    recurrenceCount:
      row.recurrence_count != null ? Number(row.recurrence_count) : null,
    recurrenceDurationValue:
      row.recurrence_duration_value != null
        ? Number(row.recurrence_duration_value)
        : null,
    recurrenceDurationUnit,
    recurrenceExcludedDates,
  };
}

function appendRecurrenceDbColumns(
  target: Record<string, unknown>,
  fields: Partial<RecurrenceFields>
): void {
  if (fields.seriesId !== undefined) target.series_id = fields.seriesId;
  if (fields.recurrenceFrequency !== undefined) {
    target.recurrence_frequency = fields.recurrenceFrequency;
  }
  if (fields.recurrenceInterval !== undefined) {
    target.recurrence_interval = Math.max(1, Math.floor(fields.recurrenceInterval));
  }
  if (fields.recurrenceWeekdays !== undefined) {
    target.recurrence_weekdays =
      fields.recurrenceWeekdays && fields.recurrenceWeekdays.length > 0
        ? fields.recurrenceWeekdays
        : null;
  }
  if (fields.recurrenceStartDate !== undefined) {
    target.recurrence_start_date = fields.recurrenceStartDate;
  }
  if (fields.recurrenceEndType !== undefined) {
    target.recurrence_end_type = fields.recurrenceEndType;
  }
  if (fields.recurrenceEndDate !== undefined) {
    target.recurrence_end_date = fields.recurrenceEndDate;
  }
  if (fields.recurrenceCount !== undefined) {
    target.recurrence_count = fields.recurrenceCount;
  }
  if (fields.recurrenceDurationValue !== undefined) {
    target.recurrence_duration_value = fields.recurrenceDurationValue;
  }
  if (fields.recurrenceDurationUnit !== undefined) {
    target.recurrence_duration_unit = fields.recurrenceDurationUnit;
  }
  if (fields.recurrenceExcludedDates !== undefined) {
    target.recurrence_excluded_dates = fields.recurrenceExcludedDates;
  }
}

function applyRecurrenceLocalPatch<T extends RecurrenceFields>(
  target: T,
  patch: Partial<RecurrenceFields>
): void {
  if (patch.seriesId !== undefined) target.seriesId = patch.seriesId;
  if (patch.recurrenceFrequency !== undefined) {
    target.recurrenceFrequency = patch.recurrenceFrequency;
  }
  if (patch.recurrenceInterval !== undefined) {
    target.recurrenceInterval = Math.max(1, Math.floor(patch.recurrenceInterval));
  }
  if (patch.recurrenceWeekdays !== undefined) {
    target.recurrenceWeekdays = patch.recurrenceWeekdays;
  }
  if (patch.recurrenceStartDate !== undefined) {
    target.recurrenceStartDate = patch.recurrenceStartDate;
  }
  if (patch.recurrenceEndType !== undefined) {
    target.recurrenceEndType = patch.recurrenceEndType;
  }
  if (patch.recurrenceEndDate !== undefined) {
    target.recurrenceEndDate = patch.recurrenceEndDate;
  }
  if (patch.recurrenceCount !== undefined) {
    target.recurrenceCount = patch.recurrenceCount;
  }
  if (patch.recurrenceDurationValue !== undefined) {
    target.recurrenceDurationValue = patch.recurrenceDurationValue;
  }
  if (patch.recurrenceDurationUnit !== undefined) {
    target.recurrenceDurationUnit = patch.recurrenceDurationUnit;
  }
  if (patch.recurrenceExcludedDates !== undefined) {
    target.recurrenceExcludedDates = patch.recurrenceExcludedDates;
  }
}

function mapTaskRow(t: Record<string, any>): TaskItem {
  return {
    id: t.id,
    userId: t.user_id,
    title: t.title,
    description: t.description ?? "",
    status: t.status as TaskStatus,
    priority: t.priority as TaskPriority,
    dueDate: t.due_date ?? null,
    startTime: t.start_time ? normalizeTimeHHMM(String(t.start_time)) : null,
    endTime: t.end_time ? normalizeTimeHHMM(String(t.end_time)) : null,
    statusNote: typeof t.status_note === "string" ? t.status_note : null,
    archived: Boolean(t.archived ?? false),
    isRoutineBreaker: Boolean(t.is_routine_breaker ?? false),
    ...mapRecurrenceFromRow(t, "none"),
    createdAt: t.created_at,
    updatedAt: t.updated_at,
  };
}

function mapTaskOccurrenceLogRow(l: Record<string, any>): TaskOccurrenceLog {
  return {
    id: l.id,
    userId: l.user_id,
    taskId: l.task_id,
    date: String(l.date).slice(0, 10),
    status: l.status as TaskStatus,
    statusNote: typeof l.status_note === "string" ? l.status_note : null,
    pointsAwarded: Number(l.points_awarded ?? 0),
    createdAt: l.created_at,
    updatedAt: l.updated_at ?? l.created_at,
  };
}

function mapRoutineBlockRow(b: Record<string, any>): RoutineBlock {
  return {
    id: b.id,
    userId: b.user_id,
    dayOfWeek: Number(b.day_of_week) as RoutineDayOfWeek,
    title: b.title,
    startTime: normalizeTimeHHMM(b.start_time),
    endTime: normalizeTimeHHMM(b.end_time),
    colorVariant: isValidRoutineColor(b.color_variant)
      ? b.color_variant
      : "peach",
    notes: b.notes ?? null,
    linkedHabitId: b.linked_habit_id ?? null,
    linkedResolutionId: b.linked_resolution_id ?? null,
    ...mapRecurrenceFromRow(b, "weekly"),
    createdAt: b.created_at,
  };
}

function mapCalendarEventRow(e: Record<string, any>): CalendarEvent {
  const kind = e.kind === "birthday" ? "birthday" : "event";
  return {
    id: e.id,
    userId: e.user_id,
    kind,
    title: e.title,
    eventDate: String(e.event_date).slice(0, 10),
    startTime: e.start_time ? normalizeTimeHHMM(String(e.start_time)) : null,
    endTime: e.end_time ? normalizeTimeHHMM(String(e.end_time)) : null,
    allDay: Boolean(e.all_day ?? false),
    colorVariant: isValidRoutineColor(e.color_variant)
      ? e.color_variant
      : kind === "birthday"
        ? "lavender"
        : "peach",
    notes: typeof e.notes === "string" ? e.notes : null,
    completed: Boolean(e.completed ?? false),
    pointsAwarded: Number(e.points_awarded ?? 0),
    ...mapRecurrenceFromRow(e, kind === "birthday" ? "yearly" : "none"),
    createdAt: e.created_at,
    updatedAt: e.updated_at ?? e.created_at,
  };
}

export interface PromptContextPayload {
  profile: UserProfile;
  habits: HabitWithStats[];
  routineBlocks: RoutineBlock[];
  todayRoutineLogs: RoutineBlockLog[];
  calendarEvents: CalendarEvent[];
}

export async function getPromptContext(
  userId: string
): Promise<PromptContextPayload> {
  const today = todayDateKey();
  if (isLocalMode(userId)) {
    const store = readLocalStore();
    return {
      profile: store.profile,
      habits: computeHabitStats(store.habits, store.habitLogs),
      routineBlocks: [...(store.routineBlocks ?? [])].sort((a, b) => {
        if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
        return a.startTime.localeCompare(b.startTime);
      }),
      todayRoutineLogs: (store.routineBlockLogs ?? []).filter(
        (l) => l.date === today
      ),
      calendarEvents: [...(store.calendarEvents ?? [])].sort((a, b) =>
        a.eventDate.localeCompare(b.eventDate)
      ),
    };
  }

  const supabase = await getDb();
  const [
    profileRes,
    habitsRes,
    habitLogsRes,
    routineBlocksRes,
    todayRoutineLogsRes,
    calendarEventsRes,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase.from("habit_logs").select("*").eq("user_id", userId),
    supabase
      .from("routine_blocks")
      .select("*")
      .eq("user_id", userId)
      .order("day_of_week", { ascending: true })
      .order("start_time", { ascending: true }),
    supabase
      .from("routine_block_logs")
      .select("*")
      .eq("user_id", userId)
      .eq("date", today),
    supabase
      .from("calendar_events")
      .select("*")
      .eq("user_id", userId)
      .order("event_date", { ascending: true })
      .limit(300),
  ]);

  const profile = mapProfileRow(profileRes.data, userId);

  const habits: Habit[] = (habitsRes.data ?? []).map((h) => mapHabitRow(h));

  const habitLogs: HabitLog[] = (habitLogsRes.data ?? []).map((l) =>
    mapHabitLogRow(l)
  );

  const routineBlocks: RoutineBlock[] = (
    routineBlocksRes.error ? [] : routineBlocksRes.data ?? []
  ).map((b) => mapRoutineBlockRow(b));

  const todayRoutineLogs: RoutineBlockLog[] = (
    todayRoutineLogsRes.error ? [] : todayRoutineLogsRes.data ?? []
  ).map((l) => ({
    id: l.id,
    userId: l.user_id,
    blockId: l.block_id,
    date: String(l.date).slice(0, 10),
    completed: Boolean(l.completed),
    pointsAwarded: Number(l.points_awarded ?? 0),
    createdAt: l.created_at,
  }));

  const calendarEvents: CalendarEvent[] = (
    calendarEventsRes.error ? [] : calendarEventsRes.data ?? []
  ).map((e) => mapCalendarEventRow(e));

  return {
    profile,
    habits: computeHabitStats(habits, habitLogs),
    routineBlocks,
    todayRoutineLogs,
    calendarEvents,
  };
}

export async function getOverview(
  userId: string,
  appStatus: AppStatus
): Promise<OverviewPayload> {
  if (isLocalMode(userId)) {
    const store = readLocalStore();
    const todayKey = todayDateKey();
    const autoArchiveLocal = store.profile.autoArchiveTasks ?? true;
    const expiredLocalIds = store.tasks
      .filter((t) => isArchivedTaskExpired(t, autoArchiveLocal, todayKey))
      .map((t) => t.id);
    if (expiredLocalIds.length > 0) {
      const expSet = new Set(expiredLocalIds);
      store.tasks = store.tasks.filter((t) => !expSet.has(t.id));
      void deleteTasksBatch(userId, expiredLocalIds).catch(() => {});
    }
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
      cardInvoiceItems: [...(store.cardInvoiceItems ?? [])].sort((a, b) =>
        b.purchasedAt.localeCompare(a.purchasedAt)
      ),
      habits: computeHabitStats(store.habits, store.habitLogs),
      tasks: [...store.tasks].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
      taskOccurrenceLogs: [...(store.taskOccurrenceLogs ?? [])].sort((a, b) =>
        b.date.localeCompare(a.date)
      ),
      calendarEvents: [...(store.calendarEvents ?? [])].sort((a, b) =>
        a.eventDate.localeCompare(b.eventDate)
      ),
      routineBlocks: [...(store.routineBlocks ?? [])].sort((a, b) => {
        if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
        return a.startTime.localeCompare(b.startTime);
      }),
      routineBlockLogs: [...(store.routineBlockLogs ?? [])].sort((a, b) =>
        b.date.localeCompare(a.date)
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
    invoiceItemsRes,
    habitsRes,
    habitLogsRes,
    tasksRes,
    taskOccurrenceLogsRes,
    calendarEventsRes,
    routineBlocksRes,
    routineBlockLogsRes,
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
      .from("card_invoice_items")
      .select("*")
      .eq("user_id", userId)
      .order("purchased_at", { ascending: false }),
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
      .from("task_occurrence_logs")
      .select("*")
      .eq("user_id", userId)
      .order("date", { ascending: false })
      .limit(800),
    supabase
      .from("calendar_events")
      .select("*")
      .eq("user_id", userId)
      .order("event_date", { ascending: true })
      .limit(500),
    supabase
      .from("routine_blocks")
      .select("*")
      .eq("user_id", userId)
      .order("day_of_week", { ascending: true })
      .order("start_time", { ascending: true }),
    supabase
      .from("routine_block_logs")
      .select("*")
      .eq("user_id", userId)
      .order("date", { ascending: false })
      .limit(500),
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

  const profile = mapProfileRow(profileRes.data, userId);

  const habits: Habit[] = (habitsRes.data ?? []).map((h) => mapHabitRow(h));

  const habitLogs: HabitLog[] = (habitLogsRes.data ?? []).map((l) =>
    mapHabitLogRow(l)
  );

  const rawTasksList: TaskItem[] = (tasksRes.data ?? []).map((t) =>
    mapTaskRow(t)
  );
  const todayKey = todayDateKey();
  const autoArchivePref = profile.autoArchiveTasks ?? true;
  const expiredArchivedIds = rawTasksList
    .filter((t) => isArchivedTaskExpired(t, autoArchivePref, todayKey))
    .map((t) => t.id);
  const expiredSet = new Set(expiredArchivedIds);
  const tasksList: TaskItem[] =
    expiredArchivedIds.length > 0
      ? rawTasksList.filter((t) => !expiredSet.has(t.id))
      : rawTasksList;
  if (expiredArchivedIds.length > 0) {
    void supabase
      .from("tasks")
      .delete()
      .eq("user_id", userId)
      .in("id", expiredArchivedIds)
      .then(() => undefined, () => undefined);
  }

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
      cardInvoiceId: t.card_invoice_id ?? null,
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
        manualAmount: Number(inv.manual_amount ?? inv.amount ?? 0),
        paidAmount: Number(inv.paid_amount ?? (inv.paid ? inv.amount ?? 0 : 0)),
        paid: Boolean(inv.paid),
        updatedAt: inv.updated_at,
      })
    ),
    cardInvoiceItems: (invoiceItemsRes.error ? [] : invoiceItemsRes.data ?? []).map(
      (item): CardInvoiceItem => ({
        id: item.id,
        userId: item.user_id,
        cardId: item.card_id,
        monthKey: item.month_key,
        installmentGroupId: item.installment_group_id ?? null,
        installmentNumber: Number(item.installment_number ?? 1),
        installmentTotal: Number(item.installment_total ?? 1),
        amount: Number(item.amount ?? 0),
        category: item.category ?? "Outros",
        description: item.description ?? "",
        purchasedAt: item.purchased_at,
        createdAt: item.created_at,
      })
    ),
    habits: computeHabitStats(habits, habitLogs),
    tasks: tasksList,
    taskOccurrenceLogs: (
      taskOccurrenceLogsRes.error ? [] : taskOccurrenceLogsRes.data ?? []
    ).map((l) => mapTaskOccurrenceLogRow(l)),
    calendarEvents: (
      calendarEventsRes.error ? [] : calendarEventsRes.data ?? []
    ).map((e) => mapCalendarEventRow(e)),
    routineBlocks: (
      routineBlocksRes.error ? [] : routineBlocksRes.data ?? []
    ).map((b) => mapRoutineBlockRow(b)),
    routineBlockLogs: (
      routineBlockLogsRes.error ? [] : routineBlockLogsRes.data ?? []
    ).map(
      (l): RoutineBlockLog => ({
        id: l.id,
        userId: l.user_id,
        blockId: l.block_id,
        date: String(l.date).slice(0, 10),
        completed: Boolean(l.completed),
        pointsAwarded: Number(l.points_awarded ?? 0),
        createdAt: l.created_at,
      })
    ),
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
    cardInvoiceId?: string | null;
    occurredAt?: string;
    skipGoalSync?: boolean;
    skipInvoiceSync?: boolean;
  }
): Promise<Transaction> {
  const now = new Date().toISOString();
  const occurredAt = input.occurredAt ?? now;
  const cardInvoiceId = input.cardInvoiceId ? String(input.cardInvoiceId) : null;
  const savingsGoalId = cardInvoiceId
    ? null
    : input.savingsGoalId
      ? String(input.savingsGoalId)
      : null;
  const subscriptionId =
    cardInvoiceId || savingsGoalId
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
        cardInvoiceId,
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
    if (!input.skipInvoiceSync && cardInvoiceId) {
      await recalculateCardInvoicePaid(userId, cardInvoiceId);
    }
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
      card_invoice_id: cardInvoiceId,
      occurred_at: occurredAt,
    })
    .select("*")
    .single();
  if (error) throw error;

  if (!input.skipGoalSync && savingsGoalId) {
    const delta = goalDeltaForTransaction(input.type, Number(input.amount), savingsGoalId);
    await applySavingsGoalDelta(userId, savingsGoalId, delta);
  }
  if (!input.skipInvoiceSync && cardInvoiceId) {
    await recalculateCardInvoicePaid(userId, cardInvoiceId);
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
    cardInvoiceId: data.card_invoice_id ?? null,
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
    cardInvoiceId: string | null;
    occurredAt: string;
  }>
): Promise<Transaction | null> {
  if (isLocalMode(userId)) {
    let prevInvoiceId: string | null = null;
    let nextInvoiceId: string | null = null;
    const updated = await updateLocalStore((store) => {
      const tx = store.transactions.find((t) => t.id === id);
      if (!tx) return null;

      const prevType = tx.type;
      const prevAmount = Number(tx.amount);
      const prevGoalId = tx.savingsGoalId ?? null;
      prevInvoiceId = tx.cardInvoiceId ?? null;

      if (patch.scope !== undefined) tx.scope = patch.scope;
      if (patch.type !== undefined) tx.type = patch.type;
      if (patch.amount !== undefined) tx.amount = Number(patch.amount);
      if (patch.category !== undefined) tx.category = patch.category;
      if (patch.description !== undefined) tx.description = patch.description;
      if (patch.cardInvoiceId !== undefined) {
        tx.cardInvoiceId = patch.cardInvoiceId;
        if (patch.cardInvoiceId) {
          tx.subscriptionId = null;
          tx.savingsGoalId = null;
        }
      }
      if (patch.savingsGoalId !== undefined) {
        tx.savingsGoalId = patch.savingsGoalId;
        if (patch.savingsGoalId) {
          tx.subscriptionId = null;
          tx.cardInvoiceId = null;
        }
      }
      if (patch.subscriptionId !== undefined) {
        tx.subscriptionId = patch.subscriptionId;
        if (patch.subscriptionId) {
          tx.savingsGoalId = null;
          tx.cardInvoiceId = null;
        }
      }
      if (patch.occurredAt !== undefined) tx.occurredAt = patch.occurredAt;

      nextInvoiceId = tx.cardInvoiceId ?? null;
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

      return { ...tx };
    });
    if (prevInvoiceId) await recalculateCardInvoicePaid(userId, prevInvoiceId);
    if (nextInvoiceId && nextInvoiceId !== prevInvoiceId) {
      await recalculateCardInvoicePaid(userId, nextInvoiceId);
    }
    return updated;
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
  if (patch.cardInvoiceId !== undefined) {
    payload.card_invoice_id = patch.cardInvoiceId;
    if (patch.cardInvoiceId) {
      payload.subscription_id = null;
      payload.savings_goal_id = null;
    }
  }
  if (patch.savingsGoalId !== undefined) {
    payload.savings_goal_id = patch.savingsGoalId;
    if (patch.savingsGoalId) {
      payload.subscription_id = null;
      payload.card_invoice_id = null;
    }
  }
  if (patch.subscriptionId !== undefined) {
    payload.subscription_id = patch.subscriptionId;
    if (patch.subscriptionId) {
      payload.savings_goal_id = null;
      payload.card_invoice_id = null;
    }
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

  const prevInvoiceId: string | null = existing.card_invoice_id ?? null;
  const nextInvoiceId: string | null = data.card_invoice_id ?? null;
  if (prevInvoiceId) await recalculateCardInvoicePaid(userId, prevInvoiceId);
  if (nextInvoiceId && nextInvoiceId !== prevInvoiceId) {
    await recalculateCardInvoicePaid(userId, nextInvoiceId);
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
    cardInvoiceId: data.card_invoice_id ?? null,
    occurredAt: data.occurred_at,
    createdAt: data.created_at,
  };
}

export async function deleteTransaction(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    let linkedInvoiceId: string | null = null;
    await updateLocalStore((store) => {
      const existing = store.transactions.find((t) => t.id === id);
      if (existing?.savingsGoalId) {
        const delta = goalDeltaForTransaction(existing.type, Number(existing.amount), existing.savingsGoalId);
        const g = store.savingsGoals.find((item) => item.id === existing.savingsGoalId);
        if (g) g.currentAmount = Math.max(0, Number(g.currentAmount) - delta);
      }
      if (existing?.cardInvoiceId) {
        linkedInvoiceId = existing.cardInvoiceId;
      }
      store.transactions = store.transactions.filter((t) => t.id !== id);
    });
    if (linkedInvoiceId) {
      await recalculateCardInvoicePaid(userId, linkedInvoiceId);
    }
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
  if (existing?.card_invoice_id) {
    await recalculateCardInvoicePaid(userId, existing.card_invoice_id);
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
      const removedInvoiceIds = new Set(
        (store.cardInvoices ?? [])
          .filter((inv) => inv.cardId === id)
          .map((inv) => inv.id)
      );
      store.creditCards = (store.creditCards ?? []).filter((c) => c.id !== id);
      store.cardInvoices = (store.cardInvoices ?? []).filter((inv) => inv.cardId !== id);
      store.cardInvoiceItems = (store.cardInvoiceItems ?? []).filter(
        (item) => item.cardId !== id
      );
      for (const tx of store.transactions) {
        if (tx.cardInvoiceId && removedInvoiceIds.has(tx.cardInvoiceId)) {
          tx.cardInvoiceId = null;
        }
      }
    });
    return;
  }
  const supabase = await getDb();
  await supabase.from("credit_cards").delete().eq("id", id).eq("user_id", userId);
}

function mapCardInvoiceRow(data: Record<string, unknown>): CardInvoice {
  const amount = Number(data.amount ?? 0);
  const manualAmount = Number(data.manual_amount ?? amount);
  const paid = Boolean(data.paid);
  const paidAmount = Number(data.paid_amount ?? (paid ? amount : 0));
  return {
    id: String(data.id),
    userId: String(data.user_id),
    cardId: String(data.card_id),
    monthKey: String(data.month_key),
    amount,
    manualAmount,
    paidAmount,
    paid,
    updatedAt: String(data.updated_at),
  };
}

function mapCardInvoiceItemRow(data: Record<string, unknown>): CardInvoiceItem {
  return {
    id: String(data.id),
    userId: String(data.user_id),
    cardId: String(data.card_id),
    monthKey: String(data.month_key),
    installmentGroupId:
      typeof data.installment_group_id === "string"
        ? data.installment_group_id
        : null,
    installmentNumber: Number(data.installment_number ?? 1),
    installmentTotal: Number(data.installment_total ?? 1),
    amount: Number(data.amount ?? 0),
    category: String(data.category ?? "Outros"),
    description: String(data.description ?? ""),
    purchasedAt: String(data.purchased_at),
    createdAt: String(data.created_at),
  };
}

export async function recalculateCardInvoicePaid(
  userId: string,
  invoiceId: string
): Promise<CardInvoice | null> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const inv = (store.cardInvoices ?? []).find((i) => i.id === invoiceId);
      if (!inv) return null;
      const paidSum = Number(
        store.transactions
          .filter((t) => t.cardInvoiceId === invoiceId && t.type === "expense")
          .reduce((s, t) => s + Number(t.amount), 0)
          .toFixed(2)
      );
      inv.paidAmount = paidSum;
      inv.paid = paidSum > 0 && inv.amount > 0 && paidSum >= inv.amount - 0.005;
      inv.updatedAt = now;
      return { ...inv };
    });
  }

  const supabase = await getDb();
  const [{ data: inv }, { data: txs }] = await Promise.all([
    supabase
      .from("card_invoices")
      .select("*")
      .eq("id", invoiceId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("transactions")
      .select("amount, type")
      .eq("card_invoice_id", invoiceId)
      .eq("user_id", userId),
  ]);
  if (!inv) return null;
  const paidSum = Number(
    (txs ?? [])
      .filter((t) => t.type === "expense")
      .reduce((s, t) => s + Number(t.amount ?? 0), 0)
      .toFixed(2)
  );
  const amount = Number(inv.amount ?? 0);
  const paid = paidSum > 0 && amount > 0 && paidSum >= amount - 0.005;
  const { data: updated, error } = await supabase
    .from("card_invoices")
    .update({ paid_amount: paidSum, paid, updated_at: now })
    .eq("id", invoiceId)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error || !updated) return null;
  return mapCardInvoiceRow(updated);
}

export async function recalculateCardInvoiceTotal(
  userId: string,
  cardId: string,
  monthKey: string
): Promise<CardInvoice> {
  const now = new Date().toISOString();
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      if (!store.cardInvoices) store.cardInvoices = [];
      if (!store.cardInvoiceItems) store.cardInvoiceItems = [];
      const itemsSum = Number(
        store.cardInvoiceItems
          .filter((i) => i.cardId === cardId && i.monthKey === monthKey)
          .reduce((s, i) => s + Number(i.amount), 0)
          .toFixed(2)
      );
      const existing = store.cardInvoices.find(
        (inv) => inv.cardId === cardId && inv.monthKey === monthKey
      );
      const manualAmount = existing ? Number(existing.manualAmount ?? 0) : 0;
      const nextAmount = Number(Math.max(0, itemsSum + manualAmount).toFixed(2));
      if (existing) {
        existing.amount = nextAmount;
        if (existing.paidAmount > 0) {
          existing.paid = nextAmount > 0 && existing.paidAmount >= nextAmount - 0.005;
        } else if (nextAmount === 0) {
          existing.paid = false;
        }
        existing.updatedAt = now;
        return { ...existing };
      }
      const created: CardInvoice = {
        id: crypto.randomUUID(),
        userId,
        cardId,
        monthKey,
        amount: nextAmount,
        manualAmount: 0,
        paidAmount: 0,
        paid: false,
        updatedAt: now,
      };
      store.cardInvoices.push(created);
      return { ...created };
    });
  }

  const supabase = await getDb();
  const [{ data: existing }, { data: items }] = await Promise.all([
    supabase
      .from("card_invoices")
      .select("*")
      .eq("card_id", cardId)
      .eq("month_key", monthKey)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("card_invoice_items")
      .select("amount")
      .eq("card_id", cardId)
      .eq("month_key", monthKey)
      .eq("user_id", userId),
  ]);

  const itemsSum = Number(
    (items ?? [])
      .reduce((s, i) => s + Number(i.amount ?? 0), 0)
      .toFixed(2)
  );
  const manualAmount = existing ? Number(existing.manual_amount ?? 0) : 0;
  const paidAmount = existing ? Number(existing.paid_amount ?? 0) : 0;
  const nextAmount = Number(Math.max(0, itemsSum + manualAmount).toFixed(2));
  let nextPaid = existing ? Boolean(existing.paid) : false;
  if (paidAmount > 0) {
    nextPaid = nextAmount > 0 && paidAmount >= nextAmount - 0.005;
  } else if (nextAmount === 0) {
    nextPaid = false;
  }

  const { data, error } = await supabase
    .from("card_invoices")
    .upsert(
      {
        user_id: userId,
        card_id: cardId,
        month_key: monthKey,
        amount: nextAmount,
        manual_amount: manualAmount,
        paid_amount: paidAmount,
        paid: nextPaid,
        updated_at: now,
      },
      { onConflict: "card_id,month_key" }
    )
    .select("*")
    .single();
  if (error) throw error;
  return mapCardInvoiceRow(data);
}

export async function upsertCardInvoice(
  userId: string,
  cardId: string,
  monthKey: string,
  input: {
    amount?: number;
    manualAmount?: number;
    paid?: boolean;
    payAmount?: number;
    paidAt?: string;
    recordTransaction?: boolean;
  }
): Promise<CardInvoice> {
  const now = new Date().toISOString();

  if (isLocalMode(userId)) {
    let txToCreate: {
      scope: FinanceScope;
      amount: number;
      description: string;
      invoiceId: string;
      occurredAt: string;
    } | null = null;

    const result = await updateLocalStore((store) => {
      if (!store.cardInvoices) store.cardInvoices = [];
      if (!store.cardInvoiceItems) store.cardInvoiceItems = [];
      const card = (store.creditCards ?? []).find((c) => c.id === cardId);
      const itemsSum = Number(
        store.cardInvoiceItems
          .filter((i) => i.cardId === cardId && i.monthKey === monthKey)
          .reduce((s, i) => s + Number(i.amount), 0)
          .toFixed(2)
      );

      let existing = store.cardInvoices.find(
        (inv) => inv.cardId === cardId && inv.monthKey === monthKey
      );
      if (!existing) {
        existing = {
          id: crypto.randomUUID(),
          userId,
          cardId,
          monthKey,
          amount: itemsSum,
          manualAmount: 0,
          paidAmount: 0,
          paid: false,
          updatedAt: now,
        };
        store.cardInvoices.push(existing);
      }

      if (input.manualAmount !== undefined) {
        existing.manualAmount = Number(Number(input.manualAmount).toFixed(2));
        existing.amount = Number(Math.max(0, itemsSum + existing.manualAmount).toFixed(2));
      } else if (input.amount !== undefined) {
        const targetAmount = Math.max(0, Number(input.amount));
        existing.manualAmount = Number((targetAmount - itemsSum).toFixed(2));
        existing.amount = Number(targetAmount.toFixed(2));
      }

      if (input.paid === false) {
        // Reabrir fatura: remove pagamentos vinculados no extrato
        store.transactions = store.transactions.filter(
          (t) => t.cardInvoiceId !== existing!.id
        );
        existing.paidAmount = 0;
        existing.paid = false;
      } else if (
        input.paid === true ||
        (typeof input.payAmount === "number" && input.payAmount > 0)
      ) {
        const remaining = Math.max(0, Number((existing.amount - existing.paidAmount).toFixed(2)));
        const paymentVal =
          typeof input.payAmount === "number"
            ? Math.max(0, Number(input.payAmount))
            : remaining > 0
              ? remaining
              : existing.amount;

        if (paymentVal > 0) {
          existing.paidAmount = Number((existing.paidAmount + paymentVal).toFixed(2));
        }
        existing.paid =
          existing.amount > 0
            ? existing.paidAmount >= existing.amount - 0.005
            : Boolean(input.paid);

        if (input.recordTransaction && paymentVal > 0) {
          txToCreate = {
            scope: card?.scope ?? "personal",
            amount: paymentVal,
            description: `Pagamento fatura ${card?.name ?? "Cartão"} (${formatMonthKeyShort(monthKey)})`,
            invoiceId: existing.id,
            occurredAt: input.paidAt ?? now,
          };
        }
      }

      existing.updatedAt = now;
      return { ...existing };
    });

    if (txToCreate) {
      const txPayload = txToCreate as {
        scope: FinanceScope;
        amount: number;
        description: string;
        invoiceId: string;
        occurredAt: string;
      };
      await createTransaction(userId, {
        scope: txPayload.scope,
        type: "expense",
        amount: txPayload.amount,
        category: "Cartão de crédito",
        description: txPayload.description,
        cardInvoiceId: txPayload.invoiceId,
        occurredAt: txPayload.occurredAt,
        skipInvoiceSync: true,
      });
    }

    return result;
  }

  const supabase = await getDb();
  const [{ data: existing }, { data: items }, { data: card }] = await Promise.all([
    supabase
      .from("card_invoices")
      .select("*")
      .eq("card_id", cardId)
      .eq("month_key", monthKey)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("card_invoice_items")
      .select("amount")
      .eq("card_id", cardId)
      .eq("month_key", monthKey)
      .eq("user_id", userId),
    supabase
      .from("credit_cards")
      .select("name, scope")
      .eq("id", cardId)
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  const itemsSum = Number(
    (items ?? []).reduce((s, i) => s + Number(i.amount ?? 0), 0).toFixed(2)
  );
  let manualAmount = existing ? Number(existing.manual_amount ?? 0) : 0;
  let amount = existing ? Number(existing.amount ?? itemsSum) : itemsSum;
  let paidAmount = existing ? Number(existing.paid_amount ?? (existing.paid ? amount : 0)) : 0;
  let paid = existing ? Boolean(existing.paid) : false;

  if (input.manualAmount !== undefined) {
    manualAmount = Number(Number(input.manualAmount).toFixed(2));
    amount = Number(Math.max(0, itemsSum + manualAmount).toFixed(2));
  } else if (input.amount !== undefined) {
    amount = Number(Math.max(0, Number(input.amount)).toFixed(2));
    manualAmount = Number((amount - itemsSum).toFixed(2));
  }

  let paymentToRecord = 0;

  if (input.paid === false) {
    if (existing?.id) {
      await supabase
        .from("transactions")
        .delete()
        .eq("card_invoice_id", existing.id)
        .eq("user_id", userId);
    }
    paidAmount = 0;
    paid = false;
  } else if (
    input.paid === true ||
    (typeof input.payAmount === "number" && input.payAmount > 0)
  ) {
    const remaining = Math.max(0, Number((amount - paidAmount).toFixed(2)));
    const paymentVal =
      typeof input.payAmount === "number"
        ? Math.max(0, Number(input.payAmount))
        : remaining > 0
          ? remaining
          : amount;

    if (paymentVal > 0) {
      paidAmount = Number((paidAmount + paymentVal).toFixed(2));
    }
    paid = amount > 0 ? paidAmount >= amount - 0.005 : Boolean(input.paid);
    if (input.recordTransaction && paymentVal > 0) {
      paymentToRecord = paymentVal;
    }
  }

  const { data, error } = await supabase
    .from("card_invoices")
    .upsert(
      {
        user_id: userId,
        card_id: cardId,
        month_key: monthKey,
        amount,
        manual_amount: manualAmount,
        paid_amount: paidAmount,
        paid,
        updated_at: now,
      },
      { onConflict: "card_id,month_key" }
    )
    .select("*")
    .single();
  if (error) throw error;

  const saved = mapCardInvoiceRow(data);

  if (paymentToRecord > 0) {
    await createTransaction(userId, {
      scope: card?.scope === "business" ? "business" : "personal",
      type: "expense",
      amount: paymentToRecord,
      category: "Cartão de crédito",
      description: `Pagamento fatura ${card?.name ?? "Cartão"} (${formatMonthKeyShort(monthKey)})`,
      cardInvoiceId: saved.id,
      occurredAt: input.paidAt ?? now,
      skipInvoiceSync: true,
    });
  }

  return saved;
}

export async function createCardInvoiceItems(
  userId: string,
  input: {
    cardId: string;
    description: string;
    category?: string;
    principalAmount: number;
    installments?: number;
    interestRate?: number;
    interestMode?: InstallmentInterestMode;
    firstMonthKey?: string;
    purchasedAt?: string;
  }
): Promise<{
  items: CardInvoiceItem[];
  invoices: CardInvoice[];
  plan: ReturnType<typeof calculateInstallmentPlan>;
}> {
  const now = new Date().toISOString();
  const purchasedAt = input.purchasedAt ?? now;
  const category = (input.category || "Outros").trim() || "Outros";
  const description = input.description.trim();

  const plan = calculateInstallmentPlan({
    principalAmount: input.principalAmount,
    installments: input.installments ?? 1,
    interestRate: input.interestRate ?? 0,
    interestMode: input.interestMode ?? "monthly",
  });

  let firstMonthKey = input.firstMonthKey?.trim();
  if (!firstMonthKey) {
    let closingDay = 1;
    if (isLocalMode(userId)) {
      const store = readLocalStore();
      const card = (store.creditCards ?? []).find((c) => c.id === input.cardId);
      closingDay = card?.closingDay ?? 1;
    } else {
      const supabase = await getDb();
      const { data: card } = await supabase
        .from("credit_cards")
        .select("closing_day")
        .eq("id", input.cardId)
        .eq("user_id", userId)
        .maybeSingle();
      closingDay = card?.closing_day ?? 1;
    }
    firstMonthKey = resolveInvoiceMonthKey(purchasedAt, closingDay);
  }

  const groupId = plan.installments > 1 ? crypto.randomUUID() : null;
  const affectedMonths: string[] = [];

  if (isLocalMode(userId)) {
    const createdItems = await updateLocalStore((store) => {
      if (!store.cardInvoiceItems) store.cardInvoiceItems = [];
      const batch: CardInvoiceItem[] = plan.installmentAmounts.map((amt, idx) => {
        const mk = addMonthsToKey(firstMonthKey!, idx);
        affectedMonths.push(mk);
        return {
          id: crypto.randomUUID(),
          userId,
          cardId: input.cardId,
          monthKey: mk,
          installmentGroupId: groupId,
          installmentNumber: idx + 1,
          installmentTotal: plan.installments,
          amount: amt,
          category,
          description,
          purchasedAt,
          createdAt: now,
        };
      });
      store.cardInvoiceItems.unshift(...batch);
      return batch;
    });

    const invoices: CardInvoice[] = [];
    for (const mk of affectedMonths) {
      invoices.push(await recalculateCardInvoiceTotal(userId, input.cardId, mk));
    }
    await recordModulePresenceBonus(userId, "finances");
    return { items: createdItems, invoices, plan };
  }

  const supabase = await getDb();
  const rows = plan.installmentAmounts.map((amt, idx) => {
    const mk = addMonthsToKey(firstMonthKey!, idx);
    affectedMonths.push(mk);
    return {
      user_id: userId,
      card_id: input.cardId,
      month_key: mk,
      installment_group_id: groupId,
      installment_number: idx + 1,
      installment_total: plan.installments,
      amount: amt,
      category,
      description,
      purchased_at: purchasedAt,
    };
  });

  const { data, error } = await supabase
    .from("card_invoice_items")
    .insert(rows)
    .select("*");
  if (error) throw error;

  const items = (data ?? []).map(mapCardInvoiceItemRow);
  const invoices = await Promise.all(
    affectedMonths.map((mk) =>
      recalculateCardInvoiceTotal(userId, input.cardId, mk)
    )
  );
  void recordModulePresenceBonus(userId, "finances").catch(() => {});
  return { items, invoices, plan };
}

export async function updateCardInvoiceItem(
  userId: string,
  id: string,
  patch: Partial<{
    description: string;
    category: string;
    amount: number;
    purchasedAt: string;
    monthKey: string;
  }>
): Promise<{ item: CardInvoiceItem; invoices: CardInvoice[] } | null> {
  if (isLocalMode(userId)) {
    let cardId = "";
    const months = new Set<string>();
    const updated = await updateLocalStore((store) => {
      const target = (store.cardInvoiceItems ?? []).find((i) => i.id === id);
      if (!target) return null;
      cardId = target.cardId;
      months.add(target.monthKey);
      if (patch.description !== undefined) target.description = patch.description.trim();
      if (patch.category !== undefined) target.category = patch.category.trim() || "Outros";
      if (patch.amount !== undefined) target.amount = Math.max(0.01, Number(patch.amount));
      if (patch.purchasedAt !== undefined) target.purchasedAt = patch.purchasedAt;
      if (patch.monthKey !== undefined) {
        target.monthKey = patch.monthKey;
        months.add(target.monthKey);
      }
      return { ...target };
    });
    if (!updated) return null;
    const invoices: CardInvoice[] = [];
    for (const mk of months) {
      invoices.push(await recalculateCardInvoiceTotal(userId, cardId, mk));
    }
    return { item: updated, invoices };
  }

  const supabase = await getDb();
  const { data: existing } = await supabase
    .from("card_invoice_items")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!existing) return null;

  const payload: Record<string, unknown> = {};
  if (patch.description !== undefined) payload.description = patch.description.trim();
  if (patch.category !== undefined) payload.category = patch.category.trim() || "Outros";
  if (patch.amount !== undefined) payload.amount = Math.max(0.01, Number(patch.amount));
  if (patch.purchasedAt !== undefined) payload.purchased_at = patch.purchasedAt;
  if (patch.monthKey !== undefined) payload.month_key = patch.monthKey;

  const { data, error } = await supabase
    .from("card_invoice_items")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error || !data) return null;

  const item = mapCardInvoiceItemRow(data);
  const months = new Set<string>([String(existing.month_key), item.monthKey]);
  const invoices = await Promise.all(
    Array.from(months).map((mk) =>
      recalculateCardInvoiceTotal(userId, item.cardId, mk)
    )
  );
  return { item, invoices };
}

export async function deleteCardInvoiceItem(
  userId: string,
  id: string,
  scope: "single" | "future" | "all" = "single"
): Promise<{ deletedCount: number; invoices: CardInvoice[] }> {
  if (isLocalMode(userId)) {
    let cardId = "";
    const affectedMonths = new Set<string>();
    let deletedCount = 0;

    await updateLocalStore((store) => {
      const items = store.cardInvoiceItems ?? [];
      const target = items.find((i) => i.id === id);
      if (!target) return;
      cardId = target.cardId;
      const toDelete = items.filter((i) => {
        if (i.id === id) return true;
        if (scope === "single" || !target.installmentGroupId) return false;
        if (i.installmentGroupId !== target.installmentGroupId) return false;
        if (scope === "all") return true;
        return i.installmentNumber >= target.installmentNumber;
      });
      const deleteIds = new Set(toDelete.map((i) => i.id));
      for (const d of toDelete) affectedMonths.add(d.monthKey);
      deletedCount = deleteIds.size;
      store.cardInvoiceItems = items.filter((i) => !deleteIds.has(i.id));
    });

    const invoices: CardInvoice[] = [];
    if (cardId) {
      for (const mk of affectedMonths) {
        invoices.push(await recalculateCardInvoiceTotal(userId, cardId, mk));
      }
    }
    return { deletedCount, invoices };
  }

  const supabase = await getDb();
  const { data: target } = await supabase
    .from("card_invoice_items")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!target) return { deletedCount: 0, invoices: [] };

  let toDeleteRows: Array<{ id: string; month_key: string }> = [
    { id: String(target.id), month_key: String(target.month_key) },
  ];

  if (scope !== "single" && target.installment_group_id) {
    let query = supabase
      .from("card_invoice_items")
      .select("id, month_key")
      .eq("user_id", userId)
      .eq("installment_group_id", target.installment_group_id);
    if (scope === "future") {
      query = query.gte("installment_number", target.installment_number);
    }
    const { data: groupRows } = await query;
    if (groupRows && groupRows.length > 0) {
      toDeleteRows = groupRows.map((r) => ({
        id: String(r.id),
        month_key: String(r.month_key),
      }));
    }
  }

  const ids = toDeleteRows.map((r) => r.id);
  const affectedMonths = new Set(toDeleteRows.map((r) => r.month_key));

  await supabase
    .from("card_invoice_items")
    .delete()
    .in("id", ids)
    .eq("user_id", userId);

  const invoices = await Promise.all(
    Array.from(affectedMonths).map((mk) =>
      recalculateCardInvoiceTotal(userId, String(target.card_id), mk)
    )
  );
  return { deletedCount: ids.length, invoices };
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
    dateFormat: DateFormatPref;
    timeFormat: TimeFormatPref;
    currencyCode: CurrencyCodePref;
    hideZeroCents: boolean;
    autoArchiveTasks: boolean;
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
      if (patch.dateFormat !== undefined)
        store.profile.dateFormat = patch.dateFormat;
      if (patch.timeFormat !== undefined)
        store.profile.timeFormat = patch.timeFormat;
      if (patch.currencyCode !== undefined)
        store.profile.currencyCode = patch.currencyCode;
      if (patch.hideZeroCents !== undefined)
        store.profile.hideZeroCents = patch.hideZeroCents;
      if (patch.autoArchiveTasks !== undefined)
        store.profile.autoArchiveTasks = patch.autoArchiveTasks;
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
  if (patch.dateFormat !== undefined)
    payload.date_format = patch.dateFormat;
  if (patch.timeFormat !== undefined)
    payload.time_format = patch.timeFormat;
  if (patch.currencyCode !== undefined)
    payload.currency_code = patch.currencyCode;
  if (patch.hideZeroCents !== undefined)
    payload.hide_zero_cents = patch.hideZeroCents;
  if (patch.autoArchiveTasks !== undefined)
    payload.auto_archive_tasks = patch.autoArchiveTasks;

  const { data, error } = await supabase
    .from("profiles")
    .upsert(payload, { onConflict: "user_id" })
    .select("*")
    .single();
  if (error) throw error;
  return mapProfileRow(data, userId);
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
    startTime?: string | null;
    endTime?: string | null;
    statusNote?: string | null;
    archived?: boolean;
    isRoutineBreaker?: boolean;
  } & Partial<RecurrenceFields>
): Promise<TaskItem> {
  const now = new Date().toISOString();
  const cleanStart = input.startTime ? normalizeTimeHHMM(input.startTime) : null;
  const cleanEnd = input.endTime ? normalizeTimeHHMM(input.endTime) : null;
  const cleanNote =
    typeof input.statusNote === "string" && input.statusNote.trim()
      ? input.statusNote.trim().slice(0, 1000)
      : null;

  const hasRecurrence =
    input.recurrenceFrequency && input.recurrenceFrequency !== "none";
  const normalizedRec = hasRecurrence
    ? normalizeRecurrenceFields(
        input,
        input.recurrenceStartDate ?? input.dueDate ?? todayDateKey(),
        input.recurrenceFrequency
      )
    : null;
  const recFields: Partial<RecurrenceFields> = normalizedRec
    ? {
        seriesId: input.seriesId ?? crypto.randomUUID(),
        recurrenceFrequency: normalizedRec.frequency,
        recurrenceInterval: normalizedRec.interval,
        recurrenceWeekdays:
          normalizedRec.frequency === "weekly" ? normalizedRec.weekdays : null,
        recurrenceStartDate: normalizedRec.startDate,
        recurrenceEndType: normalizedRec.endType,
        recurrenceEndDate: normalizedRec.endDate,
        recurrenceCount: normalizedRec.maxOccurrences,
        recurrenceDurationValue: normalizedRec.durationValue,
        recurrenceDurationUnit: normalizedRec.durationUnit,
        recurrenceExcludedDates: normalizedRec.excludedDates,
      }
    : {};

  if (isLocalMode(userId)) {
    const task = await updateLocalStore((store) => {
      const created: TaskItem = {
        id: crypto.randomUUID(),
        userId,
        title: input.title,
        description: input.description ?? "",
        status: input.status ?? "todo",
        priority: input.priority ?? "medium",
        dueDate: input.dueDate ?? normalizedRec?.startDate ?? null,
        startTime: cleanStart,
        endTime: cleanEnd,
        statusNote: cleanNote,
        archived: Boolean(input.archived ?? false),
        isRoutineBreaker: Boolean(input.isRoutineBreaker ?? false),
        recurrenceFrequency: "none",
        recurrenceInterval: 1,
        recurrenceEndType: "never",
        recurrenceExcludedDates: [],
        ...recFields,
        createdAt: now,
        updatedAt: now,
      };
      store.tasks.unshift(created);
      return created;
    });
    if (task.status === "done" && !hasRecurrence) {
      await syncTaskReward(userId, task);
    }
    return task;
  }
  const supabase = await getDb();
  const insertPayload: Record<string, unknown> = {
    user_id: userId,
    title: input.title,
    description: input.description ?? "",
    status: input.status ?? "todo",
    priority: input.priority ?? "medium",
    due_date: input.dueDate ?? normalizedRec?.startDate ?? null,
  };
  if (cleanStart) insertPayload.start_time = cleanStart;
  if (cleanEnd) insertPayload.end_time = cleanEnd;
  if (cleanNote) insertPayload.status_note = cleanNote;
  if (input.archived) insertPayload.archived = true;
  if (input.isRoutineBreaker) insertPayload.is_routine_breaker = true;
  if (hasRecurrence) {
    appendRecurrenceDbColumns(insertPayload, recFields);
  }

  const { data, error } = await supabase
    .from("tasks")
    .insert(insertPayload)
    .select("*")
    .single();
  if (error) throw error;
  const createdTask = mapTaskRow(data);
  if (createdTask.status === "done" && !hasRecurrence) {
    await syncTaskReward(userId, createdTask);
  }
  return createdTask;
}

export async function updateTask(
  userId: string,
  id: string,
  patch: Partial<
    Pick<
      TaskItem,
      | "title"
      | "description"
      | "status"
      | "priority"
      | "dueDate"
      | "startTime"
      | "endTime"
      | "statusNote"
      | "archived"
      | "isRoutineBreaker"
    > &
      RecurrenceFields
  >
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
      if (patch.startTime !== undefined) {
        t.startTime = patch.startTime ? normalizeTimeHHMM(patch.startTime) : null;
      }
      if (patch.endTime !== undefined) {
        t.endTime = patch.endTime ? normalizeTimeHHMM(patch.endTime) : null;
      }
      if (patch.statusNote !== undefined) {
        t.statusNote =
          typeof patch.statusNote === "string" && patch.statusNote.trim()
            ? patch.statusNote.trim().slice(0, 1000)
            : null;
      }
      if (patch.archived !== undefined) t.archived = Boolean(patch.archived);
      if (patch.isRoutineBreaker !== undefined) {
        t.isRoutineBreaker = Boolean(patch.isRoutineBreaker);
      }
      applyRecurrenceLocalPatch(t, patch);
      t.updatedAt = now;
      return { ...t };
    });
    if (
      updated &&
      (!updated.recurrenceFrequency || updated.recurrenceFrequency === "none")
    ) {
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
  if (patch.startTime !== undefined) {
    updatePayload.start_time = patch.startTime
      ? normalizeTimeHHMM(patch.startTime)
      : null;
  }
  if (patch.endTime !== undefined) {
    updatePayload.end_time = patch.endTime
      ? normalizeTimeHHMM(patch.endTime)
      : null;
  }
  if (patch.statusNote !== undefined) {
    updatePayload.status_note =
      typeof patch.statusNote === "string" && patch.statusNote.trim()
        ? patch.statusNote.trim().slice(0, 1000)
        : null;
  }
  if (patch.archived !== undefined) {
    updatePayload.archived = Boolean(patch.archived);
  }
  if (patch.isRoutineBreaker !== undefined) {
    updatePayload.is_routine_breaker = Boolean(patch.isRoutineBreaker);
  }
  appendRecurrenceDbColumns(updatePayload, patch);

  const { data, error } = await supabase
    .from("tasks")
    .update(updatePayload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error) return null;
  const updatedTask = mapTaskRow(data);
  if (
    (!updatedTask.recurrenceFrequency ||
      updatedTask.recurrenceFrequency === "none") &&
    (patch.status !== undefined ||
      patch.priority !== undefined ||
      patch.isRoutineBreaker !== undefined ||
      updatedTask.status === "done")
  ) {
    await syncTaskReward(userId, updatedTask);
  }
  return updatedTask;
}

export async function upsertTaskOccurrenceLog(
  userId: string,
  taskId: string,
  dateKey: string,
  status: TaskStatus,
  statusNote?: string | null
): Promise<{ log: TaskOccurrenceLog; pointsDelta: number }> {
  const targetDate = isValidIsoDateKey(dateKey) ? dateKey : todayDateKey();
  const now = new Date().toISOString();
  const cleanNote =
    statusNote === undefined
      ? undefined
      : typeof statusNote === "string" && statusNote.trim()
        ? statusNote.trim().slice(0, 1000)
        : null;

  let task: TaskItem | null = null;
  let prevPts = 0;
  let existingNote: string | null = null;

  if (isLocalMode(userId)) {
    const store = readLocalStore();
    task = store.tasks.find((t) => t.id === taskId) ?? null;
    const prevLog = (store.taskOccurrenceLogs ?? []).find(
      (l) => l.taskId === taskId && l.date === targetDate
    );
    prevPts = prevLog?.pointsAwarded ?? 0;
    existingNote = prevLog?.statusNote ?? null;
  } else {
    const supabase = await getDb();
    const [taskRes, logRes] = await Promise.all([
      supabase
        .from("tasks")
        .select("*")
        .eq("id", taskId)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("task_occurrence_logs")
        .select("*")
        .eq("user_id", userId)
        .eq("task_id", taskId)
        .eq("date", targetDate)
        .maybeSingle(),
    ]);
    if (taskRes.data) task = mapTaskRow(taskRes.data);
    if (logRes.data) {
      prevPts = Number(logRes.data.points_awarded ?? 0);
      existingNote =
        typeof logRes.data.status_note === "string"
          ? logRes.data.status_note
          : null;
    }
  }

  if (!task) {
    throw new Error("Tarefa não encontrada.");
  }

  const finalNote = cleanNote === undefined ? existingNote : cleanNote;
  const newPts = await syncTaskOccurrenceReward({
    userId,
    task,
    dateKey: targetDate,
    status,
  });
  const pointsDelta = newPts - prevPts;

  if (isLocalMode(userId)) {
    const saved = await updateLocalStore((store) => {
      if (!store.taskOccurrenceLogs) store.taskOccurrenceLogs = [];
      const existing = store.taskOccurrenceLogs.find(
        (l) => l.taskId === taskId && l.date === targetDate
      );
      if (existing) {
        existing.status = status;
        existing.statusNote = finalNote;
        existing.pointsAwarded = newPts;
        existing.updatedAt = now;
        return { ...existing };
      }
      const created: TaskOccurrenceLog = {
        id: crypto.randomUUID(),
        userId,
        taskId,
        date: targetDate,
        status,
        statusNote: finalNote,
        pointsAwarded: newPts,
        createdAt: now,
        updatedAt: now,
      };
      store.taskOccurrenceLogs.push(created);
      return created;
    });
    return { log: saved, pointsDelta };
  }

  const supabase = await getDb();
  const { data, error } = await supabase
    .from("task_occurrence_logs")
    .upsert(
      {
        user_id: userId,
        task_id: taskId,
        date: targetDate,
        status,
        status_note: finalNote,
        points_awarded: newPts,
        updated_at: now,
      },
      { onConflict: "task_id,date" }
    )
    .select("*")
    .single();
  if (error) throw error;
  return { log: mapTaskOccurrenceLogRow(data), pointsDelta };
}

export async function archiveTasksBatch(
  userId: string,
  taskIds: string[],
  archived = true
): Promise<number> {
  const cleanIds = Array.from(new Set(taskIds.filter(Boolean)));
  if (cleanIds.length === 0) return 0;
  const now = new Date().toISOString();

  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const idSet = new Set(cleanIds);
      let count = 0;
      for (const t of store.tasks) {
        if (idSet.has(t.id)) {
          t.archived = archived;
          t.updatedAt = now;
          count += 1;
        }
      }
      return count;
    });
  }

  const supabase = await getDb();
  const { data, error } = await supabase
    .from("tasks")
    .update({ archived, updated_at: now })
    .eq("user_id", userId)
    .in("id", cleanIds)
    .select("id");
  if (error) throw error;
  return (data ?? []).length;
}

export async function deleteTasksBatch(
  userId: string,
  taskIds: string[]
): Promise<number> {
  const cleanIds = Array.from(new Set(taskIds.filter(Boolean)));
  if (cleanIds.length === 0) return 0;

  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const idSet = new Set(cleanIds);
      const before = store.tasks.length;
      store.tasks = store.tasks.filter((t) => !idSet.has(t.id));
      return before - store.tasks.length;
    });
  }

  const supabase = await getDb();
  const { data, error } = await supabase
    .from("tasks")
    .delete()
    .eq("user_id", userId)
    .in("id", cleanIds)
    .select("id");
  if (error) throw error;
  return (data ?? []).length;
}

export async function findAndUpdateTaskByTitle(
  userId: string,
  query: string,
  status: TaskStatus,
  statusNote?: string | null
): Promise<TaskItem | null> {
  if (isLocalMode(userId)) {
    const updated = await updateLocalStore((store) => {
      const q = query.toLowerCase();
      const match = store.tasks.find((t) =>
        t.title.toLowerCase().includes(q)
      );
      if (!match) return null;
      match.status = status;
      if (statusNote !== undefined) {
        match.statusNote = statusNote?.trim() ? statusNote.trim() : null;
      }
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
  return updateTask(userId, first.id, {
    status,
    ...(statusNote !== undefined ? { statusNote } : {}),
  });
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
    frequencyType?: HabitFrequencyType;
    frequencyDays?: number[];
    weeklyTarget?: number;
    goalType?: HabitGoalType;
    targetValue?: number;
    stepValue?: number;
    unit?: string;
    showOnNow?: boolean;
  }
): Promise<Habit> {
  const now = new Date().toISOString();
  const frequencyType: HabitFrequencyType =
    input.frequencyType ?? (input.frequency === "weekly" ? "weekly" : "daily");
  const frequency: "daily" | "weekly" =
    frequencyType === "daily" ? "daily" : "weekly";
  const frequencyDays =
    Array.isArray(input.frequencyDays) && input.frequencyDays.length > 0
      ? Array.from(
          new Set(
            input.frequencyDays
              .map(Number)
              .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
          )
        ).sort((a, b) => a - b)
      : [1, 2, 3, 4, 5];
  const weeklyTarget = Math.min(6, Math.max(1, Math.round(input.weeklyTarget ?? 3)));
  const goalType: HabitGoalType = input.goalType === "quant" ? "quant" : "check";
  const targetValue =
    goalType === "quant"
      ? Math.max(0.01, Number(input.targetValue ?? 1))
      : 1;
  const stepValue =
    goalType === "quant"
      ? Math.max(0.01, Number(input.stepValue ?? 1))
      : 1;
  const unit = goalType === "quant" ? normalizeUnitAlias(input.unit ?? "") : "";
  const showOnNow = input.showOnNow !== false;
  const color = input.color?.trim() || "#E2A068";

  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const habit: Habit = {
        id: crypto.randomUUID(),
        userId,
        name: input.name.trim(),
        icon: input.icon ?? "sparkles",
        color,
        frequency,
        frequencyType,
        frequencyDays,
        weeklyTarget,
        goalType,
        targetValue,
        stepValue,
        unit,
        showOnNow,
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
      name: input.name.trim(),
      icon: input.icon ?? "sparkles",
      color,
      frequency,
      frequency_type: frequencyType,
      frequency_days: frequencyDays,
      weekly_target: weeklyTarget,
      goal_type: goalType,
      target_value: targetValue,
      step_value: stepValue,
      unit,
      show_on_now: showOnNow,
    })
    .select("*")
    .single();
  if (error) throw error;
  return mapHabitRow(data);
}

export async function updateHabit(
  userId: string,
  id: string,
  patch: Partial<{
    name: string;
    icon: string;
    color: string;
    frequency: "daily" | "weekly";
    frequencyType: HabitFrequencyType;
    frequencyDays: number[];
    weeklyTarget: number;
    goalType: HabitGoalType;
    targetValue: number;
    stepValue: number;
    unit: string;
    showOnNow: boolean;
  }>
): Promise<Habit | null> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const h = store.habits.find((item) => item.id === id);
      if (!h) return null;
      if (patch.name !== undefined) h.name = patch.name.trim();
      if (patch.icon !== undefined) h.icon = patch.icon;
      if (patch.color !== undefined) h.color = patch.color;
      if (patch.frequencyType !== undefined) {
        h.frequencyType = patch.frequencyType;
        h.frequency = patch.frequencyType === "daily" ? "daily" : "weekly";
      } else if (patch.frequency !== undefined) {
        h.frequency = patch.frequency;
        h.frequencyType = patch.frequency;
      }
      if (patch.frequencyDays !== undefined) {
        const cleanDays = Array.from(
          new Set(
            patch.frequencyDays
              .map(Number)
              .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
          )
        ).sort((a, b) => a - b);
        if (cleanDays.length > 0) h.frequencyDays = cleanDays;
      }
      if (patch.weeklyTarget !== undefined) {
        h.weeklyTarget = Math.min(6, Math.max(1, Math.round(patch.weeklyTarget)));
      }
      if (patch.goalType !== undefined) h.goalType = patch.goalType;
      if (patch.targetValue !== undefined) {
        h.targetValue = Math.max(0.01, Number(patch.targetValue));
      }
      if (patch.stepValue !== undefined) {
        h.stepValue = Math.max(0.01, Number(patch.stepValue));
      }
      if (patch.unit !== undefined) h.unit = normalizeUnitAlias(patch.unit);
      if (patch.showOnNow !== undefined) h.showOnNow = patch.showOnNow;
      return { ...h };
    });
  }
  const supabase = await getDb();
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name.trim();
  if (patch.icon !== undefined) payload.icon = patch.icon;
  if (patch.color !== undefined) payload.color = patch.color;
  if (patch.frequencyType !== undefined) {
    payload.frequency_type = patch.frequencyType;
    payload.frequency = patch.frequencyType === "daily" ? "daily" : "weekly";
  } else if (patch.frequency !== undefined) {
    payload.frequency = patch.frequency;
    payload.frequency_type = patch.frequency;
  }
  if (patch.frequencyDays !== undefined) {
    const cleanDays = Array.from(
      new Set(
        patch.frequencyDays
          .map(Number)
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      )
    ).sort((a, b) => a - b);
    if (cleanDays.length > 0) payload.frequency_days = cleanDays;
  }
  if (patch.weeklyTarget !== undefined) {
    payload.weekly_target = Math.min(6, Math.max(1, Math.round(patch.weeklyTarget)));
  }
  if (patch.goalType !== undefined) payload.goal_type = patch.goalType;
  if (patch.targetValue !== undefined) {
    payload.target_value = Math.max(0.01, Number(patch.targetValue));
  }
  if (patch.stepValue !== undefined) {
    payload.step_value = Math.max(0.01, Number(patch.stepValue));
  }
  if (patch.unit !== undefined) payload.unit = normalizeUnitAlias(patch.unit);
  if (patch.showOnNow !== undefined) payload.show_on_now = patch.showOnNow;

  const { data, error } = await supabase
    .from("habits")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error || !data) return null;
  return mapHabitRow(data);
}

async function fetchSingleHabitWithStats(
  userId: string,
  habitId: string
): Promise<HabitWithStats | null> {
  if (isLocalMode(userId)) {
    const store = readLocalStore();
    return (
      computeHabitStats(store.habits, store.habitLogs).find(
        (h) => h.id === habitId
      ) ?? null
    );
  }
  const supabase = await getDb();
  const [{ data: habitRow }, { data: logRows }] = await Promise.all([
    supabase
      .from("habits")
      .select("*")
      .eq("id", habitId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("habit_logs")
      .select("*")
      .eq("habit_id", habitId)
      .eq("user_id", userId),
  ]);
  if (!habitRow) return null;
  return computeHabitStats(
    [mapHabitRow(habitRow)],
    (logRows ?? []).map((l) => mapHabitLogRow(l))
  )[0];
}

export async function toggleHabitForDate(
  userId: string,
  habitId: string,
  dateKey = todayDateKey(),
  desiredCompleted?: boolean
): Promise<{ completed: boolean; habit: HabitWithStats | null }> {
  if (isLocalMode(userId)) {
    const res = await updateLocalStore((store) => {
      const targetHabit = store.habits.find((h) => h.id === habitId);
      const targetVal = targetHabit?.goalType === "quant" ? (targetHabit.targetValue ?? 1) : 1;
      const idx = store.habitLogs.findIndex(
        (l) => l.habitId === habitId && l.completedDate === dateKey
      );
      const alreadyDone = idx >= 0 && (store.habitLogs[idx].status ?? "done") === "done";
      const shouldComplete =
        desiredCompleted !== undefined ? desiredCompleted : !alreadyDone;

      if (!shouldComplete && idx >= 0) {
        store.habitLogs.splice(idx, 1);
      } else if (shouldComplete) {
        if (idx >= 0) {
          store.habitLogs[idx].status = "done";
          store.habitLogs[idx].progressValue = targetVal;
        } else {
          store.habitLogs.push({
            id: crypto.randomUUID(),
            userId,
            habitId,
            completedDate: dateKey,
            progressValue: targetVal,
            status: "done",
            createdAt: new Date().toISOString(),
          });
        }
      }
      const habit =
        computeHabitStats(store.habits, store.habitLogs).find(
          (h) => h.id === habitId
        ) ?? null;
      return { completed: shouldComplete, habit };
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
    .select("name, goal_type, target_value")
    .eq("id", habitId)
    .eq("user_id", userId)
    .maybeSingle();
  const habitTitle = habitMeta?.name ?? "Hábito";
  const targetVal =
    habitMeta?.goal_type === "quant"
      ? Math.max(0.01, Number(habitMeta.target_value ?? 1))
      : 1;

  if (desiredCompleted === true) {
    await supabase.from("habit_logs").upsert(
      {
        user_id: userId,
        habit_id: habitId,
        completed_date: dateKey,
        progress_value: targetVal,
        status: "done",
      },
      { onConflict: "habit_id,completed_date" }
    );
    await syncHabitLogReward(userId, habitId, habitTitle, dateKey, true);
    const habit = await fetchSingleHabitWithStats(userId, habitId);
    return { completed: true, habit };
  }

  if (desiredCompleted === false) {
    await supabase
      .from("habit_logs")
      .delete()
      .eq("user_id", userId)
      .eq("habit_id", habitId)
      .eq("completed_date", dateKey);
    await syncHabitLogReward(userId, habitId, habitTitle, dateKey, false);
    const habit = await fetchSingleHabitWithStats(userId, habitId);
    return { completed: false, habit };
  }

  const { data: existing } = await supabase
    .from("habit_logs")
    .select("id, status")
    .eq("user_id", userId)
    .eq("habit_id", habitId)
    .eq("completed_date", dateKey)
    .maybeSingle();

  let completed = false;
  if (existing && (existing.status ?? "done") === "done") {
    await supabase.from("habit_logs").delete().eq("id", existing.id);
  } else {
    await supabase.from("habit_logs").upsert(
      {
        user_id: userId,
        habit_id: habitId,
        completed_date: dateKey,
        progress_value: targetVal,
        status: "done",
      },
      { onConflict: "habit_id,completed_date" }
    );
    completed = true;
  }

  await syncHabitLogReward(userId, habitId, habitTitle, dateKey, completed);
  const habit = await fetchSingleHabitWithStats(userId, habitId);
  return { completed, habit };
}

export async function setHabitProgressForDate(
  userId: string,
  habitId: string,
  input: {
    dateKey?: string;
    mode: "add" | "set";
    amount: number;
    unit?: string;
  }
): Promise<{
  completed: boolean;
  progressValue: number;
  status: "pending" | "partial" | "done" | "excused";
  convertedAmount: number;
  habit: HabitWithStats | null;
}> {
  const dateKey = input.dateKey || todayDateKey();

  if (isLocalMode(userId)) {
    const res = await updateLocalStore((store) => {
      const targetHabit = store.habits.find((h) => h.id === habitId);
      if (!targetHabit) {
        return {
          completed: false,
          progressValue: 0,
          status: "pending" as const,
          convertedAmount: 0,
          habitName: "Hábito",
          habit: null as HabitWithStats | null,
        };
      }
      const baseUnit = normalizeUnitAlias(targetHabit.unit ?? "");
      const targetValue = Math.max(0.01, Number(targetHabit.targetValue ?? 1));
      const converted = convertHabitUnit(input.amount, input.unit || baseUnit, baseUnit);
      const idx = store.habitLogs.findIndex(
        (l) => l.habitId === habitId && l.completedDate === dateKey
      );
      const currentVal = idx >= 0 ? Number(store.habitLogs[idx].progressValue ?? 0) : 0;
      const nextValue = Number(
        Math.max(0, input.mode === "add" ? currentVal + converted : converted).toFixed(2)
      );
      const nextStatus = resolveLogStatusForQuant(nextValue, targetValue);

      if (!nextStatus) {
        if (idx >= 0) store.habitLogs.splice(idx, 1);
      } else if (idx >= 0) {
        store.habitLogs[idx].progressValue = nextValue;
        store.habitLogs[idx].status = nextStatus;
      } else {
        store.habitLogs.push({
          id: crypto.randomUUID(),
          userId,
          habitId,
          completedDate: dateKey,
          progressValue: nextValue,
          status: nextStatus,
          createdAt: new Date().toISOString(),
        });
      }

      const habit =
        computeHabitStats(store.habits, store.habitLogs).find(
          (h) => h.id === habitId
        ) ?? null;
      return {
        completed: nextStatus === "done",
        progressValue: nextValue,
        status: nextStatus ?? ("pending" as const),
        convertedAmount: converted,
        habitName: targetHabit.name,
        habit,
      };
    });
    await syncHabitLogReward(
      userId,
      habitId,
      res.habitName,
      dateKey,
      res.completed
    );
    return {
      completed: res.completed,
      progressValue: res.progressValue,
      status: res.status,
      convertedAmount: res.convertedAmount,
      habit: res.habit,
    };
  }

  const supabase = await getDb();
  const [{ data: habitRow }, { data: existingLog }] = await Promise.all([
    supabase
      .from("habits")
      .select("*")
      .eq("id", habitId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("habit_logs")
      .select("*")
      .eq("habit_id", habitId)
      .eq("user_id", userId)
      .eq("completed_date", dateKey)
      .maybeSingle(),
  ]);
  if (!habitRow) {
    return {
      completed: false,
      progressValue: 0,
      status: "pending",
      convertedAmount: 0,
      habit: null,
    };
  }

  const baseUnit = normalizeUnitAlias(habitRow.unit ?? "");
  const targetValue = Math.max(0.01, Number(habitRow.target_value ?? 1));
  const converted = convertHabitUnit(input.amount, input.unit || baseUnit, baseUnit);
  const currentVal = existingLog ? Number(existingLog.progress_value ?? 0) : 0;
  const nextValue = Number(
    Math.max(0, input.mode === "add" ? currentVal + converted : converted).toFixed(2)
  );
  const nextStatus = resolveLogStatusForQuant(nextValue, targetValue);

  if (!nextStatus) {
    if (existingLog) {
      await supabase.from("habit_logs").delete().eq("id", existingLog.id);
    }
  } else {
    await supabase.from("habit_logs").upsert(
      {
        user_id: userId,
        habit_id: habitId,
        completed_date: dateKey,
        progress_value: nextValue,
        status: nextStatus,
      },
      { onConflict: "habit_id,completed_date" }
    );
  }

  await syncHabitLogReward(
    userId,
    habitId,
    habitRow.name,
    dateKey,
    nextStatus === "done"
  );
  const habit = await fetchSingleHabitWithStats(userId, habitId);
  return {
    completed: nextStatus === "done",
    progressValue: nextValue,
    status: nextStatus ?? "pending",
    convertedAmount: converted,
    habit,
  };
}

export async function setHabitExcuseForDate(
  userId: string,
  habitId: string,
  dateKey = todayDateKey(),
  desiredExcused?: boolean
): Promise<{ excused: boolean; habit: HabitWithStats | null }> {
  if (isLocalMode(userId)) {
    const res = await updateLocalStore((store) => {
      const targetHabit = store.habits.find((h) => h.id === habitId);
      const targetVal =
        targetHabit?.goalType === "quant"
          ? Math.max(0.01, Number(targetHabit.targetValue ?? 1))
          : 1;
      const idx = store.habitLogs.findIndex(
        (l) => l.habitId === habitId && l.completedDate === dateKey
      );
      const isCurrentlyExcused =
        idx >= 0 && store.habitLogs[idx].status === "excused";
      const nextExcused =
        desiredExcused !== undefined ? desiredExcused : !isCurrentlyExcused;
      let isNowDone = false;

      if (nextExcused) {
        if (idx >= 0) {
          store.habitLogs[idx].status = "excused";
        } else {
          store.habitLogs.push({
            id: crypto.randomUUID(),
            userId,
            habitId,
            completedDate: dateKey,
            progressValue: 0,
            status: "excused",
            createdAt: new Date().toISOString(),
          });
        }
      } else if (idx >= 0) {
        const val = Number(store.habitLogs[idx].progressValue ?? 0);
        if (targetHabit?.goalType === "quant" && val > 0) {
          const restored = resolveLogStatusForQuant(val, targetVal);
          if (restored) {
            store.habitLogs[idx].status = restored;
            isNowDone = restored === "done";
          } else {
            store.habitLogs.splice(idx, 1);
          }
        } else {
          store.habitLogs.splice(idx, 1);
        }
      }

      const habit =
        computeHabitStats(store.habits, store.habitLogs).find(
          (h) => h.id === habitId
        ) ?? null;
      return {
        excused: nextExcused,
        isNowDone,
        habitName: targetHabit?.name ?? "Hábito",
        habit,
      };
    });
    await syncHabitLogReward(
      userId,
      habitId,
      res.habitName,
      dateKey,
      res.isNowDone
    );
    return { excused: res.excused, habit: res.habit };
  }

  const supabase = await getDb();
  const [{ data: habitRow }, { data: existingLog }] = await Promise.all([
    supabase
      .from("habits")
      .select("name, goal_type, target_value")
      .eq("id", habitId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("habit_logs")
      .select("*")
      .eq("habit_id", habitId)
      .eq("user_id", userId)
      .eq("completed_date", dateKey)
      .maybeSingle(),
  ]);
  const habitTitle = habitRow?.name ?? "Hábito";
  const targetVal =
    habitRow?.goal_type === "quant"
      ? Math.max(0.01, Number(habitRow.target_value ?? 1))
      : 1;
  const isCurrentlyExcused = existingLog?.status === "excused";
  const nextExcused =
    desiredExcused !== undefined ? desiredExcused : !isCurrentlyExcused;
  let isNowDone = false;

  if (nextExcused) {
    await supabase.from("habit_logs").upsert(
      {
        user_id: userId,
        habit_id: habitId,
        completed_date: dateKey,
        progress_value: existingLog ? Number(existingLog.progress_value ?? 0) : 0,
        status: "excused",
      },
      { onConflict: "habit_id,completed_date" }
    );
  } else if (existingLog) {
    const val = Number(existingLog.progress_value ?? 0);
    if (habitRow?.goal_type === "quant" && val > 0) {
      const restored = resolveLogStatusForQuant(val, targetVal);
      if (restored) {
        await supabase
          .from("habit_logs")
          .update({ status: restored })
          .eq("id", existingLog.id);
        isNowDone = restored === "done";
      } else {
        await supabase.from("habit_logs").delete().eq("id", existingLog.id);
      }
    } else {
      await supabase.from("habit_logs").delete().eq("id", existingLog.id);
    }
  }

  await syncHabitLogReward(userId, habitId, habitTitle, dateKey, isNowDone);
  const habit = await fetchSingleHabitWithStats(userId, habitId);
  return { excused: nextExcused, habit };
}

export async function logHabitByName(
  userId: string,
  habitName: string,
  dateKey = todayDateKey(),
  options?: {
    amount?: number;
    unit?: string;
    mode?: "add" | "set";
    excused?: boolean;
  }
): Promise<{ habit: HabitWithStats; created: boolean }> {
  const q = habitName.trim().toLowerCase();
  let matchedHabit: Habit | null = null;
  let created = false;

  if (isLocalMode(userId)) {
    const store = readLocalStore();
    matchedHabit =
      store.habits.find(
        (h) =>
          h.name.toLowerCase().includes(q) || q.includes(h.name.toLowerCase())
      ) ?? null;
  } else {
    const supabase = await getDb();
    const { data: allHabits } = await supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId);
    const list = (allHabits ?? []).map((r) => mapHabitRow(r));
    matchedHabit =
      list.find(
        (h) =>
          h.name.toLowerCase().includes(q) || q.includes(h.name.toLowerCase())
      ) ?? null;
  }

  if (!matchedHabit) {
    const hasQuant =
      typeof options?.amount === "number" && options.amount > 0;
    const normUnit = normalizeUnitAlias(options?.unit ?? "");
    matchedHabit = await createHabit(userId, {
      name: habitName.trim(),
      goalType: hasQuant ? "quant" : "check",
      unit: hasQuant ? normUnit || "un" : "",
      targetValue: hasQuant ? Math.max(options!.amount!, 1) : 1,
      stepValue: hasQuant ? Math.max(options!.amount!, 1) : 1,
    });
    created = true;
  }

  if (options?.excused) {
    const res = await setHabitExcuseForDate(userId, matchedHabit.id, dateKey, true);
    if (res.habit) return { habit: res.habit, created };
  }

  if (typeof options?.amount === "number" && options.amount >= 0) {
    const res = await setHabitProgressForDate(userId, matchedHabit.id, {
      dateKey,
      mode: options.mode ?? "add",
      amount: options.amount,
      unit: options.unit,
    });
    if (res.habit) return { habit: res.habit, created };
  }

  const toggled = await toggleHabitForDate(userId, matchedHabit.id, dateKey, true);
  const finalHabit =
    toggled.habit ?? (await fetchSingleHabitWithStats(userId, matchedHabit.id));
  if (!finalHabit) {
    throw new Error("Não foi possível carregar o hábito atualizado.");
  }
  return { habit: finalHabit, created };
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
          store.cardInvoiceItems = [];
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

// =============================================================================
// ROTINA SEMANAL (routine_blocks e routine_block_logs)
// =============================================================================

export interface CreateRoutineBlockInput extends Partial<RecurrenceFields> {
  daysOfWeek?: RoutineDayOfWeek[];
  title: string;
  startTime: string;
  endTime: string;
  colorVariant?: RoutineColorVariant;
  notes?: string | null;
  linkedHabitId?: string | null;
  linkedResolutionId?: string | null;
}

export async function createRoutineBlocks(
  userId: string,
  input: CreateRoutineBlockInput
): Promise<RoutineBlock[]> {
  const cleanTitle = input.title.trim().slice(0, 160);
  if (!cleanTitle) {
    throw new Error("Título do bloco é obrigatório.");
  }

  const startTime = normalizeTimeHHMM(input.startTime);
  const endTime = normalizeTimeHHMM(input.endTime);
  if (endTime <= startTime) {
    throw new Error("O horário de término precisa ser maior que o de início.");
  }

  const freq: RecurrenceFrequency =
    input.recurrenceFrequency && input.recurrenceFrequency !== "none"
      ? input.recurrenceFrequency
      : "weekly";

  const rawWeekdays =
    input.recurrenceWeekdays && input.recurrenceWeekdays.length > 0
      ? input.recurrenceWeekdays
      : input.daysOfWeek ?? [];
  const uniqueDays = Array.from(
    new Set(rawWeekdays.filter((d) => isValidRoutineDay(d)))
  ).sort((a, b) => a - b);

  const fallbackStart =
    input.recurrenceStartDate && isValidIsoDateKey(input.recurrenceStartDate)
      ? input.recurrenceStartDate
      : todayDateKey();

  const fallbackWd = (() => {
    const [y, m, d] = fallbackStart.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay() as RoutineDayOfWeek;
  })();

  if (freq === "weekly" && uniqueDays.length === 0) {
    uniqueDays.push(fallbackWd);
  }

  const primaryDay: RoutineDayOfWeek =
    uniqueDays.length > 0 ? uniqueDays[0] : fallbackWd;

  const normalizedRec = normalizeRecurrenceFields(
    {
      ...input,
      recurrenceFrequency: freq,
      recurrenceWeekdays: freq === "weekly" ? uniqueDays : null,
      recurrenceStartDate: fallbackStart,
    },
    fallbackStart,
    freq,
    primaryDay
  );

  const recFields: RecurrenceFields = {
    seriesId: input.seriesId ?? crypto.randomUUID(),
    recurrenceFrequency: normalizedRec.frequency,
    recurrenceInterval: normalizedRec.interval,
    recurrenceWeekdays:
      normalizedRec.frequency === "weekly" ? normalizedRec.weekdays : null,
    recurrenceStartDate: normalizedRec.startDate,
    recurrenceEndType: normalizedRec.endType,
    recurrenceEndDate: normalizedRec.endDate,
    recurrenceCount: normalizedRec.maxOccurrences,
    recurrenceDurationValue: normalizedRec.durationValue,
    recurrenceDurationUnit: normalizedRec.durationUnit,
    recurrenceExcludedDates: normalizedRec.excludedDates,
  };

  const colorVariant: RoutineColorVariant = isValidRoutineColor(
    input.colorVariant
  )
    ? input.colorVariant
    : "peach";
  const cleanNotes =
    typeof input.notes === "string" && input.notes.trim().length > 0
      ? input.notes.slice(0, 4000)
      : null;
  const linkedHabitId = input.linkedHabitId ?? null;
  const linkedResolutionId = input.linkedResolutionId ?? null;

  if (isLocalMode(userId)) {
    const now = new Date().toISOString();
    return updateLocalStore((store) => {
      if (!store.routineBlocks) store.routineBlocks = [];
      const created: RoutineBlock = {
        id: crypto.randomUUID(),
        userId,
        dayOfWeek: primaryDay,
        title: cleanTitle,
        startTime,
        endTime,
        colorVariant,
        notes: cleanNotes,
        linkedHabitId,
        linkedResolutionId,
        ...recFields,
        createdAt: now,
      };
      store.routineBlocks.push(created);
      return [created];
    });
  }

  const supabase = await getDb();
  const row: Record<string, unknown> = {
    user_id: userId,
    day_of_week: primaryDay,
    title: cleanTitle,
    start_time: startTime,
    end_time: endTime,
    color_variant: colorVariant,
    notes: cleanNotes,
    linked_habit_id: linkedHabitId,
    linked_resolution_id: linkedResolutionId,
  };
  appendRecurrenceDbColumns(row, recFields);

  const { data, error } = await supabase
    .from("routine_blocks")
    .insert([row])
    .select("*");
  if (error) throw error;

  return (data ?? []).map((b) => mapRoutineBlockRow(b));
}

export interface UpdateRoutineBlockPatch extends Partial<RecurrenceFields> {
  dayOfWeek?: RoutineDayOfWeek;
  title?: string;
  startTime?: string;
  endTime?: string;
  colorVariant?: RoutineColorVariant;
  notes?: string | null;
  linkedHabitId?: string | null;
  linkedResolutionId?: string | null;
}

export async function updateRoutineBlock(
  userId: string,
  id: string,
  patch: UpdateRoutineBlockPatch
): Promise<RoutineBlock | null> {
  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      const list = store.routineBlocks ?? [];
      const existing = list.find((b) => b.id === id);
      if (!existing) return null;

      const nextStart =
        patch.startTime !== undefined
          ? normalizeTimeHHMM(patch.startTime)
          : existing.startTime;
      const nextEnd =
        patch.endTime !== undefined
          ? normalizeTimeHHMM(patch.endTime)
          : existing.endTime;
      if (nextEnd <= nextStart) {
        throw new Error("O horário de término precisa ser maior que o de início.");
      }

      if (patch.dayOfWeek !== undefined && isValidRoutineDay(patch.dayOfWeek)) {
        existing.dayOfWeek = patch.dayOfWeek;
      }
      if (patch.title !== undefined) {
        const t = patch.title.trim().slice(0, 160);
        if (t) existing.title = t;
      }
      existing.startTime = nextStart;
      existing.endTime = nextEnd;
      if (
        patch.colorVariant !== undefined &&
        isValidRoutineColor(patch.colorVariant)
      ) {
        existing.colorVariant = patch.colorVariant;
      }
      if (patch.notes !== undefined) {
        existing.notes =
          typeof patch.notes === "string" && patch.notes.trim().length > 0
            ? patch.notes.slice(0, 4000)
            : null;
      }
      if (patch.linkedHabitId !== undefined) {
        existing.linkedHabitId = patch.linkedHabitId;
      }
      if (patch.linkedResolutionId !== undefined) {
        existing.linkedResolutionId = patch.linkedResolutionId;
      }
      applyRecurrenceLocalPatch(existing, patch);
      return { ...existing };
    });
  }

  const supabase = await getDb();
  const payload: Record<string, unknown> = {};
  if (patch.dayOfWeek !== undefined && isValidRoutineDay(patch.dayOfWeek)) {
    payload.day_of_week = patch.dayOfWeek;
  }
  if (patch.title !== undefined) {
    const t = patch.title.trim().slice(0, 160);
    if (t) payload.title = t;
  }
  if (patch.startTime !== undefined) {
    payload.start_time = normalizeTimeHHMM(patch.startTime);
  }
  if (patch.endTime !== undefined) {
    payload.end_time = normalizeTimeHHMM(patch.endTime);
  }
  if (
    patch.colorVariant !== undefined &&
    isValidRoutineColor(patch.colorVariant)
  ) {
    payload.color_variant = patch.colorVariant;
  }
  if (patch.notes !== undefined) {
    payload.notes =
      typeof patch.notes === "string" && patch.notes.trim().length > 0
        ? patch.notes.slice(0, 4000)
        : null;
  }
  if (patch.linkedHabitId !== undefined) {
    payload.linked_habit_id = patch.linkedHabitId;
  }
  if (patch.linkedResolutionId !== undefined) {
    payload.linked_resolution_id = patch.linkedResolutionId;
  }
  appendRecurrenceDbColumns(payload, patch);

  if (Object.keys(payload).length === 0) {
    const { data: current } = await supabase
      .from("routine_blocks")
      .select("*")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!current) return null;
    return mapRoutineBlockRow(current);
  }

  const { data, error } = await supabase
    .from("routine_blocks")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  return mapRoutineBlockRow(data);
}

export async function deleteRoutineBlock(
  userId: string,
  id: string
): Promise<void> {
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.routineBlocks = (store.routineBlocks ?? []).filter(
        (b) => b.id !== id
      );
      store.routineBlockLogs = (store.routineBlockLogs ?? []).filter(
        (l) => l.blockId !== id
      );
    });
    return;
  }

  const supabase = await getDb();
  await supabase
    .from("routine_blocks")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
}

export interface ToggleRoutineBlockResult {
  log: RoutineBlockLog;
  pointsDelta: number;
  linkedPointsDelta: number;
  dailyBonusAwarded: number;
  linkedHabitSynced?: { habitId: string; completed: boolean } | null;
  linkedResolutionSynced?: { nodeId: string; completed: boolean } | null;
}

export async function toggleRoutineBlockLog(
  userId: string,
  blockId: string,
  dateKey?: string,
  forcedCompleted?: boolean
): Promise<ToggleRoutineBlockResult> {
  const targetDate =
    dateKey && /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : todayDateKey();

  // 1. Buscar metadados do bloco e estado anterior do log
  let block: RoutineBlock | null = null;
  let existingLog: RoutineBlockLog | null = null;

  if (isLocalMode(userId)) {
    const store = readLocalStore();
    block = (store.routineBlocks ?? []).find((b) => b.id === blockId) ?? null;
    existingLog =
      (store.routineBlockLogs ?? []).find(
        (l) => l.blockId === blockId && l.date === targetDate
      ) ?? null;
  } else {
    const supabase = await getDb();
    const [blockRes, logRes] = await Promise.all([
      supabase
        .from("routine_blocks")
        .select("*")
        .eq("id", blockId)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("routine_block_logs")
        .select("*")
        .eq("user_id", userId)
        .eq("block_id", blockId)
        .eq("date", targetDate)
        .maybeSingle(),
    ]);
    if (blockRes.error) throw blockRes.error;
    if (logRes.error) throw logRes.error;
    if (blockRes.data) {
      block = mapRoutineBlockRow(blockRes.data);
    }
    if (logRes.data) {
      const l = logRes.data;
      existingLog = {
        id: l.id,
        userId: l.user_id,
        blockId: l.block_id,
        date: String(l.date).slice(0, 10),
        completed: Boolean(l.completed),
        pointsAwarded: Number(l.points_awarded ?? 0),
        createdAt: l.created_at,
      };
    }
  }

  if (!block) {
    throw new Error("Bloco de rotina não encontrado.");
  }

  const nextCompleted =
    typeof forcedCompleted === "boolean"
      ? forcedCompleted
      : !(existingLog?.completed ?? false);
  const previousPointsAwarded = existingLog?.pointsAwarded ?? 0;

  // 2. Sincronizar Habito e/ou Resolucao vinculados + rastrear pontos deles (trava anti-duplicacao)
  let linkedHabitSynced: { habitId: string; completed: boolean } | null = null;
  let linkedResolutionSynced: { nodeId: string; completed: boolean } | null =
    null;
  let linkedPointsDelta = 0;
  let linkedHasActiveReward = false;

  if (block.linkedHabitId) {
    const habitKey = buildHabitLogSourceKey(block.linkedHabitId, targetDate);
    const beforePts = await getRewardEventPointsBySourceKey(userId, habitKey);
    try {
      await toggleHabitForDate(
        userId,
        block.linkedHabitId,
        targetDate,
        nextCompleted
      );
      linkedHabitSynced = {
        habitId: block.linkedHabitId,
        completed: nextCompleted,
      };
    } catch {
      // Se o habito foi excluido, segue normalmente com a rotina
    }
    const afterPts = await getRewardEventPointsBySourceKey(userId, habitKey);
    linkedPointsDelta += afterPts - beforePts;
    if (afterPts > 0) {
      linkedHasActiveReward = true;
    }
  }

  if (block.linkedResolutionId) {
    const resKey = buildResolutionSourceKey(block.linkedResolutionId);
    const beforePts = await getRewardEventPointsBySourceKey(userId, resKey);
    try {
      const updatedNode = await updateResolutionNode(
        userId,
        block.linkedResolutionId,
        { completed: nextCompleted }
      );
      if (updatedNode) {
        linkedResolutionSynced = {
          nodeId: block.linkedResolutionId,
          completed: nextCompleted,
        };
      }
    } catch {
      // Se a resolucao foi excluida, segue normalmente
    }
    const afterPts = await getRewardEventPointsBySourceKey(userId, resKey);
    linkedPointsDelta += afterPts - beforePts;
    if (afterPts > 0 || (await hasRewardEventBySourceKey(userId, resKey))) {
      linkedHasActiveReward = true;
    }
  }

  // 3. Conceder ou estornar pontos proprios do bloco (sem duplicar com vinculo)
  const newPointsAwarded = await syncRoutineBlockRewardEvent({
    userId,
    blockId: block.id,
    blockTitle: block.title,
    dateKey: targetDate,
    completed: nextCompleted,
    skipBasePointsBecauseLinkedRewardExists: linkedHasActiveReward,
  });

  const pointsDelta = newPointsAwarded - previousPointsAwarded;

  // 4. Salvar o log no banco (ou local-store) com points_awarded exato
  let savedLog: RoutineBlockLog;
  if (isLocalMode(userId)) {
    const now = new Date().toISOString();
    savedLog = await updateLocalStore((store) => {
      if (!store.routineBlockLogs) store.routineBlockLogs = [];
      const existing = store.routineBlockLogs.find(
        (l) => l.blockId === blockId && l.date === targetDate
      );
      if (existing) {
        existing.completed = nextCompleted;
        existing.pointsAwarded = newPointsAwarded;
        return { ...existing };
      }
      const created: RoutineBlockLog = {
        id: crypto.randomUUID(),
        userId,
        blockId,
        date: targetDate,
        completed: nextCompleted,
        pointsAwarded: newPointsAwarded,
        createdAt: now,
      };
      store.routineBlockLogs.push(created);
      return created;
    });
  } else {
    const supabase = await getDb();
    const { data, error } = await supabase
      .from("routine_block_logs")
      .upsert(
        {
          user_id: userId,
          block_id: blockId,
          date: targetDate,
          completed: nextCompleted,
          points_awarded: newPointsAwarded,
        },
        { onConflict: "block_id,date" }
      )
      .select("*")
      .single();
    if (error) throw error;

    savedLog = {
      id: data.id,
      userId: data.user_id,
      blockId: data.block_id,
      date: String(data.date).slice(0, 10),
      completed: Boolean(data.completed),
      pointsAwarded: Number(data.points_awarded ?? 0),
      createdAt: data.created_at,
    };
  }

  // 5. Bonus diario unico ("Dia 100% Concluido") quando todos os blocos ativos do dia foram feitos
  let dailyBonusAwarded = 0;
  if (nextCompleted) {
    let allDayBlocksCompleted = false;
    if (isLocalMode(userId)) {
      const store = readLocalStore();
      const dayBlocks = (store.routineBlocks ?? []).filter((b) =>
        isRoutineBlockActiveOnDate(b, targetDate)
      );
      if (dayBlocks.length > 0) {
        const doneIds = new Set(
          (store.routineBlockLogs ?? [])
            .filter((l) => l.date === targetDate && l.completed)
            .map((l) => l.blockId)
        );
        allDayBlocksCompleted = dayBlocks.every((b) => doneIds.has(b.id));
      }
    } else {
      const supabase = await getDb();
      const [allBlocksRes, dayLogsRes] = await Promise.all([
        supabase
          .from("routine_blocks")
          .select("*")
          .eq("user_id", userId),
        supabase
          .from("routine_block_logs")
          .select("block_id, completed")
          .eq("user_id", userId)
          .eq("date", targetDate)
          .eq("completed", true),
      ]);
      const dayBlockIds = (allBlocksRes.data ?? [])
        .map((r) => mapRoutineBlockRow(r))
        .filter((b) => isRoutineBlockActiveOnDate(b, targetDate))
        .map((b) => b.id);
      if (dayBlockIds.length > 0) {
        const doneSet = new Set(
          (dayLogsRes.data ?? []).map((r) => String(r.block_id))
        );
        allDayBlocksCompleted = dayBlockIds.every((id) => doneSet.has(id));
      }
    }

    dailyBonusAwarded = await maybeAwardRoutineDailyConsistencyBonus(
      userId,
      targetDate,
      allDayBlocksCompleted
    );
  }

  return {
    log: savedLog,
    pointsDelta,
    linkedPointsDelta,
    dailyBonusAwarded,
    linkedHabitSynced,
    linkedResolutionSynced,
  };
}

// =============================================================================
// EVENTOS DE CALENDARIO E ANIVERSARIOS (calendar_events)
// =============================================================================

export interface CreateCalendarEventInput extends Partial<RecurrenceFields> {
  kind: CalendarEventKind;
  title: string;
  eventDate: string; // YYYY-MM-DD
  startTime?: string | null;
  endTime?: string | null;
  allDay?: boolean;
  colorVariant?: RoutineColorVariant;
  notes?: string | null;
}

export async function createCalendarEvent(
  userId: string,
  input: CreateCalendarEventInput
): Promise<CalendarEvent> {
  const cleanTitle = input.title.trim().slice(0, 160);
  if (!cleanTitle) {
    throw new Error("Título é obrigatório.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate)) {
    throw new Error("Data inválida.");
  }
  const kind: CalendarEventKind =
    input.kind === "birthday" ? "birthday" : "event";
  const allDay =
    kind === "birthday" ? true : Boolean(input.allDay || !input.startTime);
  const startTime =
    !allDay && input.startTime ? normalizeTimeHHMM(input.startTime) : null;
  const endTime =
    !allDay && input.endTime ? normalizeTimeHHMM(input.endTime) : null;
  if (startTime && endTime && endTime <= startTime) {
    throw new Error("O horário de término precisa ser maior que o de início.");
  }
  const colorVariant: RoutineColorVariant = isValidRoutineColor(
    input.colorVariant
  )
    ? input.colorVariant
    : kind === "birthday"
      ? "lavender"
      : "peach";
  const cleanNotes =
    typeof input.notes === "string" && input.notes.trim()
      ? input.notes.slice(0, 4000)
      : null;
  const now = new Date().toISOString();

  const hasCustomRecurrence =
    (input.recurrenceFrequency && input.recurrenceFrequency !== "none") ||
    (input.recurrenceEndType && input.recurrenceEndType !== "never") ||
    Boolean(input.recurrenceEndDate) ||
    Boolean(input.recurrenceCount);
  const defaultFreq: RecurrenceFrequency = kind === "birthday" ? "yearly" : "none";
  const normalizedRec = hasCustomRecurrence
    ? normalizeRecurrenceFields(
        input,
        input.recurrenceStartDate ?? input.eventDate,
        defaultFreq
      )
    : null;
  const recFields: Partial<RecurrenceFields> = normalizedRec
    ? {
        seriesId: input.seriesId ?? crypto.randomUUID(),
        recurrenceFrequency: normalizedRec.frequency,
        recurrenceInterval: normalizedRec.interval,
        recurrenceWeekdays:
          normalizedRec.frequency === "weekly" ? normalizedRec.weekdays : null,
        recurrenceStartDate: normalizedRec.startDate,
        recurrenceEndType: normalizedRec.endType,
        recurrenceEndDate: normalizedRec.endDate,
        recurrenceCount: normalizedRec.maxOccurrences,
        recurrenceDurationValue: normalizedRec.durationValue,
        recurrenceDurationUnit: normalizedRec.durationUnit,
        recurrenceExcludedDates: normalizedRec.excludedDates,
      }
    : {};

  if (isLocalMode(userId)) {
    return updateLocalStore((store) => {
      if (!store.calendarEvents) store.calendarEvents = [];
      const created: CalendarEvent = {
        id: crypto.randomUUID(),
        userId,
        kind,
        title: cleanTitle,
        eventDate: input.eventDate,
        startTime,
        endTime,
        allDay,
        colorVariant,
        notes: cleanNotes,
        completed: false,
        pointsAwarded: 0,
        recurrenceFrequency: defaultFreq,
        recurrenceInterval: 1,
        recurrenceEndType: "never",
        recurrenceExcludedDates: [],
        ...recFields,
        createdAt: now,
        updatedAt: now,
      };
      store.calendarEvents.push(created);
      return created;
    });
  }

  const supabase = await getDb();
  const insertRow: Record<string, unknown> = {
    user_id: userId,
    kind,
    title: cleanTitle,
    event_date: input.eventDate,
    start_time: startTime,
    end_time: endTime,
    all_day: allDay,
    color_variant: colorVariant,
    notes: cleanNotes,
    completed: false,
    points_awarded: 0,
  };
  if (hasCustomRecurrence) {
    appendRecurrenceDbColumns(insertRow, recFields);
  }
  const { data, error } = await supabase
    .from("calendar_events")
    .insert(insertRow)
    .select("*")
    .single();
  if (error) throw error;
  return mapCalendarEventRow(data);
}

export interface UpdateCalendarEventPatch extends Partial<RecurrenceFields> {
  kind?: CalendarEventKind;
  title?: string;
  eventDate?: string;
  startTime?: string | null;
  endTime?: string | null;
  allDay?: boolean;
  colorVariant?: RoutineColorVariant;
  notes?: string | null;
  completed?: boolean;
}

export async function updateCalendarEvent(
  userId: string,
  id: string,
  patch: UpdateCalendarEventPatch
): Promise<{ event: CalendarEvent | null; pointsDelta: number }> {
  const now = new Date().toISOString();

  if (isLocalMode(userId)) {
    let prevPts = 0;
    let targetEvent: CalendarEvent | null = null;
    await updateLocalStore((store) => {
      const list = store.calendarEvents ?? [];
      const existing = list.find((e) => e.id === id);
      if (!existing) return;
      prevPts = existing.pointsAwarded ?? 0;
      if (patch.kind !== undefined) {
        existing.kind = patch.kind === "birthday" ? "birthday" : "event";
      }
      if (patch.title !== undefined && patch.title.trim()) {
        existing.title = patch.title.trim().slice(0, 160);
      }
      if (patch.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(patch.eventDate)) {
        existing.eventDate = patch.eventDate;
      }
      if (patch.allDay !== undefined) {
        existing.allDay = existing.kind === "birthday" ? true : patch.allDay;
      }
      if (patch.startTime !== undefined) {
        existing.startTime = patch.startTime
          ? normalizeTimeHHMM(patch.startTime)
          : null;
      }
      if (patch.endTime !== undefined) {
        existing.endTime = patch.endTime
          ? normalizeTimeHHMM(patch.endTime)
          : null;
      }
      if (existing.allDay) {
        existing.startTime = null;
        existing.endTime = null;
      }
      if (
        patch.colorVariant !== undefined &&
        isValidRoutineColor(patch.colorVariant)
      ) {
        existing.colorVariant = patch.colorVariant;
      }
      if (patch.notes !== undefined) {
        existing.notes =
          typeof patch.notes === "string" && patch.notes.trim()
            ? patch.notes.slice(0, 4000)
            : null;
      }
      if (patch.completed !== undefined) {
        existing.completed = Boolean(patch.completed);
      }
      applyRecurrenceLocalPatch(existing, patch);
      existing.updatedAt = now;
      targetEvent = { ...existing };
    });

    if (!targetEvent) return { event: null, pointsDelta: 0 };
    const ev = targetEvent as CalendarEvent;
    let pointsDelta = 0;
    if (patch.completed !== undefined && ev.kind !== "birthday") {
      const nextPts = await syncCalendarEventReward({
        userId,
        eventId: ev.id,
        title: ev.title,
        eventDate: ev.eventDate,
        completed: ev.completed,
      });
      pointsDelta = nextPts - prevPts;
      await updateLocalStore((store) => {
        const found = (store.calendarEvents ?? []).find((e) => e.id === id);
        if (found) found.pointsAwarded = nextPts;
      });
      ev.pointsAwarded = nextPts;
    }
    return { event: ev, pointsDelta };
  }

  const supabase = await getDb();
  const { data: current, error: curErr } = await supabase
    .from("calendar_events")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (curErr) throw curErr;
  if (!current) return { event: null, pointsDelta: 0 };

  const prevPts = Number(current.points_awarded ?? 0);
  const nextKind: CalendarEventKind =
    patch.kind !== undefined
      ? patch.kind === "birthday"
        ? "birthday"
        : "event"
      : current.kind === "birthday"
        ? "birthday"
        : "event";
  const nextAllDay =
    nextKind === "birthday"
      ? true
      : patch.allDay !== undefined
        ? patch.allDay
        : Boolean(current.all_day);
  const nextTitle =
    patch.title !== undefined && patch.title.trim()
      ? patch.title.trim().slice(0, 160)
      : current.title;
  const nextDate =
    patch.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(patch.eventDate)
      ? patch.eventDate
      : String(current.event_date).slice(0, 10);
  const nextCompleted =
    patch.completed !== undefined ? patch.completed : Boolean(current.completed);

  const payload: Record<string, unknown> = {
    updated_at: now,
    kind: nextKind,
    all_day: nextAllDay,
  };
  if (patch.title !== undefined && patch.title.trim()) {
    payload.title = nextTitle;
  }
  if (patch.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(patch.eventDate)) {
    payload.event_date = nextDate;
  }
  if (nextAllDay) {
    payload.start_time = null;
    payload.end_time = null;
  } else {
    if (patch.startTime !== undefined) {
      payload.start_time = patch.startTime
        ? normalizeTimeHHMM(patch.startTime)
        : null;
    }
    if (patch.endTime !== undefined) {
      payload.end_time = patch.endTime ? normalizeTimeHHMM(patch.endTime) : null;
    }
  }
  if (
    patch.colorVariant !== undefined &&
    isValidRoutineColor(patch.colorVariant)
  ) {
    payload.color_variant = patch.colorVariant;
  }
  if (patch.notes !== undefined) {
    payload.notes =
      typeof patch.notes === "string" && patch.notes.trim()
        ? patch.notes.slice(0, 4000)
        : null;
  }
  appendRecurrenceDbColumns(payload, patch);

  let pointsDelta = 0;
  if (patch.completed !== undefined) {
    payload.completed = nextCompleted;
    if (nextKind !== "birthday") {
      const nextPts = await syncCalendarEventReward({
        userId,
        eventId: id,
        title: nextTitle,
        eventDate: nextDate,
        completed: nextCompleted,
      });
      payload.points_awarded = nextPts;
      pointsDelta = nextPts - prevPts;
    }
  }

  const { data, error } = await supabase
    .from("calendar_events")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return { event: data ? mapCalendarEventRow(data) : null, pointsDelta };
}

export async function deleteCalendarEvent(
  userId: string,
  id: string
): Promise<void> {
  await syncCalendarEventReward({
    userId,
    eventId: id,
    title: "",
    eventDate: todayDateKey(),
    completed: false,
  });
  if (isLocalMode(userId)) {
    await updateLocalStore((store) => {
      store.calendarEvents = (store.calendarEvents ?? []).filter(
        (e) => e.id !== id
      );
    });
    return;
  }
  const supabase = await getDb();
  await supabase
    .from("calendar_events")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
}
