"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  registerNotificationWorker,
  showBrowserNotification,
  subscribeBrowserToWebPush,
} from "@/lib/notifications";
import type {
  CalendarEvent,
  CardInvoice,
  ChatMessage,
  CosmeticId,
  CreditCard,
  EquippedCosmetics,
  FinanceScope,
  FocusModule,
  HabitWithStats,
  JournalEntry,
  MealEntry,
  MealType,
  NavTab,
  OverviewPayload,
  ReminderItem,
  ResolutionNode,
  RewardsOverviewPayload,
  RoutineBlock,
  SavingsGoal,
  Subscription,
  TaskItem,
  TaskOccurrenceLog,
  TaskStatus,
  ToolActionCard,
  Transaction,
  UserProfile,
  UserReward,
} from "@/types/domain";
import {
  ANTI_FARM_RULES,
  computeAwardableTaskPoints,
  isFutureDateKey,
  isHabitLogEligibleForRewards,
  isResolutionNodeSubstantive,
  pointsForResolutionNode,
  REWARD_POINTS,
} from "@/lib/rewards/engine";
import {
  computeHabitWithStats,
  convertHabitUnit,
  resolveLogStatusForQuant,
} from "@/lib/habits/habit-math";
import type { PendingChatContext } from "@/components/chat/AiThinkingBar";

export interface UndoToastItem {
  id: string;
  label: string;
  closing?: boolean;
  onUndo: () => Promise<void>;
}

export interface RewardToastItem {
  id: string;
  pointsDelta: number;
  title: string;
  subtitle?: string;
  kind: "points" | "milestone" | "reward" | "cosmetic";
}

export type DeletableEntity =
  | { type: "transaction"; item: Transaction }
  | { type: "subscription"; item: Subscription }
  | { type: "savings_goal"; item: SavingsGoal }
  | { type: "credit_card"; item: CreditCard }
  | { type: "task"; item: TaskItem }
  | { type: "reminder"; item: ReminderItem }
  | { type: "habit"; item: HabitWithStats }
  | { type: "meal"; item: MealEntry }
  | { type: "journal"; item: JournalEntry }
  | { type: "resolution_node"; item: ResolutionNode }
  | { type: "reward"; item: UserReward }
  | { type: "routine_block"; item: RoutineBlock }
  | { type: "calendar_event"; item: CalendarEvent };

interface SendChatOptions {
  text?: string;
  imageFile?: File | null;
  audioBlob?: Blob | null;
  mealTypeHint?: MealType;
}

export interface FailedChatMessage {
  id: string;
  clientRequestId: string;
  originalSentAt: string;
  message: ChatMessage;
  payload: SendChatOptions;
  error: string;
  retrying?: boolean;
}

export type FinanceSubTab = "overview" | "tx" | "bills" | "cards" | "goals";
export type RewardsSubTab = "rewards" | "inventory" | "milestones";
export type TasksSubTab = "calendar" | "list" | "kanban";

interface TonyContextValue {
  data: OverviewPayload | null;
  loading: boolean;
  sendingChat: boolean;
  pendingChat: PendingChatContext | null;
  failedChatMessages: FailedChatMessage[];
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  financeSubTab: FinanceSubTab;
  setFinanceSubTab: (tab: FinanceSubTab) => void;
  openFinancesTab: (subTab?: FinanceSubTab) => void;
  rewardsSubTab: RewardsSubTab;
  setRewardsSubTab: (tab: RewardsSubTab) => void;
  openRewardsTab: (subTab?: RewardsSubTab) => void;
  tasksSubTab: TasksSubTab;
  setTasksSubTab: (tab: TasksSubTab) => void;
  openTasksTab: (subTab?: TasksSubTab) => void;
  voiceOpen: boolean;
  setVoiceOpen: (open: boolean) => void;
  dueToast: ReminderItem | null;
  dismissDueToast: () => void;
  rewardToast: RewardToastItem | null;
  dismissRewardToast: () => void;
  showRewardToast: (toast: Omit<RewardToastItem, "id">) => void;
  undoToast: UndoToastItem | null;
  dismissUndoToast: () => void;
  showUndoAction: (label: string, onUndo: () => Promise<void>) => void;
  triggerUndoToast: () => Promise<void>;
  deleteWithUndo: (target: DeletableEntity) => Promise<void>;
  refresh: () => Promise<void>;
  refreshRewards: () => Promise<void>;
  patchData: (updater: (prev: OverviewPayload) => OverviewPayload) => void;
  updateProfileOptimistic: (
    patch: Partial<UserProfile>
  ) => Promise<{ ok: boolean; profile?: UserProfile; error?: string }>;
  hasAnyUserData: boolean;
  effectiveFocusModules: FocusModule[];
  needsOnboarding: boolean;
  saveOnboardingAndFocus: (opts: {
    displayName?: string;
    focusModules: FocusModule[];
  }) => Promise<void>;
  updateFocusModules: (modules: FocusModule[]) => Promise<void>;
  equipCosmeticOptimistic: (patch: EquippedCosmetics) => Promise<void>;
  purchaseCosmeticOptimistic: (
    cosmeticId: CosmeticId
  ) => Promise<{ ok: boolean; error?: string }>;
  redeemRewardOptimistic: (
    rewardId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  sendChat: (opts: SendChatOptions) => Promise<void>;
  retryFailedChat: (failedId: string) => Promise<void>;
  dismissFailedChat: (failedId: string) => void;
  clearChat: () => Promise<void>;
  undoActionCard: (card: ToolActionCard) => Promise<void>;
  toggleHabitOptimistic: (habitId: string, dateKey?: string) => Promise<void>;
  updateHabitProgressOptimistic: (
    habitId: string,
    input: { mode: "add" | "set"; amount: number; unit?: string; dateKey?: string }
  ) => Promise<{ ok: boolean; convertedAmount?: number; nextValue?: number; completed?: boolean }>;
  toggleHabitExcuseOptimistic: (
    habitId: string,
    dateKey?: string
  ) => Promise<{ ok: boolean; excused?: boolean }>;
  toggleReminderOptimistic: (reminderId: string, completed: boolean) => Promise<void>;
  setTaskStatusOptimistic: (
    taskId: string,
    status: TaskStatus,
    statusNote?: string | null
  ) => Promise<void>;
  setTaskOccurrenceStatusOptimistic: (
    taskId: string,
    dateKey: string,
    status: TaskStatus,
    statusNote?: string | null
  ) => Promise<void>;
  archiveTasksOptimistic: (taskIds: string[], archived?: boolean) => Promise<void>;
  deleteTasksBatchOptimistic: (tasksToDelete: TaskItem[]) => Promise<void>;
  toggleBillPaymentOptimistic: (
    subscriptionId: string,
    monthKey: string,
    paid: boolean
  ) => Promise<void>;
  saveCreditCardOptimistic: (
    payload: {
      name: string;
      brand: string;
      creditLimit: number;
      closingDay: number;
      dueDay: number;
      scope: FinanceScope;
      color: string;
    },
    editingCardId?: string | null
  ) => Promise<{ ok: boolean; error?: string; card?: CreditCard }>;
  saveCardInvoiceOptimistic: (
    cardId: string,
    monthKey: string,
    payload: {
      amount?: number;
      manualAmount?: number;
      paid?: boolean;
      payAmount?: number;
      paidAt?: string;
      recordTransaction?: boolean;
    }
  ) => Promise<{ ok: boolean; error?: string; invoice?: CardInvoice }>;
  toggleResolutionNodeOptimistic: (
    nodeId: string,
    completed: boolean
  ) => Promise<void>;
}

const TonyContext = createContext<TonyContextValue | null>(null);

const NOTIFIED_STORAGE_KEY = "ciro_notified_reminders_v1";
const NOTIFIED_REWARDS_KEY = "ciro_notified_rewards_v1";
const FAILED_CHAT_STORAGE_KEY = "ciro_failed_chat_v1";
const ONBOARDING_PREFS_STORAGE_KEY = "ciro_onboarding_prefs_v1";

export const DEFAULT_FOCUS_MODULES: FocusModule[] = [
  "finances",
  "tasks",
  "habits",
  "resolutions",
];

interface StoredOnboardingPrefs {
  userId: string;
  onboardingCompleted?: boolean;
  focusModules?: FocusModule[] | null;
}

function loadStoredOnboardingPrefs(userId?: string): StoredOnboardingPrefs | null {
  if (typeof window === "undefined" || !userId) return null;
  try {
    const raw = window.localStorage.getItem(ONBOARDING_PREFS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredOnboardingPrefs;
    if (parsed && parsed.userId === userId) return parsed;
  } catch {
    // localStorage indisponível
  }
  return null;
}

function saveStoredOnboardingPrefs(prefs: StoredOnboardingPrefs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      ONBOARDING_PREFS_STORAGE_KEY,
      JSON.stringify(prefs)
    );
  } catch {
    // localStorage indisponível
  }
}

function normalizeChatCompare(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function makeClientRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function loadStoredFailedChatMessages(): FailedChatMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(FAILED_CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => Boolean(item?.id && item?.message?.content && item?.payload))
      .map((item) => ({
        id: String(item.id),
        clientRequestId:
          typeof item.clientRequestId === "string" && item.clientRequestId
            ? item.clientRequestId
            : String(item.id),
        originalSentAt:
          typeof item.originalSentAt === "string" && item.originalSentAt
            ? item.originalSentAt
            : String(item.message?.createdAt ?? new Date().toISOString()),
        message: item.message as ChatMessage,
        payload: item.payload as SendChatOptions,
        error: String(item.error ?? "Não foi possível enviar a mensagem."),
      }));
  } catch {
    return [];
  }
}

function formatChatSendError(err: unknown): string {
  const raw = err instanceof Error ? err.message : "";
  const lower = raw.toLowerCase();
  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("network request failed") ||
    lower.includes("load failed")
  ) {
    return "Sem conexão com o servidor.";
  }
  if (lower.includes("abort") || lower.includes("timeout")) {
    return "Tempo esgotado ao responder.";
  }
  return raw.trim() || "Não foi possível enviar a mensagem.";
}

function loadStorageSet(storageKey: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(
        parsed.filter((item): item is string => typeof item === "string").slice(-120)
      );
    }
  } catch {
    // storage indisponível
  }
  return new Set();
}

function saveStorageSet(storageKey: string, keys: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    const arr = Array.from(keys).slice(-120);
    window.localStorage.setItem(storageKey, JSON.stringify(arr));
  } catch {
    // storage indisponível
  }
}

function loadNotifiedKeys(): Set<string> {
  return loadStorageSet(NOTIFIED_STORAGE_KEY);
}

function saveNotifiedKeys(keys: Set<string>) {
  saveStorageSet(NOTIFIED_STORAGE_KEY, keys);
}

export function TonyProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<OverviewPayload | null>(null);
  const dataRef = useRef<OverviewPayload | null>(null);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  const [loading, setLoading] = useState(true);
  const [sendingChat, setSendingChat] = useState(false);
  const sendingChatRef = useRef(false);
  const [pendingChat, setPendingChat] = useState<PendingChatContext | null>(null);
  const [failedChatMessages, setFailedChatMessages] = useState<
    FailedChatMessage[]
  >([]);
  const failedChatRef = useRef<FailedChatMessage[]>([]);
  const failedHydratedRef = useRef(false);
  const [activeTab, setActiveTab] = useState<NavTab>("now");
  const [financeSubTab, setFinanceSubTab] = useState<FinanceSubTab>("overview");
  const [rewardsSubTab, setRewardsSubTab] = useState<RewardsSubTab>("rewards");
  const [tasksSubTab, setTasksSubTab] = useState<TasksSubTab>("calendar");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [dueToast, setDueToast] = useState<ReminderItem | null>(null);
  const [rewardToast, setRewardToast] = useState<RewardToastItem | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastItem | null>(null);
  const notifiedKeysRef = useRef<Set<string> | null>(null);
  const notifiedRewardsRef = useRef<Set<string> | null>(null);

  const showRewardToast = useCallback(
    (toast: Omit<RewardToastItem, "id">) => {
      setRewardToast({
        ...toast,
        id: `rew-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      });
    },
    []
  );

  const dismissRewardToast = useCallback(() => {
    setRewardToast(null);
  }, []);

  useEffect(() => {
    if (!rewardToast) return;
    const timer = setTimeout(() => {
      setRewardToast(null);
    }, 4400);
    return () => clearTimeout(timer);
  }, [rewardToast]);

  const openFinancesTab = useCallback((subTab: FinanceSubTab = "overview") => {
    setFinanceSubTab(subTab);
    setActiveTab("finances");
  }, []);

  const openRewardsTab = useCallback((subTab: RewardsSubTab = "rewards") => {
    setRewardsSubTab(subTab);
    setActiveTab("rewards");
  }, []);

  const openTasksTab = useCallback((subTab: TasksSubTab = "calendar") => {
    setTasksSubTab(subTab);
    setActiveTab("tasks");
  }, []);

  const dismissUndoToast = useCallback(() => {
    setUndoToast((curr) => {
      if (!curr || curr.closing) return curr;
      const targetId = curr.id;
      setTimeout(() => {
        setUndoToast((latest) => (latest?.id === targetId ? null : latest));
      }, 220);
      return { ...curr, closing: true };
    });
  }, []);

  const showUndoAction = useCallback(
    (label: string, onUndo: () => Promise<void>) => {
      setUndoToast({
        id: `undo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        onUndo,
      });
    },
    []
  );

  // Fecha o toast de desfazer automaticamente após 10 segundos (com animação de saída)
  useEffect(() => {
    if (!undoToast || undoToast.closing) return;
    const timer = setTimeout(() => {
      dismissUndoToast();
    }, 10000);
    return () => clearTimeout(timer);
  }, [undoToast, dismissUndoToast]);

  const notifyNewlyReadyTargets = useCallback(
    (prevRewards: RewardsOverviewPayload | undefined, nextRewards: RewardsOverviewPayload) => {
      if (!notifiedRewardsRef.current) {
        notifiedRewardsRef.current = loadStorageSet(NOTIFIED_REWARDS_KEY);
      }
      const seen = notifiedRewardsRef.current;
      let changed = false;

      // Novo cosmético liberado por meta de grande importância
      if (prevRewards) {
        const prevUnlocked = new Set(
          prevRewards.unlockedCosmetics.map((c) => c.cosmeticId)
        );
        const newCosmetic = nextRewards.cosmeticsCatalog.find(
          (c) => c.unlocked && !prevUnlocked.has(c.id)
        );
        if (newCosmetic) {
          showRewardToast({
            pointsDelta: 0,
            title: `Novo item do Ciro: ${newCosmetic.name}`,
            subtitle: "Conquistado por meta de grande importância.",
            kind: "cosmetic",
          });
          const key = `cosmetic:${newCosmetic.id}`;
          if (!seen.has(key)) {
            seen.add(key);
            changed = true;
            void showBrowserNotification({
              title: "Novo cosmético do Ciro liberado",
              body: `Você conquistou ${newCosmetic.name}!`,
              tag: key,
              url: "/",
            });
          }
        }
      }

      // Alvo fixado atingiu saldo suficiente pela primeira vez
      const pinnedId = nextRewards.summary.pinnedRewardId;
      if (pinnedId) {
        const pinned = nextRewards.items.find((i) => i.id === pinnedId && !i.archived);
        if (
          pinned &&
          !pinned.linkedResolutionNodeId &&
          nextRewards.summary.availablePoints >= pinned.costPoints
        ) {
          const prevPoints = prevRewards?.summary.availablePoints ?? nextRewards.summary.availablePoints;
          const justCrossed = prevRewards ? prevPoints < pinned.costPoints : false;
          const notifyKey = `pinned_ready:${pinned.id}:${nextRewards.summary.redemptionsCount}`;
          if (justCrossed && !seen.has(notifyKey)) {
            seen.add(notifyKey);
            changed = true;
            showRewardToast({
              pointsDelta: 0,
              title: `Recompensa pronta: ${pinned.title}`,
              subtitle: "Você já tem Pontos de Ritmo suficientes para resgatar.",
              kind: "reward",
            });
            void showBrowserNotification({
              title: "Recompensa liberada no Ciro",
              body: `${pinned.title} já está pronta para resgate.`,
              tag: notifyKey,
              url: "/",
            });
          }
        }
      }

      if (changed) {
        notifiedRewardsRef.current = seen;
        saveStorageSet(NOTIFIED_REWARDS_KEY, seen);
      }
    },
    [showRewardToast]
  );

  const refreshRewards = useCallback(async () => {
    try {
      const res = await fetch("/api/rewards", { cache: "no-store" });
      if (!res.ok) return;
      const nextRewards = (await res.json()) as RewardsOverviewPayload;
      setData((prev) => {
        if (!prev) return prev;
        notifyNewlyReadyTargets(prev.rewards, nextRewards);
        return {
          ...prev,
          rewards: nextRewards,
          profile: {
            ...prev.profile,
            equippedCosmetics: nextRewards.equippedCosmetics,
          },
        };
      });
    } catch {
      // falha silenciosa em sincronização secundária
    }
  }, [notifyNewlyReadyTargets]);

  const equipCosmeticOptimistic = useCallback(
    async (patch: EquippedCosmetics) => {
      const prevSnapshot = data;
      setData((prev) => {
        if (!prev) return prev;
        const merged: EquippedCosmetics = {
          ...(prev.rewards?.equippedCosmetics ?? {}),
          ...patch,
        };
        return {
          ...prev,
          profile: {
            ...prev.profile,
            equippedCosmetics: merged,
          },
          rewards: prev.rewards
            ? {
                ...prev.rewards,
                equippedCosmetics: merged,
                cosmeticsCatalog: prev.rewards.cosmeticsCatalog.map((c) => ({
                  ...c,
                  equipped: c.unlocked && merged[c.slot] === c.id,
                })),
              }
            : prev.rewards,
        };
      });

      try {
        const res = await fetch("/api/rewards/cosmetics", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (!res.ok) throw new Error("Falha ao equipar cosmético");
        const json = (await res.json()) as {
          rewards?: RewardsOverviewPayload;
        };
        if (json.rewards) {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  rewards: json.rewards!,
                  profile: {
                    ...prev.profile,
                    equippedCosmetics: json.rewards!.equippedCosmetics,
                  },
                }
              : prev
          );
        }
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [data]
  );

  const purchaseCosmeticOptimistic = useCallback(
    async (cosmeticId: CosmeticId): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch("/api/rewards/cosmetics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cosmeticId }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          rewards?: RewardsOverviewPayload;
        };
        if (!res.ok || !json.ok) {
          return { ok: false, error: json.error || "Não foi possível resgatar." };
        }
        if (json.rewards) {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  rewards: json.rewards!,
                  profile: {
                    ...prev.profile,
                    equippedCosmetics: json.rewards!.equippedCosmetics,
                  },
                }
              : prev
          );
          const item = json.rewards.cosmeticsCatalog.find(
            (c) => c.id === cosmeticId
          );
          showRewardToast({
            pointsDelta: 0,
            title: item
              ? `Cosmético desbloqueado: ${item.name}`
              : "Cosmético desbloqueado",
            subtitle: "Já equipado no seu Ciro.",
            kind: "cosmetic",
          });
        }
        return { ok: true };
      } catch {
        return { ok: false, error: "Erro de conexão ao resgatar cosmético." };
      }
    },
    [showRewardToast]
  );

  const redeemRewardOptimistic = useCallback(
    async (rewardId: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(`/api/rewards/${rewardId}/redeem`, {
          method: "POST",
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          redemption?: { rewardTitle: string };
          rewards?: RewardsOverviewPayload;
        };
        if (!res.ok || !json.ok) {
          return {
            ok: false,
            error: json.error || "Não foi possível resgatar a recompensa.",
          };
        }
        if (json.rewards) {
          setData((prev) =>
            prev ? { ...prev, rewards: json.rewards! } : prev
          );
        }
        showRewardToast({
          pointsDelta: 0,
          title: `Recompensa resgatada: ${json.redemption?.rewardTitle ?? "Aproveite!"}`,
          subtitle: "Você mereceu essa conquista.",
          kind: "reward",
        });
        return { ok: true };
      } catch {
        return { ok: false, error: "Erro de conexão ao resgatar recompensa." };
      }
    },
    [showRewardToast]
  );

  const refresh = useCallback(async () => {
    let redirecting = false;
    try {
      const res = await fetch("/api/overview", { cache: "no-store" });
      if (res.status === 401) {
        redirecting = true;
        window.location.replace("/auth");
        return;
      }
      if (!res.ok) return;
      const json = (await res.json()) as OverviewPayload;
      setData(json);
      // Remove da lista de falhas qualquer mensagem que já tenha sido persistida no servidor
      if (json.messages.length > 0) {
        setFailedChatMessages((prev) => {
          if (prev.length === 0) return prev;
          const remaining = prev.filter((failed) => {
            const failedKey = normalizeChatCompare(failed.message.content);
            const sentMs = Date.parse(
              failed.originalSentAt || failed.message.createdAt
            );
            const alreadySaved = json.messages.some((m) => {
              if (m.role !== "user") return false;
              if (m.mediaType !== failed.message.mediaType) return false;
              if (normalizeChatCompare(m.content) !== failedKey) return false;
              const msgMs = Date.parse(m.createdAt);
              if (Number.isNaN(sentMs) || Number.isNaN(msgMs)) return true;
              return msgMs >= sentMs - 15_000;
            });
            if (alreadySaved && failed.message.mediaUrl?.startsWith("blob:")) {
              URL.revokeObjectURL(failed.message.mediaUrl);
            }
            return !alreadySaved;
          });
          return remaining.length === prev.length ? prev : remaining;
        });
      }
    } finally {
      if (!redirecting) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void refresh();
      }
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [refresh]);

  useEffect(() => {
    void refresh().then(() => {
      if (!failedHydratedRef.current) {
        failedHydratedRef.current = true;
        const stored = loadStoredFailedChatMessages();
        if (stored.length > 0) {
          setFailedChatMessages((prev) => (prev.length > 0 ? prev : stored));
        }
      }
      void registerNotificationWorker().then(() => {
        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          void subscribeBrowserToWebPush();
        }
      });
    });
  }, [refresh]);

  // Verificador de lembretes vencidos (Service Worker + fallback navegador + toast)
  useEffect(() => {
    if (!data?.reminders?.length) return;
    if (!notifiedKeysRef.current) {
      notifiedKeysRef.current = loadNotifiedKeys();
    }

    const checkDue = () => {
      const notified = notifiedKeysRef.current ?? new Set<string>();
      const nowMs = Date.now();
      let changed = false;

      for (const r of data.reminders) {
        if (r.completed) continue;
        const notifyKey = `${r.id}:${r.remindAt}`;
        if (notified.has(notifyKey)) continue;
        const targetMs = new Date(r.remindAt).getTime();
        if (Number.isNaN(targetMs)) continue;

        // Dispara no horário exato e recupera até 6h se a aba estava dormindo
        if (targetMs <= nowMs && nowMs - targetMs < 6 * 60 * 60 * 1000) {
          notified.add(notifyKey);
          changed = true;
          setDueToast(r);
          void showBrowserNotification({
            title: "Lembrete Ciro",
            body: r.title,
            tag: notifyKey,
            url: "/",
          });
        }
      }

      if (changed) {
        notifiedKeysRef.current = notified;
        saveNotifiedKeys(notified);
      }
    };

    checkDue();
    const timer = setInterval(checkDue, 10000);
    const onResume = () => {
      if (document.visibilityState === "visible") {
        checkDue();
      }
    };
    window.addEventListener("focus", checkDue);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", checkDue);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, [data?.reminders]);

  useEffect(() => {
    failedChatRef.current = failedChatMessages;
    if (!failedHydratedRef.current || typeof window === "undefined") return;
    try {
      // Persiste apenas falhas de texto puro na sessão (arquivos/áudios ficam em memória)
      const serializable = failedChatMessages
        .filter((item) => !item.payload.imageFile && !item.payload.audioBlob)
        .slice(-20)
        .map((item) => ({
          id: item.id,
          clientRequestId: item.clientRequestId,
          originalSentAt: item.originalSentAt,
          message: item.message,
          payload: {
            text: item.payload.text,
            mealTypeHint: item.payload.mealTypeHint,
          },
          error: item.error,
        }));
      if (serializable.length > 0) {
        window.sessionStorage.setItem(
          FAILED_CHAT_STORAGE_KEY,
          JSON.stringify(serializable)
        );
      } else {
        window.sessionStorage.removeItem(FAILED_CHAT_STORAGE_KEY);
      }
    } catch {
      // sessionStorage indisponível
    }
  }, [failedChatMessages]);

  const executeChatRequest = useCallback(
    async (
      opts: SendChatOptions,
      meta: {
        clientRequestId: string;
        originalSentAt: string;
        isRetry?: boolean;
      }
    ) => {
      const form = new FormData();
      if (opts.text) form.append("text", opts.text);
      if (opts.mealTypeHint) form.append("mealTypeHint", opts.mealTypeHint);
      form.append("clientRequestId", meta.clientRequestId);
      form.append("originalSentAt", meta.originalSentAt);
      if (meta.isRetry) form.append("isRetry", "true");
      if (opts.imageFile) form.append("image", opts.imageFile);
      if (opts.audioBlob) {
        const ext = opts.audioBlob.type.includes("mp4") ? "mp4" : "webm";
        form.append("audio", opts.audioBlob, `audio.${ext}`);
      }
      const res = await fetch("/api/chat", {
        method: "POST",
        body: form,
      });
      if (res.status === 401) {
        window.location.replace("/auth");
        throw new Error("Sessão expirada. Faça login novamente.");
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Erro ao enviar mensagem");
      }
      return (await res.json()) as {
        userMessage?: ChatMessage;
        assistantMessage?: ChatMessage;
        deduplicated?: boolean;
      };
    },
    []
  );

  const mergeChatTurnIntoState = useCallback(
    (
      turn: { userMessage?: ChatMessage; assistantMessage?: ChatMessage },
      removeOptimisticId?: string
    ) => {
      setData((prev) => {
        if (!prev) return prev;
        let nextMessages = removeOptimisticId
          ? prev.messages.filter((m) => m.id !== removeOptimisticId)
          : [...prev.messages];
        const existingIds = new Set(nextMessages.map((m) => m.id));
        if (turn.userMessage && !existingIds.has(turn.userMessage.id)) {
          nextMessages = [...nextMessages, turn.userMessage];
          existingIds.add(turn.userMessage.id);
        }
        if (turn.assistantMessage && !existingIds.has(turn.assistantMessage.id)) {
          nextMessages = [...nextMessages, turn.assistantMessage];
        }
        return { ...prev, messages: nextMessages };
      });
    },
    []
  );

  const sendChat = useCallback(
    async (opts: SendChatOptions) => {
      if (sendingChatRef.current) return;
      sendingChatRef.current = true;

      const stamp = Date.now();
      const clientRequestId = makeClientRequestId();
      const originalSentAt = new Date(stamp).toISOString();
      const optimisticId = `__optimistic__${stamp}`;
      const failedId = `__failed__${stamp}_${Math.random().toString(36).slice(2, 6)}`;
      const localImagePreview = opts.imageFile
        ? URL.createObjectURL(opts.imageFile)
        : null;
      const trimmedText = (opts.text ?? "").trim();
      const optimisticContent =
        trimmedText ||
        (opts.imageFile
          ? "Foto de refeição enviada"
          : "Mensagem de áudio enviada");

      const optimisticMessage: ChatMessage = {
        id: optimisticId,
        userId: data?.profile.userId ?? "local",
        role: "user",
        content: optimisticContent,
        mediaType: opts.imageFile ? "image" : opts.audioBlob ? "audio" : "none",
        mediaUrl: localImagePreview,
        toolActions: [],
        createdAt: originalSentAt,
      };

      setPendingChat({
        text: trimmedText,
        hasImage: Boolean(opts.imageFile),
        hasAudio: Boolean(opts.audioBlob),
      });
      setSendingChat(true);

      // Mostra a mensagem imediatamente no chat
      setData((prev) =>
        prev
          ? { ...prev, messages: [...prev.messages, optimisticMessage] }
          : prev
      );

      let failed = false;
      try {
        const turn = await executeChatRequest(opts, {
          clientRequestId,
          originalSentAt,
          isRetry: false,
        });
        mergeChatTurnIntoState(turn, optimisticId);
      } catch (err) {
        failed = true;
        const friendlyError = formatChatSendError(err);
        // Troca a bolha otimista por uma entrada persistente de erro no histórico com botão de reenviar
        setData((prev) =>
          prev
            ? {
                ...prev,
                messages: prev.messages.filter((m) => m.id !== optimisticId),
              }
            : prev
        );
        setFailedChatMessages((prev) => [
          ...prev,
          {
            id: failedId,
            clientRequestId,
            originalSentAt,
            message: {
              ...optimisticMessage,
              id: failedId,
            },
            payload: opts,
            error: friendlyError,
          },
        ]);
        throw err;
      } finally {
        if (!failed && localImagePreview) {
          URL.revokeObjectURL(localImagePreview);
        }
        sendingChatRef.current = false;
        setSendingChat(false);
        setPendingChat(null);
      }

      // Atualiza demais módulos em segundo plano sem jamais marcar como falha um envio já concluído
      void refresh().catch(() => {});
    },
    [data?.profile.userId, executeChatRequest, mergeChatTurnIntoState, refresh]
  );

  const retryFailedChat = useCallback(
    async (failedId: string) => {
      if (sendingChatRef.current) return;
      const target = failedChatRef.current.find((item) => item.id === failedId);
      if (!target) return;

      sendingChatRef.current = true;
      const trimmedText = (target.payload.text ?? "").trim();
      setPendingChat({
        text: trimmedText,
        hasImage: Boolean(target.payload.imageFile),
        hasAudio: Boolean(target.payload.audioBlob),
      });
      setSendingChat(true);
      setFailedChatMessages((prev) =>
        prev.map((item) =>
          item.id === failedId ? { ...item, retrying: true } : item
        )
      );

      let succeeded = false;
      try {
        const turn = await executeChatRequest(target.payload, {
          clientRequestId: target.clientRequestId || target.id,
          originalSentAt: target.originalSentAt || target.message.createdAt,
          isRetry: true,
        });
        succeeded = true;
        if (target.message.mediaUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(target.message.mediaUrl);
        }
        setFailedChatMessages((prev) =>
          prev.filter((item) => item.id !== failedId)
        );
        mergeChatTurnIntoState(turn);
      } catch (err) {
        const friendlyError = formatChatSendError(err);
        setFailedChatMessages((prev) =>
          prev.map((item) =>
            item.id === failedId
              ? { ...item, retrying: false, error: friendlyError }
              : item
          )
        );
      } finally {
        sendingChatRef.current = false;
        setSendingChat(false);
        setPendingChat(null);
      }

      if (succeeded) {
        void refresh().catch(() => {});
      }
    },
    [executeChatRequest, mergeChatTurnIntoState, refresh]
  );

  const dismissFailedChat = useCallback((failedId: string) => {
    setFailedChatMessages((prev) => {
      const target = prev.find((item) => item.id === failedId);
      if (target?.message.mediaUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(target.message.mediaUrl);
      }
      return prev.filter((item) => item.id !== failedId);
    });
  }, []);

  const clearChat = useCallback(async () => {
    const res = await fetch("/api/chat", { method: "DELETE" });
    if (!res.ok) {
      throw new Error("Erro ao limpar conversa");
    }
    setFailedChatMessages((prev) => {
      for (const item of prev) {
        if (item.message.mediaUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(item.message.mediaUrl);
        }
      }
      return [];
    });
    await refresh();
  }, [refresh]);

  const rebuildHabitFromDailyLogs = useCallback(
    (
      habit: HabitWithStats,
      nextDailyLogs: Record<string, { status: "done" | "partial" | "excused"; value: number }>,
      todayKey: string
    ): HabitWithStats => {
      const syntheticLogs = Object.entries(nextDailyLogs).map(([dk, entry]) => ({
        id: `${habit.id}_${dk}`,
        userId: habit.userId,
        habitId: habit.id,
        completedDate: dk,
        progressValue: entry.value,
        status: entry.status,
        createdAt: new Date().toISOString(),
      }));
      return computeHabitWithStats(habit, syntheticLogs, todayKey);
    },
    []
  );

  const toggleHabitOptimistic = useCallback(
    async (habitId: string, dateKey?: string) => {
      const todayKey = new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      });
      const targetDate = dateKey || todayKey;
      if (isFutureDateKey(targetDate, todayKey)) {
        return;
      }

      const targetHabit = dataRef.current?.habits.find((h) => h.id === habitId);
      const alreadyDone =
        (targetHabit?.dailyLogs?.[targetDate]?.status ??
          (targetHabit?.completedDates.includes(targetDate) ? "done" : undefined)) ===
        "done";
      const desiredCompleted = !alreadyDone;
      const eligibleForReward = isHabitLogEligibleForRewards(
        { completedDate: targetDate, createdAt: new Date().toISOString() },
        todayKey
      );
      const pointsDelta = !eligibleForReward
        ? 0
        : desiredCompleted
          ? REWARD_POINTS.habitCheckin
          : -REWARD_POINTS.habitCheckin;

      const prevSnapshot = dataRef.current;
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          habits: prev.habits.map((h) => {
            if (h.id !== habitId) return h;
            const nextLogs = { ...(h.dailyLogs ?? {}) };
            if (desiredCompleted) {
              nextLogs[targetDate] = {
                status: "done",
                value: h.goalType === "quant" ? h.targetValue : 1,
              };
            } else {
              delete nextLogs[targetDate];
            }
            return rebuildHabitFromDailyLogs(h, nextLogs, todayKey);
          }),
          rewards: prev.rewards
            ? {
                ...prev.rewards,
                summary: {
                  ...prev.rewards.summary,
                  availablePoints: Math.max(
                    0,
                    prev.rewards.summary.availablePoints + pointsDelta
                  ),
                },
              }
            : prev.rewards,
        };
      });

      if (desiredCompleted && targetHabit && eligibleForReward) {
        showRewardToast({
          pointsDelta: REWARD_POINTS.habitCheckin,
          title: targetHabit.name,
          subtitle: "Hábito registrado no seu ritmo.",
          kind: "points",
        });
      }

      try {
        const res = await fetch(`/api/habits/${habitId}/toggle`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date: targetDate, completed: desiredCompleted }),
        });
        if (!res.ok) throw new Error("Falha ao salvar hábito");
        const json = (await res.json()) as { habit?: HabitWithStats | null };
        if (json.habit) {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  habits: prev.habits.map((h) =>
                    h.id === habitId ? json.habit! : h
                  ),
                }
              : prev
          );
        }
        void refreshRewards();
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [rebuildHabitFromDailyLogs, refreshRewards, showRewardToast]
  );

  const updateHabitProgressOptimistic = useCallback(
    async (
      habitId: string,
      input: { mode: "add" | "set"; amount: number; unit?: string; dateKey?: string }
    ): Promise<{ ok: boolean; convertedAmount?: number; nextValue?: number; completed?: boolean }> => {
      const todayKey = new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      });
      const targetDate = input.dateKey || todayKey;
      if (isFutureDateKey(targetDate, todayKey)) {
        return { ok: false };
      }

      const targetHabit = dataRef.current?.habits.find((h) => h.id === habitId);
      if (!targetHabit) return { ok: false };

      const converted = convertHabitUnit(
        input.amount,
        input.unit || targetHabit.unit,
        targetHabit.unit
      );
      const prevEntry = targetHabit.dailyLogs?.[targetDate];
      const wasDone = prevEntry?.status === "done";
      const prevVal = prevEntry?.value ?? 0;
      const nextValue = Number(
        Math.max(
          0,
          input.mode === "add" ? prevVal + converted : converted
        ).toFixed(2)
      );
      const nextStatus = resolveLogStatusForQuant(nextValue, targetHabit.targetValue);
      const isNowDone = nextStatus === "done";

      const eligibleForReward = isHabitLogEligibleForRewards(
        { completedDate: targetDate, createdAt: new Date().toISOString() },
        todayKey
      );
      const pointsDelta =
        !eligibleForReward || wasDone === isNowDone
          ? 0
          : isNowDone
            ? REWARD_POINTS.habitCheckin
            : -REWARD_POINTS.habitCheckin;

      const prevSnapshot = dataRef.current;
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          habits: prev.habits.map((h) => {
            if (h.id !== habitId) return h;
            const nextLogs = { ...(h.dailyLogs ?? {}) };
            if (!nextStatus) {
              delete nextLogs[targetDate];
            } else {
              nextLogs[targetDate] = { status: nextStatus, value: nextValue };
            }
            return rebuildHabitFromDailyLogs(h, nextLogs, todayKey);
          }),
          rewards: prev.rewards
            ? {
                ...prev.rewards,
                summary: {
                  ...prev.rewards.summary,
                  availablePoints: Math.max(
                    0,
                    prev.rewards.summary.availablePoints + pointsDelta
                  ),
                },
              }
            : prev.rewards,
        };
      });

      if (isNowDone && !wasDone && eligibleForReward) {
        showRewardToast({
          pointsDelta: REWARD_POINTS.habitCheckin,
          title: targetHabit.name,
          subtitle: "Meta do hábito atingida.",
          kind: "points",
        });
      }

      try {
        const res = await fetch(`/api/habits/${habitId}/toggle`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date: targetDate,
            action: "progress",
            mode: input.mode,
            amount: input.amount,
            unit: input.unit,
          }),
        });
        if (!res.ok) throw new Error("Falha ao salvar progresso");
        const json = (await res.json()) as {
          habit?: HabitWithStats | null;
          progressValue?: number;
          completed?: boolean;
        };
        if (json.habit) {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  habits: prev.habits.map((h) =>
                    h.id === habitId ? json.habit! : h
                  ),
                }
              : prev
          );
        }
        void refreshRewards();
        return {
          ok: true,
          convertedAmount: converted,
          nextValue: json.progressValue ?? nextValue,
          completed: json.completed ?? isNowDone,
        };
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
        return { ok: false };
      }
    },
    [rebuildHabitFromDailyLogs, refreshRewards, showRewardToast]
  );

  const toggleHabitExcuseOptimistic = useCallback(
    async (
      habitId: string,
      dateKey?: string
    ): Promise<{ ok: boolean; excused?: boolean }> => {
      const todayKey = new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      });
      const targetDate = dateKey || todayKey;
      if (isFutureDateKey(targetDate, todayKey)) {
        return { ok: false };
      }

      const targetHabit = dataRef.current?.habits.find((h) => h.id === habitId);
      if (!targetHabit) return { ok: false };

      const prevEntry = targetHabit.dailyLogs?.[targetDate];
      const wasExcused = prevEntry?.status === "excused";
      const nextExcused = !wasExcused;
      const prevSnapshot = dataRef.current;

      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          habits: prev.habits.map((h) => {
            if (h.id !== habitId) return h;
            const nextLogs = { ...(h.dailyLogs ?? {}) };
            if (nextExcused) {
              nextLogs[targetDate] = {
                status: "excused",
                value: prevEntry?.value ?? 0,
              };
            } else if (h.goalType === "quant" && (prevEntry?.value ?? 0) > 0) {
              const restored = resolveLogStatusForQuant(
                prevEntry!.value,
                h.targetValue
              );
              if (restored) {
                nextLogs[targetDate] = { status: restored, value: prevEntry!.value };
              } else {
                delete nextLogs[targetDate];
              }
            } else {
              delete nextLogs[targetDate];
            }
            return rebuildHabitFromDailyLogs(h, nextLogs, todayKey);
          }),
        };
      });

      try {
        const res = await fetch(`/api/habits/${habitId}/toggle`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date: targetDate,
            action: "excuse",
            excused: nextExcused,
          }),
        });
        if (!res.ok) throw new Error("Falha ao salvar folga");
        const json = (await res.json()) as { habit?: HabitWithStats | null };
        if (json.habit) {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  habits: prev.habits.map((h) =>
                    h.id === habitId ? json.habit! : h
                  ),
                }
              : prev
          );
        }
        void refreshRewards();
        return { ok: true, excused: nextExcused };
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
        return { ok: false };
      }
    },
    [rebuildHabitFromDailyLogs, refreshRewards]
  );

  const toggleReminderOptimistic = useCallback(
    async (reminderId: string, completed: boolean) => {
      const prevSnapshot = data;
      const target = data?.reminders.find((r) => r.id === reminderId);
      setData((prev) =>
        prev
          ? {
              ...prev,
              reminders: prev.reminders.map((r) =>
                r.id === reminderId ? { ...r, completed } : r
              ),
            }
          : prev
      );
      try {
        const res = await fetch(`/api/reminders/${reminderId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ completed }),
        });
        if (!res.ok) throw new Error("Falha ao atualizar lembrete");
        // Se for recorrente e foi concluído, recarrega para exibir o próximo ciclo agendado
        if (completed && target && target.recurrence !== "once") {
          await refresh();
        }
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [data, refresh]
  );

  const setTaskStatusOptimistic = useCallback(
    async (
      taskId: string,
      status: TaskStatus,
      statusNote?: string | null
    ) => {
      const prevSnapshot = data;
      const targetTask = data?.tasks.find((t) => t.id === taskId);
      const wasDone = targetTask?.status === "done";
      const willBeDone = status === "done";
      const todayKey = new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      });
      const existingEvents = data?.rewards?.events ?? [];
      const awardCheck =
        !wasDone && willBeDone && targetTask
          ? computeAwardableTaskPoints(
              targetTask,
              existingEvents,
              todayKey,
              Date.now()
            )
          : null;
      const existingTaskEvent = existingEvents.find(
        (e) => e.sourceKey === `task:${taskId}`
      );
      const pointsDelta =
        !wasDone && willBeDone
          ? (awardCheck?.points ?? 0)
          : wasDone && !willBeDone
            ? -(existingTaskEvent?.points ?? 0)
            : 0;
      const nowIso = new Date().toISOString();

      setData((prev) =>
        prev
          ? {
              ...prev,
              tasks: prev.tasks.map((t) =>
                t.id === taskId
                  ? {
                      ...t,
                      status,
                      updatedAt: nowIso,
                      ...(statusNote !== undefined ? { statusNote } : {}),
                    }
                  : t
              ),
              rewards:
                prev.rewards && pointsDelta !== 0
                  ? {
                      ...prev.rewards,
                      summary: {
                        ...prev.rewards.summary,
                        availablePoints: Math.max(
                          0,
                          prev.rewards.summary.availablePoints + pointsDelta
                        ),
                      },
                    }
                  : prev.rewards,
            }
          : prev
      );

      if (!wasDone && willBeDone && targetTask) {
        if (pointsDelta > 0) {
          showRewardToast({
            pointsDelta,
            title: targetTask.title,
            subtitle: awardCheck?.doubled
              ? "Quebra de Rotina concluída! Pontos em dobro (2x)."
              : "Tarefa concluída.",
            kind: awardCheck?.doubled ? "milestone" : "points",
          });
        } else if (awardCheck?.reason === "daily_cap") {
          showRewardToast({
            pointsDelta: 0,
            title: "Ritmo diário de tarefas completo",
            subtitle: `Limite de ${ANTI_FARM_RULES.dailyTaskPointsCap} pts/dia em tarefas atingido.`,
            kind: "points",
          });
        } else if (awardCheck?.reason === "immature") {
          showRewardToast({
            pointsDelta: 0,
            title: "Tarefa concluída",
            subtitle: "Tarefas pontuam após 2 min de criação.",
            kind: "points",
          });
        }
      }

      try {
        const bodyPayload: Record<string, unknown> = { status };
        if (statusNote !== undefined) {
          bodyPayload.statusNote = statusNote;
        }
        const res = await fetch(`/api/tasks/${taskId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload),
        });
        if (!res.ok) throw new Error("Falha ao atualizar tarefa");
        if (wasDone !== willBeDone) {
          void refreshRewards();
        }
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [data, refreshRewards, showRewardToast]
  );

  const setTaskOccurrenceStatusOptimistic = useCallback(
    async (
      taskId: string,
      dateKey: string,
      status: TaskStatus,
      statusNote?: string | null
    ) => {
      const prevSnapshot = data;
      const targetTask = data?.tasks.find((t) => t.id === taskId) ?? null;
      const nowIso = new Date().toISOString();

      setData((prev) => {
        if (!prev) return prev;
        const list = prev.taskOccurrenceLogs ?? [];
        const existing = list.find(
          (l) => l.taskId === taskId && l.date === dateKey
        );
        const nextLogs: TaskOccurrenceLog[] = existing
          ? list.map((l) =>
              l.taskId === taskId && l.date === dateKey
                ? {
                    ...l,
                    status,
                    ...(statusNote !== undefined ? { statusNote } : {}),
                    updatedAt: nowIso,
                  }
                : l
            )
          : [
              {
                id: `__tmp_tocc_${Date.now()}`,
                userId: prev.profile.userId,
                taskId,
                date: dateKey,
                status,
                statusNote: statusNote ?? null,
                pointsAwarded: 0,
                createdAt: nowIso,
                updatedAt: nowIso,
              },
              ...list,
            ];
        return { ...prev, taskOccurrenceLogs: nextLogs };
      });

      try {
        const res = await fetch(`/api/tasks/${taskId}/occurrence`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date: dateKey,
            status,
            ...(statusNote !== undefined ? { statusNote } : {}),
          }),
        });
        const body = (await res.json()) as {
          log?: TaskOccurrenceLog;
          pointsDelta?: number;
          error?: string;
        };
        if (!res.ok || !body.log) {
          throw new Error(body.error || "Falha ao atualizar ocorrência");
        }
        const savedLog = body.log;
        const delta = body.pointsDelta ?? 0;

        setData((prev) => {
          if (!prev) return prev;
          const list = prev.taskOccurrenceLogs ?? [];
          const hasMatch = list.some(
            (l) => l.taskId === taskId && l.date === dateKey
          );
          const nextLogs = hasMatch
            ? list.map((l) =>
                l.taskId === taskId && l.date === dateKey ? savedLog : l
              )
            : [savedLog, ...list];

          const nextRewards =
            delta !== 0
              ? {
                  ...prev.rewards,
                  summary: {
                    ...prev.rewards.summary,
                    availablePoints: Math.max(
                      0,
                      prev.rewards.summary.availablePoints + delta
                    ),
                  },
                }
              : prev.rewards;

          return {
            ...prev,
            taskOccurrenceLogs: nextLogs,
            rewards: nextRewards,
          };
        });

        if (delta > 0 && targetTask) {
          showRewardToast({
            kind: "points",
            pointsDelta: delta,
            title: targetTask.title,
            subtitle: targetTask.isRoutineBreaker
              ? "Quebra de rotina concluída (2x pontos)!"
              : "Tarefa recorrente concluída.",
          });
        }
        if (delta !== 0) {
          void refreshRewards();
        }
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [data, refreshRewards, showRewardToast]
  );

  const archiveTasksOptimistic = useCallback(
    async (taskIds: string[], archived = true) => {
      if (taskIds.length === 0) return;
      const prevSnapshot = data;
      const idSet = new Set(taskIds);
      const nowIso = new Date().toISOString();
      setData((prev) =>
        prev
          ? {
              ...prev,
              tasks: prev.tasks.map((t) =>
                idSet.has(t.id) ? { ...t, archived, updatedAt: nowIso } : t
              ),
            }
          : prev
      );
      try {
        const res = await fetch("/api/tasks/organize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taskIds, archived }),
        });
        if (!res.ok) throw new Error("Falha ao arquivar");
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [data]
  );

  const deleteTasksBatchOptimistic = useCallback(
    async (tasksToDelete: TaskItem[]) => {
      if (tasksToDelete.length === 0) return;
      const prevSnapshot = data;
      const idSet = new Set(tasksToDelete.map((t) => t.id));
      const ids = Array.from(idSet);

      setData((prev) =>
        prev
          ? {
              ...prev,
              tasks: prev.tasks.filter((t) => !idSet.has(t.id)),
            }
          : prev
      );

      showUndoAction(
        tasksToDelete.length === 1
          ? `Tarefa excluída: ${tasksToDelete[0].title}`
          : `${tasksToDelete.length} tarefas excluídas do arquivo`,
        async () => {
          await Promise.all(
            tasksToDelete.map((t) =>
              fetch("/api/tasks", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  title: t.title,
                  description: t.description,
                  priority: t.priority,
                  status: t.status,
                  dueDate: t.dueDate ?? null,
                  startTime: t.startTime ?? null,
                  endTime: t.endTime ?? null,
                  statusNote: t.statusNote ?? null,
                  archived: t.archived ?? true,
                  isRoutineBreaker: t.isRoutineBreaker ?? false,
                }),
              })
            )
          );
          await refresh();
        }
      );

      try {
        const res = await fetch("/api/tasks/organize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete", taskIds: ids }),
        });
        if (!res.ok) throw new Error("Falha ao excluir em lote");
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [data, refresh, showUndoAction]
  );

  const toggleBillPaymentOptimistic = useCallback(
    async (subscriptionId: string, monthKey: string, paid: boolean) => {
      const prevSnapshot = data;
      const now = new Date().toISOString();
      setData((prev) => {
        if (!prev) return prev;
        const exists = prev.billPayments.some(
          (bp) => bp.subscriptionId === subscriptionId && bp.monthKey === monthKey
        );
        const nextPayments = exists
          ? prev.billPayments.map((bp) =>
              bp.subscriptionId === subscriptionId && bp.monthKey === monthKey
                ? { ...bp, paid, paidAt: now }
                : bp
            )
          : [
              ...prev.billPayments,
              {
                id: `__opt__${subscriptionId}_${monthKey}`,
                userId: prev.profile.userId,
                subscriptionId,
                monthKey,
                paid,
                paidAt: now,
              },
            ];
        return { ...prev, billPayments: nextPayments };
      });
      try {
        const res = await fetch(`/api/subscriptions/${subscriptionId}/pay`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ monthKey, paid }),
        });
        if (!res.ok) throw new Error("Falha ao atualizar pagamento");
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [data]
  );

  const saveCreditCardOptimistic = useCallback(
    async (
      payload: {
        name: string;
        brand: string;
        creditLimit: number;
        closingDay: number;
        dueDay: number;
        scope: FinanceScope;
        color: string;
      },
      editingCardId?: string | null
    ): Promise<{ ok: boolean; error?: string; card?: CreditCard }> => {
      const now = new Date().toISOString();
      const tempId = `__opt_card__${Date.now()}`;
      const previousCard = editingCardId
        ? dataRef.current?.creditCards.find((c) => c.id === editingCardId)
        : undefined;

      setData((prev) => {
        if (!prev) return prev;
        if (editingCardId) {
          return {
            ...prev,
            creditCards: prev.creditCards.map((c) =>
              c.id === editingCardId
                ? {
                    ...c,
                    ...payload,
                  }
                : c
            ),
          };
        }
        const optimisticCard: CreditCard = {
          id: tempId,
          userId: prev.profile.userId,
          scope: payload.scope,
          name: payload.name,
          brand: payload.brand,
          creditLimit: payload.creditLimit,
          closingDay: payload.closingDay,
          dueDay: payload.dueDay,
          color: payload.color,
          createdAt: now,
        };
        return {
          ...prev,
          creditCards: [...prev.creditCards, optimisticCard],
        };
      });

      try {
        const res = editingCardId
          ? await fetch(`/api/cards/${editingCardId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            })
          : await fetch("/api/cards", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(
            errJson.error || "Não foi possível salvar o cartão agora."
          );
        }

        const saved = (await res.json()) as CreditCard;
        setData((prev) => {
          if (!prev) return prev;
          if (editingCardId) {
            return {
              ...prev,
              creditCards: prev.creditCards.map((c) =>
                c.id === editingCardId ? saved : c
              ),
            };
          }
          return {
            ...prev,
            creditCards: prev.creditCards.map((c) =>
              c.id === tempId ? saved : c
            ),
          };
        });
        return { ok: true, card: saved };
      } catch (err) {
        setData((prev) => {
          if (!prev) return prev;
          if (editingCardId && previousCard) {
            return {
              ...prev,
              creditCards: prev.creditCards.map((c) =>
                c.id === editingCardId ? previousCard! : c
              ),
            };
          }
          return {
            ...prev,
            creditCards: prev.creditCards.filter((c) => c.id !== tempId),
          };
        });
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Não foi possível salvar o cartão agora.",
        };
      }
    },
    []
  );

  const saveCardInvoiceOptimistic = useCallback(
    async (
      cardId: string,
      monthKey: string,
      payload: {
        amount?: number;
        manualAmount?: number;
        paid?: boolean;
        payAmount?: number;
        paidAt?: string;
        recordTransaction?: boolean;
      }
    ): Promise<{ ok: boolean; error?: string; invoice?: CardInvoice }> => {
      const now = new Date().toISOString();
      const previousInvoice = dataRef.current?.cardInvoices.find(
        (inv) => inv.cardId === cardId && inv.monthKey === monthKey
      );
      const itemsSum = Number(
        (dataRef.current?.cardInvoiceItems ?? [])
          .filter((i) => i.cardId === cardId && i.monthKey === monthKey)
          .reduce((s, i) => s + Number(i.amount), 0)
          .toFixed(2)
      );
      const prevManual = Number(
        previousInvoice?.manualAmount ?? (previousInvoice?.amount ?? 0) - itemsSum
      );
      const resolvedManual =
        payload.manualAmount !== undefined
          ? Number(Number(payload.manualAmount).toFixed(2))
          : payload.amount !== undefined
            ? Number((Math.max(0, Number(payload.amount)) - itemsSum).toFixed(2))
            : prevManual;
      const resolvedAmount =
        payload.manualAmount !== undefined
          ? Number(Math.max(0, itemsSum + resolvedManual).toFixed(2))
          : payload.amount !== undefined
            ? Math.max(0, Number(payload.amount))
            : Number(previousInvoice?.amount ?? itemsSum);

      let resolvedPaidAmount = Number(
        previousInvoice?.paidAmount ?? (previousInvoice?.paid ? resolvedAmount : 0)
      );
      let resolvedPaid = Boolean(previousInvoice?.paid ?? false);
      if (payload.paid === false) {
        resolvedPaidAmount = 0;
        resolvedPaid = false;
      } else if (
        payload.paid === true ||
        (typeof payload.payAmount === "number" && payload.payAmount > 0)
      ) {
        const remaining = Math.max(0, resolvedAmount - resolvedPaidAmount);
        const addVal =
          typeof payload.payAmount === "number"
            ? Math.max(0, payload.payAmount)
            : remaining > 0
              ? remaining
              : resolvedAmount;
        resolvedPaidAmount = Number((resolvedPaidAmount + addVal).toFixed(2));
        resolvedPaid =
          resolvedAmount > 0
            ? resolvedPaidAmount >= resolvedAmount - 0.005
            : Boolean(payload.paid);
      }

      setData((prev) => {
        if (!prev) return prev;
        const existing = prev.cardInvoices.find(
          (inv) => inv.cardId === cardId && inv.monthKey === monthKey
        );

        const nextInvoices = existing
          ? prev.cardInvoices.map((inv) =>
              inv.cardId === cardId && inv.monthKey === monthKey
                ? {
                    ...inv,
                    amount: resolvedAmount,
                    manualAmount: resolvedManual,
                    paidAmount: resolvedPaidAmount,
                    paid: resolvedPaid,
                    updatedAt: now,
                  }
                : inv
            )
          : [
              ...prev.cardInvoices,
              {
                id: `__opt_inv__${cardId}_${monthKey}`,
                userId: prev.profile.userId,
                cardId,
                monthKey,
                amount: resolvedAmount,
                manualAmount: resolvedManual,
                paidAmount: resolvedPaidAmount,
                paid: resolvedPaid,
                updatedAt: now,
              },
            ];
        return { ...prev, cardInvoices: nextInvoices };
      });

      try {
        const res = await fetch(`/api/cards/${cardId}/invoice`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            monthKey,
            ...payload,
          }),
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(
            errJson.error || "Não foi possível salvar a fatura agora."
          );
        }
        const saved = (await res.json()) as CardInvoice;
        setData((prev) => {
          if (!prev) return prev;
          const exists = prev.cardInvoices.some(
            (inv) => inv.cardId === cardId && inv.monthKey === monthKey
          );
          return {
            ...prev,
            cardInvoices: exists
              ? prev.cardInvoices.map((inv) =>
                  inv.cardId === cardId && inv.monthKey === monthKey
                    ? saved
                    : inv
                )
              : [...prev.cardInvoices, saved],
          };
        });
        if (payload.recordTransaction || payload.paid === false) {
          void refresh();
        }
        return { ok: true, invoice: saved };
      } catch (err) {
        setData((prev) => {
          if (!prev) return prev;
          if (previousInvoice) {
            return {
              ...prev,
              cardInvoices: prev.cardInvoices.map((inv) =>
                inv.cardId === cardId && inv.monthKey === monthKey
                  ? previousInvoice!
                  : inv
              ),
            };
          }
          return {
            ...prev,
            cardInvoices: prev.cardInvoices.filter(
              (inv) => !(inv.cardId === cardId && inv.monthKey === monthKey)
            ),
          };
        });
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Não foi possível salvar a fatura agora.",
        };
      }
    },
    [refresh]
  );

  const toggleResolutionNodeOptimistic = useCallback(
    async (nodeId: string, completed: boolean) => {
      const prevSnapshot = data;
      const targetNode = data?.resolutionNodes.find((n) => n.id === nodeId);
      const wasCompleted = Boolean(targetNode?.completed);
      const substCheck =
        !wasCompleted && completed && targetNode
          ? isResolutionNodeSubstantive(
              targetNode,
              data?.resolutionNodes ?? [],
              Date.now()
            )
          : null;
      const existingResEvent = (data?.rewards?.events ?? []).find(
        (e) => e.sourceKey === `resolution_node:${nodeId}`
      );
      const pts = targetNode ? pointsForResolutionNode(targetNode.kind) : 0;
      const pointsDelta =
        !wasCompleted && completed
          ? substCheck?.eligible
            ? pts
            : 0
          : wasCompleted && !completed
            ? -(existingResEvent?.points ?? 0)
            : 0;

      setData((prev) =>
        prev
          ? {
              ...prev,
              resolutionNodes: prev.resolutionNodes.map((n) =>
                n.id === nodeId ? { ...n, completed } : n
              ),
              rewards:
                prev.rewards && pointsDelta !== 0
                  ? {
                      ...prev.rewards,
                      summary: {
                        ...prev.rewards.summary,
                        availablePoints: Math.max(
                          0,
                          prev.rewards.summary.availablePoints + pointsDelta
                        ),
                      },
                    }
                  : prev.rewards,
            }
          : prev
      );

      if (!wasCompleted && completed && targetNode) {
        if (pointsDelta > 0) {
          showRewardToast({
            pointsDelta,
            title: targetNode.title,
            subtitle:
              targetNode.kind === "main"
                ? "Meta principal concluída!"
                : "Sub-meta concluída.",
            kind: targetNode.kind === "main" ? "milestone" : "points",
          });
        } else if (substCheck?.reason === "needs_subgoals") {
          showRewardToast({
            pointsDelta: 0,
            title: targetNode.title,
            subtitle:
              "Conclua ao menos 2 sub-metas no quadro para pontuar a Meta Principal.",
            kind: "points",
          });
        } else if (substCheck?.reason === "immature") {
          showRewardToast({
            pointsDelta: 0,
            title: targetNode.title,
            subtitle:
              "Metas Principais pontuam após 15 min de criação no Mapa.",
            kind: "points",
          });
        }
      }

      try {
        const res = await fetch(`/api/resolutions/nodes/${nodeId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ completed }),
        });
        if (!res.ok) throw new Error("Falha ao atualizar resolução");
        if (wasCompleted !== completed) {
          void refreshRewards();
        }
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [data, refreshRewards, showRewardToast]
  );

  const triggerUndoToast = useCallback(async () => {
    if (!undoToast || undoToast.closing) return;
    const fn = undoToast.onUndo;
    dismissUndoToast();
    await fn();
  }, [undoToast, dismissUndoToast]);

  const deleteWithUndo = useCallback(
    async (target: DeletableEntity) => {
      const id = target.item.id;
      const toastId = `undo-${Date.now()}-${id}`;

      switch (target.type) {
        case "transaction": {
          const t = target.item;
          setData((prev) => {
            if (!prev) return prev;
            const nextGoals = t.savingsGoalId
              ? prev.savingsGoals.map((g) => {
                  if (g.id !== t.savingsGoalId) return g;
                  const delta = t.type === "expense" ? -t.amount : t.amount;
                  return {
                    ...g,
                    currentAmount: Math.max(0, g.currentAmount + delta),
                  };
                })
              : prev.savingsGoals;
            const nextInvoices = t.cardInvoiceId
              ? prev.cardInvoices.map((inv) => {
                  if (inv.id !== t.cardInvoiceId) return inv;
                  const nextPaidAmt = Math.max(
                    0,
                    Number(((inv.paidAmount ?? 0) - t.amount).toFixed(2))
                  );
                  return {
                    ...inv,
                    paidAmount: nextPaidAmt,
                    paid: nextPaidAmt > 0 && inv.amount > 0 && nextPaidAmt >= inv.amount - 0.005,
                  };
                })
              : prev.cardInvoices;
            return {
              ...prev,
              transactions: prev.transactions.filter((x) => x.id !== id),
              savingsGoals: nextGoals,
              cardInvoices: nextInvoices,
            };
          });
          setUndoToast({
            id: toastId,
            label: `Lançamento excluído: ${t.description}`,
            onUndo: async () => {
              await fetch("/api/transactions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  scope: t.scope,
                  type: t.type,
                  amount: t.amount,
                  category: t.category,
                  description: t.description,
                  subscriptionId: t.subscriptionId ?? null,
                  savingsGoalId: t.savingsGoalId ?? null,
                  cardInvoiceId: t.cardInvoiceId ?? null,
                  occurredAt: t.occurredAt,
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/transactions/${id}`, { method: "DELETE" });
          break;
        }
        case "subscription": {
          const s = target.item;
          setData((prev) =>
            prev
              ? { ...prev, subscriptions: prev.subscriptions.filter((x) => x.id !== id) }
              : prev
          );
          setUndoToast({
            id: toastId,
            label: `Conta fixa excluída: ${s.name}`,
            onUndo: async () => {
              await fetch("/api/subscriptions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  scope: s.scope,
                  name: s.name,
                  amount: s.amount,
                  billingCycle: s.billingCycle,
                  billingDay: s.billingDay,
                  category: s.category,
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/subscriptions/${id}`, { method: "DELETE" });
          break;
        }
        case "savings_goal": {
          const g = target.item;
          setData((prev) =>
            prev
              ? { ...prev, savingsGoals: prev.savingsGoals.filter((x) => x.id !== id) }
              : prev
          );
          setUndoToast({
            id: toastId,
            label: `Meta excluída: ${g.name}`,
            onUndo: async () => {
              await fetch("/api/goals", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  scope: g.scope,
                  name: g.name,
                  targetAmount: g.targetAmount,
                  currentAmount: g.currentAmount,
                  deadline: g.deadline,
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/goals/${id}`, { method: "DELETE" });
          break;
        }
        case "credit_card": {
          const c = target.item;
          setData((prev) =>
            prev
              ? { ...prev, creditCards: prev.creditCards.filter((x) => x.id !== id) }
              : prev
          );
          setUndoToast({
            id: toastId,
            label: `Cartão excluído: ${c.name}`,
            onUndo: async () => {
              await fetch("/api/cards", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  scope: c.scope,
                  name: c.name,
                  brand: c.brand,
                  creditLimit: c.creditLimit,
                  closingDay: c.closingDay,
                  dueDay: c.dueDay,
                  color: c.color,
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/cards/${id}`, { method: "DELETE" });
          break;
        }
        case "task": {
          const t = target.item;
          setData((prev) =>
            prev ? { ...prev, tasks: prev.tasks.filter((x) => x.id !== id) } : prev
          );
          setUndoToast({
            id: toastId,
            label: `Tarefa excluída: ${t.title}`,
            onUndo: async () => {
              await fetch("/api/tasks", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  title: t.title,
                  description: t.description,
                  priority: t.priority,
                  status: t.status,
                  dueDate: t.dueDate,
                  startTime: t.startTime ?? null,
                  endTime: t.endTime ?? null,
                  statusNote: t.statusNote ?? null,
                  archived: t.archived ?? false,
                  isRoutineBreaker: t.isRoutineBreaker ?? false,
                  seriesId: t.seriesId ?? null,
                  recurrenceFrequency: t.recurrenceFrequency ?? "none",
                  recurrenceInterval: t.recurrenceInterval ?? 1,
                  recurrenceWeekdays: t.recurrenceWeekdays ?? null,
                  recurrenceStartDate: t.recurrenceStartDate ?? null,
                  recurrenceEndType: t.recurrenceEndType ?? "never",
                  recurrenceEndDate: t.recurrenceEndDate ?? null,
                  recurrenceCount: t.recurrenceCount ?? null,
                  recurrenceDurationValue: t.recurrenceDurationValue ?? null,
                  recurrenceDurationUnit: t.recurrenceDurationUnit ?? null,
                  recurrenceExcludedDates: t.recurrenceExcludedDates ?? [],
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/tasks/${id}`, { method: "DELETE" });
          break;
        }
        case "reminder": {
          const r = target.item;
          setData((prev) =>
            prev
              ? { ...prev, reminders: prev.reminders.filter((x) => x.id !== id) }
              : prev
          );
          setUndoToast({
            id: toastId,
            label: `Lembrete excluído: ${r.title}`,
            onUndo: async () => {
              await fetch("/api/reminders", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  title: r.title,
                  remindAt: r.remindAt,
                  recurrence: r.recurrence,
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/reminders/${id}`, { method: "DELETE" });
          break;
        }
        case "habit": {
          const h = target.item;
          setData((prev) =>
            prev ? { ...prev, habits: prev.habits.filter((x) => x.id !== id) } : prev
          );
          setUndoToast({
            id: toastId,
            label: `Hábito excluído: ${h.name}`,
            onUndo: async () => {
              await fetch("/api/habits", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  name: h.name,
                  icon: h.icon,
                  color: h.color,
                  frequency: h.frequency,
                  frequencyType: h.frequencyType,
                  frequencyDays: h.frequencyDays,
                  weeklyTarget: h.weeklyTarget,
                  goalType: h.goalType,
                  targetValue: h.targetValue,
                  stepValue: h.stepValue,
                  unit: h.unit,
                  showOnNow: h.showOnNow,
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/habits/${id}`, { method: "DELETE" });
          break;
        }
        case "meal": {
          const m = target.item;
          setData((prev) =>
            prev ? { ...prev, meals: prev.meals.filter((x) => x.id !== id) } : prev
          );
          setUndoToast({
            id: toastId,
            label: `Refeição excluída: ${m.name}`,
            onUndo: async () => {
              await fetch("/api/meals", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  name: m.name,
                  mealType: m.mealType,
                  calories: m.calories,
                  proteinG: m.proteinG,
                  carbsG: m.carbsG,
                  fatG: m.fatG,
                  items: m.items,
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/meals/${id}`, { method: "DELETE" });
          break;
        }
        case "journal": {
          const j = target.item;
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  journalEntries: prev.journalEntries.filter((x) => x.id !== id),
                }
              : prev
          );
          setUndoToast({
            id: toastId,
            label: `Nota excluída: ${j.title || j.content.slice(0, 32)}`,
            onUndo: async () => {
              await fetch("/api/journal", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  title: j.title,
                  content: j.content,
                  mood: j.mood,
                  tags: j.tags,
                  entryType: j.entryType,
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/journal/${id}`, { method: "DELETE" });
          break;
        }
        case "resolution_node": {
          const n = target.item;
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  resolutionNodes: prev.resolutionNodes.filter((x) => x.id !== id),
                  resolutionEdges: prev.resolutionEdges.filter(
                    (e) => e.sourceNodeId !== id && e.targetNodeId !== id
                  ),
                }
              : prev
          );
          setUndoToast({
            id: toastId,
            label: `Meta excluída: ${n.title}`,
            onUndo: async () => {
              await fetch("/api/resolutions/nodes", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  boardId: n.boardId,
                  title: n.title,
                  notes: n.notes,
                  kind: n.kind,
                  category: n.category,
                  color: n.color,
                  x: n.x,
                  y: n.y,
                  width: n.width,
                  height: n.height,
                  completed: n.completed,
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/resolutions/nodes/${id}`, { method: "DELETE" });
          break;
        }
        case "reward": {
          const r = target.item;
          setData((prev) =>
            prev && prev.rewards
              ? {
                  ...prev,
                  rewards: {
                    ...prev.rewards,
                    items: prev.rewards.items.filter((x) => x.id !== id),
                  },
                }
              : prev
          );
          setUndoToast({
            id: toastId,
            label: `Recompensa excluída: ${r.title}`,
            onUndo: async () => {
              await fetch("/api/rewards", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  title: r.title,
                  description: r.description,
                  costPoints: r.costPoints,
                  repeatable: r.repeatable,
                  pinned: r.pinned,
                  linkedResolutionNodeId: r.linkedResolutionNodeId,
                  category: r.category,
                }),
              });
              await refreshRewards();
            },
          });
          await fetch(`/api/rewards/${id}`, { method: "DELETE" });
          break;
        }
        case "routine_block": {
          const b = target.item;
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  routineBlocks: (prev.routineBlocks ?? []).filter(
                    (x) => x.id !== id
                  ),
                  routineBlockLogs: (prev.routineBlockLogs ?? []).filter(
                    (l) => l.blockId !== id
                  ),
                }
              : prev
          );
          setUndoToast({
            id: toastId,
            label: `Bloco removido: ${b.title}`,
            onUndo: async () => {
              await fetch("/api/routine", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  daysOfWeek:
                    b.recurrenceWeekdays && b.recurrenceWeekdays.length > 0
                      ? b.recurrenceWeekdays
                      : [b.dayOfWeek],
                  title: b.title,
                  startTime: b.startTime,
                  endTime: b.endTime,
                  colorVariant: b.colorVariant,
                  notes: b.notes ?? null,
                  linkedHabitId: b.linkedHabitId ?? null,
                  linkedResolutionId: b.linkedResolutionId ?? null,
                  seriesId: b.seriesId ?? null,
                  recurrenceFrequency: b.recurrenceFrequency ?? "weekly",
                  recurrenceInterval: b.recurrenceInterval ?? 1,
                  recurrenceWeekdays: b.recurrenceWeekdays ?? [b.dayOfWeek],
                  recurrenceStartDate: b.recurrenceStartDate ?? null,
                  recurrenceEndType: b.recurrenceEndType ?? "never",
                  recurrenceEndDate: b.recurrenceEndDate ?? null,
                  recurrenceCount: b.recurrenceCount ?? null,
                  recurrenceDurationValue: b.recurrenceDurationValue ?? null,
                  recurrenceDurationUnit: b.recurrenceDurationUnit ?? null,
                  recurrenceExcludedDates: b.recurrenceExcludedDates ?? [],
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/routine/${id}`, { method: "DELETE" });
          break;
        }
        case "calendar_event": {
          const ev = target.item;
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  calendarEvents: (prev.calendarEvents ?? []).filter(
                    (x) => x.id !== id
                  ),
                }
              : prev
          );
          setUndoToast({
            id: toastId,
            label:
              ev.kind === "birthday"
                ? `Aniversário removido: ${ev.title}`
                : `Evento removido: ${ev.title}`,
            onUndo: async () => {
              await fetch("/api/calendar", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  kind: ev.kind,
                  title: ev.title,
                  eventDate: ev.eventDate,
                  startTime: ev.startTime ?? null,
                  endTime: ev.endTime ?? null,
                  allDay: ev.allDay,
                  colorVariant: ev.colorVariant,
                  notes: ev.notes ?? null,
                  seriesId: ev.seriesId ?? null,
                  recurrenceFrequency: ev.recurrenceFrequency ?? "none",
                  recurrenceInterval: ev.recurrenceInterval ?? 1,
                  recurrenceWeekdays: ev.recurrenceWeekdays ?? null,
                  recurrenceStartDate: ev.recurrenceStartDate ?? null,
                  recurrenceEndType: ev.recurrenceEndType ?? "never",
                  recurrenceEndDate: ev.recurrenceEndDate ?? null,
                  recurrenceCount: ev.recurrenceCount ?? null,
                  recurrenceDurationValue: ev.recurrenceDurationValue ?? null,
                  recurrenceDurationUnit: ev.recurrenceDurationUnit ?? null,
                  recurrenceExcludedDates: ev.recurrenceExcludedDates ?? [],
                }),
              });
              await refresh();
            },
          });
          await fetch(`/api/calendar/${id}`, { method: "DELETE" });
          break;
        }
      }
    },
    [refresh, refreshRewards]
  );

  const undoActionCard = useCallback(
    async (card: ToolActionCard) => {
      if (!card.entityId) return;
      const endpointMap: Record<string, string> = {
        transaction: `/api/transactions/${card.entityId}`,
        savings_goal: `/api/goals/${card.entityId}`,
        subscription: `/api/subscriptions/${card.entityId}`,
        credit_card: `/api/cards/${card.entityId}`,
        task: `/api/tasks/${card.entityId}`,
        calendar_event: `/api/calendar/${card.entityId}`,
        routine_block: `/api/routine/${card.entityId}`,
        reminder: `/api/reminders/${card.entityId}`,
        habit: `/api/habits/${card.entityId}`,
        meal: `/api/meals/${card.entityId}`,
        journal: `/api/journal/${card.entityId}`,
        resolution_board: `/api/resolutions/boards/${card.entityId}`,
        resolution_node: `/api/resolutions/nodes/${card.entityId}`,
        reward: `/api/rewards/${card.entityId}`,
      };
      if (card.entityType === "habit_log") {
        await fetch(`/api/habits/${card.entityId}/toggle`, { method: "POST" });
      } else if (card.entityType === "routine_block_log") {
        await fetch(`/api/routine/${card.entityId}/toggle`, { method: "POST" });
      } else {
        const url = endpointMap[card.entityType];
        if (!url) return;
        await fetch(url, { method: "DELETE" });
      }
      await refresh();
    },
    [refresh]
  );

  const patchData = useCallback(
    (updater: (prev: OverviewPayload) => OverviewPayload) => {
      setData((prev) => (prev ? updater(prev) : prev));
    },
    []
  );

  const updateProfileOptimistic = useCallback(
    async (
      patch: Partial<UserProfile>
    ): Promise<{ ok: boolean; profile?: UserProfile; error?: string }> => {
      const prevSnapshot = dataRef.current;
      const userId = prevSnapshot?.profile.userId;

      setData((prev) =>
        prev
          ? {
              ...prev,
              profile: {
                ...prev.profile,
                ...patch,
              },
            }
          : prev
      );

      if (
        userId &&
        (patch.onboardingCompleted !== undefined ||
          patch.focusModules !== undefined)
      ) {
        const currentStored = loadStoredOnboardingPrefs(userId);
        saveStoredOnboardingPrefs({
          userId,
          onboardingCompleted:
            patch.onboardingCompleted ??
            currentStored?.onboardingCompleted ??
            prevSnapshot?.profile.onboardingCompleted ??
            false,
          focusModules:
            patch.focusModules !== undefined
              ? patch.focusModules
              : (currentStored?.focusModules ??
                prevSnapshot?.profile.focusModules ??
                null),
        });
      }

      try {
        const res = await fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          if (prevSnapshot) setData(prevSnapshot);
          return {
            ok: false,
            error: j.error || "Não foi possível salvar suas preferências.",
          };
        }
        const saved = (await res.json()) as UserProfile;
        setData((prev) =>
          prev
            ? {
                ...prev,
                profile: {
                  ...prev.profile,
                  ...saved,
                },
              }
            : prev
        );
        return { ok: true, profile: saved };
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
        return { ok: false, error: "Erro de conexão ao salvar perfil." };
      }
    },
    []
  );

  const hasAnyUserData = useMemo(() => {
    if (!data) return false;
    return (
      data.transactions.length > 0 ||
      data.subscriptions.length > 0 ||
      data.savingsGoals.length > 0 ||
      data.creditCards.length > 0 ||
      data.tasks.length > 0 ||
      (data.calendarEvents?.length ?? 0) > 0 ||
      (data.routineBlocks?.length ?? 0) > 0 ||
      data.reminders.length > 0 ||
      data.habits.length > 0 ||
      data.meals.length > 0 ||
      data.journalEntries.length > 0 ||
      data.resolutionNodes.length > 0 ||
      data.resolutionBoards.length > 0 ||
      data.messages.some((m) => m.role === "user") ||
      data.profile.monthlyIncomePersonal > 0 ||
      data.profile.monthlyIncomeBusiness > 0
    );
  }, [data]);

  const effectiveFocusModules = useMemo<FocusModule[]>(() => {
    if (!data) return DEFAULT_FOCUS_MODULES;
    const stored = loadStoredOnboardingPrefs(data.profile.userId);
    const explicit = data.profile.focusModules ?? stored?.focusModules ?? null;
    if (explicit && explicit.length > 0) {
      return explicit;
    }
    if (hasAnyUserData) {
      const inferred: FocusModule[] = [];
      if (
        data.transactions.length > 0 ||
        data.subscriptions.length > 0 ||
        data.savingsGoals.length > 0 ||
        data.creditCards.length > 0 ||
        data.profile.monthlyIncomePersonal > 0 ||
        data.profile.monthlyIncomeBusiness > 0
      ) {
        inferred.push("finances");
      }
      if (data.tasks.length > 0) inferred.push("tasks");
      if (data.reminders.length > 0) inferred.push("reminders");
      if (data.habits.length > 0) inferred.push("habits");
      if (
        data.resolutionNodes.length > 0 ||
        data.resolutionBoards.length > 0
      ) {
        inferred.push("resolutions");
      }
      if (data.meals.length > 0) inferred.push("diet");
      if (data.journalEntries.length > 0) inferred.push("journal");
      if (
        (data.rewards?.items.some((r) => !r.archived && r.pinned) ?? false) ||
        (data.rewards?.items.some((r) => !r.archived) ?? false)
      ) {
        inferred.push("rewards");
      }
      return inferred.length > 0 ? inferred : DEFAULT_FOCUS_MODULES;
    }
    return DEFAULT_FOCUS_MODULES;
  }, [data, hasAnyUserData]);

  const needsOnboarding = useMemo(() => {
    if (!data || loading) return false;
    if (hasAnyUserData) return false;
    const stored = loadStoredOnboardingPrefs(data.profile.userId);
    const completed = Boolean(
      data.profile.onboardingCompleted || stored?.onboardingCompleted
    );
    return !completed;
  }, [data, loading, hasAnyUserData]);

  const saveOnboardingAndFocus = useCallback(
    async (opts: { displayName?: string; focusModules: FocusModule[] }) => {
      const cleanModules: FocusModule[] =
        opts.focusModules.length > 0
          ? opts.focusModules
          : DEFAULT_FOCUS_MODULES;
      await updateProfileOptimistic({
        ...(opts.displayName?.trim()
          ? { displayName: opts.displayName.trim() }
          : {}),
        onboardingCompleted: true,
        focusModules: cleanModules,
      });
    },
    [updateProfileOptimistic]
  );

  const updateFocusModules = useCallback(
    async (modules: FocusModule[]) => {
      const cleanModules: FocusModule[] =
        modules.length > 0 ? modules : DEFAULT_FOCUS_MODULES;
      await updateProfileOptimistic({
        onboardingCompleted: true,
        focusModules: cleanModules,
      });
    },
    [updateProfileOptimistic]
  );

  return (
    <TonyContext.Provider
      value={{
        data,
        loading,
        sendingChat,
        pendingChat,
        failedChatMessages,
        activeTab,
        setActiveTab,
        financeSubTab,
        setFinanceSubTab,
        openFinancesTab,
        rewardsSubTab,
        setRewardsSubTab,
        openRewardsTab,
        tasksSubTab,
        setTasksSubTab,
        openTasksTab,
        voiceOpen,
        setVoiceOpen,
        dueToast,
        dismissDueToast: () => setDueToast(null),
        rewardToast,
        dismissRewardToast,
        showRewardToast,
        undoToast,
        dismissUndoToast,
        showUndoAction,
        triggerUndoToast,
        deleteWithUndo,
        refresh,
        refreshRewards,
        patchData,
        updateProfileOptimistic,
        hasAnyUserData,
        effectiveFocusModules,
        needsOnboarding,
        saveOnboardingAndFocus,
        updateFocusModules,
        equipCosmeticOptimistic,
        purchaseCosmeticOptimistic,
        redeemRewardOptimistic,
        sendChat,
        retryFailedChat,
        dismissFailedChat,
        clearChat,
        undoActionCard,
        toggleHabitOptimistic,
        updateHabitProgressOptimistic,
        toggleHabitExcuseOptimistic,
        toggleReminderOptimistic,
        setTaskStatusOptimistic,
        setTaskOccurrenceStatusOptimistic,
        archiveTasksOptimistic,
        deleteTasksBatchOptimistic,
        toggleBillPaymentOptimistic,
        saveCreditCardOptimistic,
        saveCardInvoiceOptimistic,
        toggleResolutionNodeOptimistic,
      }}
    >
      {children}
    </TonyContext.Provider>
  );
}

export function useOptionalTony() {
  return useContext(TonyContext);
}

export function useTony() {
  const ctx = useContext(TonyContext);
  if (!ctx) throw new Error("useTony must be used inside TonyProvider");
  return ctx;
}
