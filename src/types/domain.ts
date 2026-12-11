export type NavTab =
  | "now"
  | "chat"
  | "finances"
  | "resolutions"
  | "tasks"
  | "reminders"
  | "habits"
  | "diet"
  | "journal"
  | "rewards"
  | "summary";

export type FinanceScope = "personal" | "business";
export type TransactionType = "income" | "expense";
export type SubscriptionKind = "fixed" | "budget";
export type TaskStatus = "todo" | "in_progress" | "done" | "not_done";
export type TaskPriority = "low" | "medium" | "high";
export type DateFormatPref =
  | "DD-MM-YYYY"
  | "DD/MM/YYYY"
  | "MM/DD/YYYY"
  | "YYYY-MM-DD";
export type TimeFormatPref = "24h" | "12h";
export type CurrencyCodePref = "BRL" | "USD" | "EUR" | "GBP";
export type CalendarEventKind = "event" | "birthday";
export type RecurrenceFrequency =
  | "none"
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly";
export type RecurrenceEndType = "never" | "until" | "count" | "duration";
export type RecurrenceDurationUnit = "days" | "weeks" | "months" | "years";
export type RecurrenceDeleteScope =
  | "single"
  | "this_and_future"
  | "future_only"
  | "past_only"
  | "all";
export type RecurrenceEditScope = "single" | "this_and_future" | "all";

export interface RecurrenceFields {
  seriesId?: string | null;
  recurrenceFrequency?: RecurrenceFrequency;
  recurrenceInterval?: number;
  recurrenceWeekdays?: RoutineDayOfWeek[] | null;
  recurrenceStartDate?: string | null; // YYYY-MM-DD
  recurrenceEndType?: RecurrenceEndType;
  recurrenceEndDate?: string | null; // YYYY-MM-DD
  recurrenceCount?: number | null;
  recurrenceDurationValue?: number | null;
  recurrenceDurationUnit?: RecurrenceDurationUnit | null;
  recurrenceExcludedDates?: string[];
}
export type RoutineColorVariant =
  | "peach"
  | "sage"
  | "slate"
  | "amber"
  | "lavender"
  | "neutral";
export type RoutineDayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type ReminderRecurrence = "once" | "daily" | "weekly" | "monthly";
export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export type JournalEntryType = "journal" | "note";

export type AiTone = "direto" | "equilibrado" | "acolhedor";

export type FocusModule =
  | "finances"
  | "tasks"
  | "reminders"
  | "habits"
  | "resolutions"
  | "diet"
  | "journal"
  | "rewards";

export interface UserProfile {
  userId: string;
  displayName: string;
  dailyCalorieGoal: number;
  dailyProteinGoal: number;
  dailyCarbsGoal: number;
  dailyFatGoal: number;
  monthlyIncomePersonal: number;
  monthlyIncomeBusiness: number;
  voiceMinutesLimit: number;
  voiceMinutesUsed: number;
  planTier: "iniciante" | "basico" | "premium";
  aiMemory?: string;
  aiTone?: AiTone;
  dailyBriefingDate?: string | null;
  dailyBriefingText?: string | null;
  equippedCosmetics?: EquippedCosmetics;
  onboardingCompleted?: boolean;
  focusModules?: FocusModule[] | null;
  dateFormat?: DateFormatPref;
  timeFormat?: TimeFormatPref;
  currencyCode?: CurrencyCodePref;
  hideZeroCents?: boolean;
  autoArchiveTasks?: boolean;
}

export interface ToolActionCard {
  id: string;
  toolName: string;
  module: Exclude<NavTab, "chat" | "now">;
  title: string;
  subtitle: string;
  badge?: string;
  entityType:
    | "transaction"
    | "savings_goal"
    | "subscription"
    | "credit_card"
    | "resolution_board"
    | "resolution_node"
    | "task"
    | "calendar_event"
    | "routine_block"
    | "routine_block_log"
    | "reminder"
    | "habit"
    | "habit_log"
    | "meal"
    | "journal"
    | "reward"
    | "overview";
  entityId?: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  role: "user" | "assistant";
  content: string;
  mediaType: "none" | "audio" | "image";
  mediaUrl?: string | null;
  toolActions: ToolActionCard[];
  interactionId?: string | null;
  createdAt: string;
}

export interface Transaction {
  id: string;
  userId: string;
  scope: FinanceScope;
  type: TransactionType;
  amount: number;
  category: string;
  description: string;
  subscriptionId?: string | null;
  savingsGoalId?: string | null;
  cardInvoiceId?: string | null;
  occurredAt: string;
  createdAt: string;
}

export interface SavingsGoal {
  id: string;
  userId: string;
  scope: FinanceScope;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline?: string | null;
  createdAt: string;
}

export interface Subscription {
  id: string;
  userId: string;
  scope: FinanceScope;
  kind?: SubscriptionKind;
  name: string;
  amount: number;
  billingCycle: "monthly" | "yearly";
  billingDay: number;
  category: string;
  active: boolean;
  createdAt: string;
}

export interface BillPayment {
  id: string;
  userId: string;
  subscriptionId: string;
  monthKey: string; // YYYY-MM
  paid: boolean;
  paidAt: string;
}

export interface CreditCard {
  id: string;
  userId: string;
  scope: FinanceScope;
  name: string;
  brand: string;
  creditLimit: number;
  closingDay: number;
  dueDay: number;
  color: string;
  createdAt: string;
}

export interface CardInvoice {
  id: string;
  userId: string;
  cardId: string;
  monthKey: string; // YYYY-MM
  amount: number;
  manualAmount: number;
  paidAmount: number;
  paid: boolean;
  updatedAt: string;
}

export interface CardInvoiceItem {
  id: string;
  userId: string;
  cardId: string;
  monthKey: string; // YYYY-MM
  installmentGroupId?: string | null;
  installmentNumber: number;
  installmentTotal: number;
  amount: number;
  category: string;
  description: string;
  purchasedAt: string;
  createdAt: string;
}

export type HabitFrequencyType = "daily" | "days" | "weekly";
export type HabitGoalType = "check" | "quant";
export type HabitLogStatus = "done" | "partial" | "excused";

export interface Habit {
  id: string;
  userId: string;
  name: string;
  icon: string;
  color: string;
  frequency: "daily" | "weekly";
  frequencyType?: HabitFrequencyType;
  frequencyDays?: number[]; // 0=Dom .. 6=Sab
  weeklyTarget?: number; // 1..6
  goalType?: HabitGoalType;
  targetValue?: number;
  stepValue?: number;
  unit?: string;
  showOnNow?: boolean;
  createdAt: string;
}

export interface HabitLog {
  id: string;
  userId: string;
  habitId: string;
  completedDate: string; // YYYY-MM-DD
  progressValue?: number;
  status?: HabitLogStatus;
  createdAt: string;
}

export interface HabitDailyLog {
  status: HabitLogStatus;
  value: number;
}

export interface HabitWithStats extends Habit {
  frequencyType: HabitFrequencyType;
  frequencyDays: number[];
  weeklyTarget: number;
  goalType: HabitGoalType;
  targetValue: number;
  stepValue: number;
  unit: string;
  showOnNow: boolean;
  streak: number;
  bestStreak: number;
  completedToday: boolean;
  todayProgress: number;
  todayStatus: "pending" | "partial" | "done" | "excused";
  completedDates: string[];
  excusedDates: string[];
  dailyLogs: Record<string, HabitDailyLog>;
  adherence30dPct: number;
  excusedThisMonthCount: number;
}

export interface TaskItem extends RecurrenceFields {
  id: string;
  userId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate?: string | null;
  startTime?: string | null; // HH:MM
  endTime?: string | null; // HH:MM
  statusNote?: string | null;
  archived?: boolean;
  isRoutineBreaker?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TaskOccurrenceLog {
  id: string;
  userId: string;
  taskId: string;
  date: string; // YYYY-MM-DD
  status: TaskStatus;
  statusNote?: string | null;
  pointsAwarded: number;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEvent extends RecurrenceFields {
  id: string;
  userId: string;
  kind: CalendarEventKind;
  title: string;
  eventDate: string; // YYYY-MM-DD
  startTime?: string | null; // HH:MM
  endTime?: string | null; // HH:MM
  allDay: boolean;
  colorVariant: RoutineColorVariant;
  notes?: string | null;
  completed: boolean;
  pointsAwarded: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoutineBlock extends RecurrenceFields {
  id: string;
  userId: string;
  dayOfWeek: RoutineDayOfWeek;
  title: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  colorVariant: RoutineColorVariant;
  notes?: string | null;
  linkedHabitId?: string | null;
  linkedResolutionId?: string | null;
  createdAt: string;
}

export interface RoutineBlockLog {
  id: string;
  userId: string;
  blockId: string;
  date: string; // YYYY-MM-DD
  completed: boolean;
  pointsAwarded: number;
  createdAt: string;
}

export interface ReminderItem {
  id: string;
  userId: string;
  title: string;
  remindAt: string;
  recurrence: ReminderRecurrence;
  completed: boolean;
  createdAt: string;
}

export interface MealFoodItem {
  name: string;
  portion: string;
  calories: number;
}

export interface MealEntry {
  id: string;
  userId: string;
  name: string;
  mealType: MealType;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  items: MealFoodItem[];
  imageUrl?: string | null;
  eatenAt: string;
  createdAt: string;
}

export interface JournalEntry {
  id: string;
  userId: string;
  title: string;
  content: string;
  mood: string;
  tags: string[];
  entryType: JournalEntryType;
  createdAt: string;
}

export interface WeeklySummaryMetrics {
  incomeTotal: number;
  expenseTotal: number;
  netBalance: number;
  tasksCompleted: number;
  tasksPending: number;
  habitCheckins: number;
  avgDailyCalories: number;
  mealsLogged: number;
  journalCount: number;
  remindersCreated: number;
  routineCompleted?: number;
  routinePlanned?: number;
  routineAdherencePct?: number;
}

export interface WeeklySummary {
  id: string;
  userId: string;
  weekStart: string;
  weekEnd: string;
  summaryMarkdown: string;
  metrics: WeeklySummaryMetrics;
  createdAt: string;
}

export interface ResolutionBoard {
  id: string;
  userId: string;
  title: string;
  description: string;
  createdAt: string;
}

export interface ResolutionNode {
  id: string;
  userId: string;
  boardId: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface ResolutionEdge {
  id: string;
  userId: string;
  boardId: string;
  sourceNodeId: string;
  targetNodeId: string;
  createdAt: string;
}

export type RewardCategory = "pausa" | "mimo" | "experiencia" | "compra" | "geral";

export type RewardSourceType =
  | "task"
  | "habit"
  | "resolution_main"
  | "resolution_sub"
  | "module_use"
  | "milestone";

export type CosmeticSlot = "head" | "eyewear" | "accessory" | "aura";

export type CosmeticId =
  | "beret"
  | "headphones"
  | "explorer_hat"
  | "laurel"
  | "beanie"
  | "gold_rim"
  | "retro_shades"
  | "scholar_chain"
  | "coffee_mug"
  | "terracotta_scarf"
  | "bow_tie"
  | "cape"
  | "hand_stars"
  | "botanical_leaves"
  | "focus_halo";

export interface EquippedCosmetics {
  head?: CosmeticId | null;
  eyewear?: CosmeticId | null;
  accessory?: CosmeticId | null;
  aura?: CosmeticId | null;
}

export interface UserReward {
  id: string;
  userId: string;
  title: string;
  description: string;
  costPoints: number;
  repeatable: boolean;
  pinned: boolean;
  linkedResolutionNodeId?: string | null;
  category: RewardCategory;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RewardEvent {
  id: string;
  userId: string;
  sourceKey: string;
  sourceType: RewardSourceType;
  sourceId?: string | null;
  title: string;
  points: number;
  occurredDate: string; // YYYY-MM-DD (America/Sao_Paulo)
  createdAt: string;
}

export interface RewardRedemption {
  id: string;
  userId: string;
  rewardId?: string | null;
  rewardTitle: string;
  pointsSpent: number;
  linkedResolutionTitle?: string | null;
  redeemedAt: string;
}

export interface UserCosmetic {
  id: string;
  userId: string;
  cosmeticId: CosmeticId;
  unlockedVia: "milestone" | "points";
  pointsSpent: number;
  unlockedAt: string;
}

export interface RewardMilestoneStatus {
  id: string;
  title: string;
  description: string;
  bonusPoints: number;
  unlocked: boolean;
  current: number;
  target: number;
}

export interface CosmeticStatus {
  id: CosmeticId;
  slot: CosmeticSlot;
  name: string;
  description: string;
  unlockType: "milestone" | "points";
  requirementLabel: string;
  costPoints?: number;
  visibleInBust: boolean;
  unlocked: boolean;
  unlockedVia?: "milestone" | "points" | null;
  equipped: boolean;
  current: number;
  target: number;
}

export interface RewardsSummary {
  availablePoints: number;
  lifetimePoints: number;
  spentPoints: number;
  appStreak: number;
  activeModulesToday: string[];
  readyRewardsCount: number;
  pinnedRewardId?: string | null;
  unlockedCosmeticsCount: number;
  totalCosmeticsCount: number;
  redemptionsCount: number;
}

export interface RewardsOverviewPayload {
  items: UserReward[];
  events: RewardEvent[];
  redemptions: RewardRedemption[];
  unlockedCosmetics: UserCosmetic[];
  cosmeticsCatalog: CosmeticStatus[];
  milestones: RewardMilestoneStatus[];
  equippedCosmetics: EquippedCosmetics;
  summary: RewardsSummary;
}

export interface AppStatus {
  storageMode: "supabase" | "local";
  aiMode: "gemini" | "demo";
  authenticated: boolean;
  userEmail?: string | null;
}

export interface OverviewPayload {
  profile: UserProfile;
  messages: ChatMessage[];
  transactions: Transaction[];
  savingsGoals: SavingsGoal[];
  subscriptions: Subscription[];
  billPayments: BillPayment[];
  creditCards: CreditCard[];
  cardInvoices: CardInvoice[];
  cardInvoiceItems: CardInvoiceItem[];
  habits: HabitWithStats[];
  tasks: TaskItem[];
  taskOccurrenceLogs: TaskOccurrenceLog[];
  calendarEvents: CalendarEvent[];
  routineBlocks: RoutineBlock[];
  routineBlockLogs: RoutineBlockLog[];
  reminders: ReminderItem[];
  meals: MealEntry[];
  journalEntries: JournalEntry[];
  weeklySummaries: WeeklySummary[];
  resolutionBoards: ResolutionBoard[];
  resolutionNodes: ResolutionNode[];
  resolutionEdges: ResolutionEdge[];
  rewards: RewardsOverviewPayload;
  appStatus: AppStatus;
}
