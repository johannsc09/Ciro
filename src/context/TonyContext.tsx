"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  registerNotificationWorker,
  showBrowserNotification,
  subscribeBrowserToWebPush,
} from "@/lib/notifications";
import type {
  ChatMessage,
  CreditCard,
  HabitWithStats,
  JournalEntry,
  MealEntry,
  MealType,
  NavTab,
  OverviewPayload,
  ReminderItem,
  ResolutionNode,
  SavingsGoal,
  Subscription,
  TaskItem,
  TaskStatus,
  ToolActionCard,
  Transaction,
} from "@/types/domain";
import type { PendingChatContext } from "@/components/chat/AiThinkingBar";

export interface UndoToastItem {
  id: string;
  label: string;
  closing?: boolean;
  onUndo: () => Promise<void>;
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
  | { type: "resolution_node"; item: ResolutionNode };

interface SendChatOptions {
  text?: string;
  imageFile?: File | null;
  audioBlob?: Blob | null;
  mealTypeHint?: MealType;
}

export type FinanceSubTab = "overview" | "tx" | "bills" | "cards" | "goals";

interface TonyContextValue {
  data: OverviewPayload | null;
  loading: boolean;
  sendingChat: boolean;
  pendingChat: PendingChatContext | null;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  financeSubTab: FinanceSubTab;
  setFinanceSubTab: (tab: FinanceSubTab) => void;
  openFinancesTab: (subTab?: FinanceSubTab) => void;
  voiceOpen: boolean;
  setVoiceOpen: (open: boolean) => void;
  dueToast: ReminderItem | null;
  dismissDueToast: () => void;
  undoToast: UndoToastItem | null;
  dismissUndoToast: () => void;
  triggerUndoToast: () => Promise<void>;
  deleteWithUndo: (target: DeletableEntity) => Promise<void>;
  refresh: () => Promise<void>;
  sendChat: (opts: SendChatOptions) => Promise<void>;
  clearChat: () => Promise<void>;
  undoActionCard: (card: ToolActionCard) => Promise<void>;
  toggleHabitOptimistic: (habitId: string, dateKey?: string) => Promise<void>;
  toggleReminderOptimistic: (reminderId: string, completed: boolean) => Promise<void>;
  setTaskStatusOptimistic: (taskId: string, status: TaskStatus) => Promise<void>;
  toggleBillPaymentOptimistic: (
    subscriptionId: string,
    monthKey: string,
    paid: boolean
  ) => Promise<void>;
  toggleResolutionNodeOptimistic: (
    nodeId: string,
    completed: boolean
  ) => Promise<void>;
}

const TonyContext = createContext<TonyContextValue | null>(null);

const NOTIFIED_STORAGE_KEY = "ciro_notified_reminders_v1";

function loadNotifiedKeys(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(NOTIFIED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === "string").slice(-120));
    }
  } catch {
    // storage indisponível
  }
  return new Set();
}

function saveNotifiedKeys(keys: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    const arr = Array.from(keys).slice(-120);
    window.localStorage.setItem(NOTIFIED_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // storage indisponível
  }
}

export function TonyProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [sendingChat, setSendingChat] = useState(false);
  const [pendingChat, setPendingChat] = useState<PendingChatContext | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>("now");
  const [financeSubTab, setFinanceSubTab] = useState<FinanceSubTab>("overview");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [dueToast, setDueToast] = useState<ReminderItem | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastItem | null>(null);
  const notifiedKeysRef = useRef<Set<string> | null>(null);

  const openFinancesTab = useCallback((subTab: FinanceSubTab = "overview") => {
    setFinanceSubTab(subTab);
    setActiveTab("finances");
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

  // Fecha o toast de desfazer automaticamente após 10 segundos (com animação de saída)
  useEffect(() => {
    if (!undoToast || undoToast.closing) return;
    const timer = setTimeout(() => {
      dismissUndoToast();
    }, 10000);
    return () => clearTimeout(timer);
  }, [undoToast, dismissUndoToast]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/overview", { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/auth";
        return;
      }
      if (!res.ok) return;
      const json = (await res.json()) as OverviewPayload;
      setData(json);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh().then(() => {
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

  const sendChat = useCallback(
    async (opts: SendChatOptions) => {
      const optimisticId = `__optimistic__${Date.now()}`;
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
        createdAt: new Date().toISOString(),
      };

      setPendingChat({
        text: trimmedText,
        hasImage: Boolean(opts.imageFile),
        hasAudio: Boolean(opts.audioBlob),
      });
      setSendingChat(true);

      // Mostra a mensagem imediatamente no chat (estilo WhatsApp)
      setData((prev) =>
        prev
          ? { ...prev, messages: [...prev.messages, optimisticMessage] }
          : prev
      );

      try {
        const form = new FormData();
        if (opts.text) form.append("text", opts.text);
        if (opts.mealTypeHint) form.append("mealTypeHint", opts.mealTypeHint);
        if (opts.imageFile) form.append("image", opts.imageFile);
        if (opts.audioBlob) {
          const ext = opts.audioBlob.type.includes("mp4") ? "mp4" : "webm";
          form.append("audio", opts.audioBlob, `audio.${ext}`);
        }
        const res = await fetch("/api/chat", {
          method: "POST",
          body: form,
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Erro ao enviar mensagem");
        }
        await refresh();
      } catch (err) {
        // Remove a bolha otimista se o envio falhar
        setData((prev) =>
          prev
            ? {
                ...prev,
                messages: prev.messages.filter((m) => m.id !== optimisticId),
              }
            : prev
        );
        throw err;
      } finally {
        if (localImagePreview) URL.revokeObjectURL(localImagePreview);
        setSendingChat(false);
        setPendingChat(null);
      }
    },
    [data?.profile.userId, refresh]
  );

  const clearChat = useCallback(async () => {
    const res = await fetch("/api/chat", { method: "DELETE" });
    if (!res.ok) {
      throw new Error("Erro ao limpar conversa");
    }
    await refresh();
  }, [refresh]);

  const toggleHabitOptimistic = useCallback(
    async (habitId: string, dateKey?: string) => {
      const todayKey = new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      });
      const targetDate = dateKey || todayKey;
      let desiredCompleted = true;

      const shiftKey = (dk: string, delta: number) => {
        const [y, m, d] = dk.split("-").map(Number);
        return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
      };

      const prevSnapshot = data;
      setData((prev) => {
        if (!prev) return prev;
        const yesterdayKey = shiftKey(todayKey, -1);
        return {
          ...prev,
          habits: prev.habits.map((h) => {
            if (h.id !== habitId) return h;
            const hasDate = h.completedDates.includes(targetDate);
            desiredCompleted = !hasDate;
            const nextDates = hasDate
              ? h.completedDates.filter((d) => d !== targetDate)
              : [...h.completedDates, targetDate].sort();
            const set = new Set(nextDates);
            const completedToday = set.has(todayKey);
            let streak = 0;
            let cursor = completedToday
              ? todayKey
              : set.has(yesterdayKey)
                ? yesterdayKey
                : "";
            while (cursor && set.has(cursor)) {
              streak += 1;
              cursor = shiftKey(cursor, -1);
            }
            return {
              ...h,
              completedDates: nextDates,
              completedToday,
              streak,
            };
          }),
        };
      });

      try {
        const res = await fetch(`/api/habits/${habitId}/toggle`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date: targetDate, completed: desiredCompleted }),
        });
        if (!res.ok) throw new Error("Falha ao salvar hábito");
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [data]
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
    async (taskId: string, status: TaskStatus) => {
      const prevSnapshot = data;
      setData((prev) =>
        prev
          ? {
              ...prev,
              tasks: prev.tasks.map((t) =>
                t.id === taskId ? { ...t, status } : t
              ),
            }
          : prev
      );
      try {
        const res = await fetch(`/api/tasks/${taskId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
        if (!res.ok) throw new Error("Falha ao atualizar tarefa");
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [data]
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

  const toggleResolutionNodeOptimistic = useCallback(
    async (nodeId: string, completed: boolean) => {
      const prevSnapshot = data;
      setData((prev) =>
        prev
          ? {
              ...prev,
              resolutionNodes: prev.resolutionNodes.map((n) =>
                n.id === nodeId ? { ...n, completed } : n
              ),
            }
          : prev
      );
      try {
        const res = await fetch(`/api/resolutions/nodes/${nodeId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ completed }),
        });
        if (!res.ok) throw new Error("Falha ao atualizar resolução");
      } catch {
        if (prevSnapshot) setData(prevSnapshot);
      }
    },
    [data]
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
          setData((prev) =>
            prev
              ? { ...prev, transactions: prev.transactions.filter((x) => x.id !== id) }
              : prev
          );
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
      }
    },
    [refresh]
  );

  const undoActionCard = useCallback(
    async (card: ToolActionCard) => {
      if (!card.entityId) return;
      const endpointMap: Record<string, string> = {
        transaction: `/api/transactions/${card.entityId}`,
        savings_goal: `/api/goals/${card.entityId}`,
        subscription: `/api/subscriptions/${card.entityId}`,
        task: `/api/tasks/${card.entityId}`,
        reminder: `/api/reminders/${card.entityId}`,
        habit: `/api/habits/${card.entityId}`,
        meal: `/api/meals/${card.entityId}`,
        journal: `/api/journal/${card.entityId}`,
        resolution_node: `/api/resolutions/nodes/${card.entityId}`,
      };
      if (card.entityType === "habit_log") {
        await fetch(`/api/habits/${card.entityId}/toggle`, { method: "POST" });
      } else {
        const url = endpointMap[card.entityType];
        if (!url) return;
        await fetch(url, { method: "DELETE" });
      }
      await refresh();
    },
    [refresh]
  );

  return (
    <TonyContext.Provider
      value={{
        data,
        loading,
        sendingChat,
        pendingChat,
        activeTab,
        setActiveTab,
        financeSubTab,
        setFinanceSubTab,
        openFinancesTab,
        voiceOpen,
        setVoiceOpen,
        dueToast,
        dismissDueToast: () => setDueToast(null),
        undoToast,
        dismissUndoToast,
        triggerUndoToast,
        deleteWithUndo,
        refresh,
        sendChat,
        clearChat,
        undoActionCard,
        toggleHabitOptimistic,
        toggleReminderOptimistic,
        setTaskStatusOptimistic,
        toggleBillPaymentOptimistic,
        toggleResolutionNodeOptimistic,
      }}
    >
      {children}
    </TonyContext.Provider>
  );
}

export function useTony() {
  const ctx = useContext(TonyContext);
  if (!ctx) throw new Error("useTony must be used inside TonyProvider");
  return ctx;
}
