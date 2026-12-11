"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Award,
  Bell,
  BookOpen,
  CalendarRange,
  Camera,
  Check,
  Circle,
  Flame,
  Gift,
  GitBranch,
  MessageSquare,
  Mic,
  RefreshCw,
  Repeat,
  Send,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Square,
  Target,
  Utensils,
  X,
} from "lucide-react";
import { DEFAULT_FOCUS_MODULES, useTony } from "@/context/TonyContext";
import { useFormatters } from "@/hooks/useFormatters";
import { CiroCharacter } from "@/components/ciro/CiroCharacter";
import { NowRoutineCard } from "@/components/now/NowRoutineCard";
import { EditorModal } from "@/components/ui/EditorModal";
import { FOCUS_MODULE_BY_ID, FOCUS_MODULES_META } from "@/lib/focus-modules";
import { isRewardReadyToRedeem } from "@/lib/rewards/engine";
import { computeGoalPace, formatDeadlineBR } from "@/lib/finances/goal-pace";
import { formatHabitNumber, resolveHabitColorHex } from "@/lib/habits/habit-math";
import type { FocusModule } from "@/types/domain";

const FIRST_STEPS_DISMISSED_KEY = "ciro_first_steps_dismissed_v1";

function isFirstStepsDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(FIRST_STEPS_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function NowDashboardView() {
  const {
    data,
    sendingChat,
    sendChat,
    setActiveTab,
    openFinancesTab,
    setVoiceOpen,
    toggleHabitOptimistic,
    updateHabitProgressOptimistic,
    toggleReminderOptimistic,
    setTaskStatusOptimistic,
    toggleBillPaymentOptimistic,
    redeemRewardOptimistic,
    hasAnyUserData,
    effectiveFocusModules,
    updateFocusModules,
  } = useTony();
  const { formatCurrency: formatBRL, formatDate } = useFormatters();
  const [redeemingPinned, setRedeemingPinned] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [draftFocusModules, setDraftFocusModules] = useState<FocusModule[]>([]);
  const [savingFocus, setSavingFocus] = useState(false);
  const [firstStepsDismissed, setFirstStepsDismissed] = useState(() =>
    isFirstStepsDismissed()
  );
  const [quickPrompt, setQuickPrompt] = useState("");
  const [chatExpanded, setChatExpanded] = useState(false);
  const [financePreviewTab, setFinancePreviewTab] = useState<
    "tx" | "bills" | "goals"
  >("tx");
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());
  const [briefingText, setBriefingText] = useState<string | null>(null);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const briefingRequestedDayRef = useRef<string | null>(null);
  const chatMorphRef = useRef<HTMLDivElement | null>(null);
  const promptInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioStartedAtRef = useRef<number>(0);
  const audioChunksRef = useRef<Blob[]>([]);

  // Fechar expansão do chat ao clicar fora ou apertar Escape
  useEffect(() => {
    if (!chatExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setChatExpanded(false);
        promptInputRef.current?.blur();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (
        chatMorphRef.current &&
        !chatMorphRef.current.contains(e.target as Node)
      ) {
        setChatExpanded(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown);
    };
  }, [chatExpanded]);

  const todayKey = useMemo(
    () =>
      new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      }),
    []
  );
  const currentMonthKey = todayKey.slice(0, 7);

  const cachedBriefing =
    data?.profile.dailyBriefingDate === todayKey &&
    data.profile.dailyBriefingText?.trim()
      ? data.profile.dailyBriefingText
      : null;

  const activeBriefing = briefingText ?? cachedBriefing;

  const fetchDailyBriefing = useCallback(async (force: boolean) => {
    setBriefingLoading(true);
    try {
      const res = await fetch("/api/briefing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { text?: string };
      if (json.text) {
        setBriefingText(json.text);
      }
    } catch {
      // Falha silenciosa: usuário pode clicar em Atualizar
    } finally {
      setBriefingLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!data || !hasAnyUserData) return;
    if (cachedBriefing) return;
    if (briefingRequestedDayRef.current === todayKey) return;
    briefingRequestedDayRef.current = todayKey;
    void fetchDailyBriefing(false);
  }, [data, hasAnyUserData, cachedBriefing, todayKey, fetchDailyBriefing]);

  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    []
  );

  // Finanças do mês e de hoje
  const financeStats = useMemo(() => {
    const txs = data?.transactions ?? [];
    const monthTxs = txs.filter(
      (t) =>
        new Date(t.occurredAt)
          .toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })
          .slice(0, 7) === currentMonthKey
    );
    const todayExpense = txs
      .filter(
        (t) =>
          t.type === "expense" &&
          new Date(t.occurredAt).toLocaleDateString("en-CA", {
            timeZone: "America/Sao_Paulo",
          }) === todayKey
      )
      .reduce((s, t) => s + t.amount, 0);

    const monthIncome = monthTxs
      .filter((t) => t.type === "income")
      .reduce((s, t) => s + t.amount, 0);
    const monthExpense = monthTxs
      .filter((t) => t.type === "expense")
      .reduce((s, t) => s + t.amount, 0);
    const monthGoalDeposit = monthTxs
      .filter((t) => t.type === "expense" && Boolean(t.savingsGoalId))
      .reduce((s, t) => s + t.amount, 0);
    const monthExpenseCommon = Math.max(0, monthExpense - monthGoalDeposit);

    const activeBills = (data?.subscriptions ?? [])
      .filter((s) => s.active)
      .sort((a, b) => a.billingDay - b.billingDay);
    const activeBillIdSet = new Set(activeBills.map((b) => b.id));

    const subsMonthly = activeBills.reduce(
      (sum, s) =>
        sum + (s.billingCycle === "yearly" ? s.amount / 12 : s.amount),
      0
    );

    const paidBillIds = new Set(
      (data?.billPayments ?? [])
        .filter((p) => p.monthKey === currentMonthKey && p.paid)
        .map((p) => p.subscriptionId)
    );
    const linkedSpentByBillId = new Map<string, number>();
    for (const t of monthTxs) {
      if (t.type !== "expense" || !t.subscriptionId) continue;
      linkedSpentByBillId.set(
        t.subscriptionId,
        (linkedSpentByBillId.get(t.subscriptionId) ?? 0) + t.amount
      );
    }

    const billsMonthlyEffective = activeBills.reduce((sum, b) => {
      const planned = b.billingCycle === "yearly" ? b.amount / 12 : b.amount;
      const spent = linkedSpentByBillId.get(b.id) ?? 0;
      return sum + Math.max(planned, spent);
    }, 0);

    const monthInvoices = (data?.cardInvoices ?? []).filter(
      (inv) => inv.monthKey === currentMonthKey
    );
    const monthInvoiceIdSet = new Set(monthInvoices.map((inv) => inv.id));
    const linkedPaidByInvoiceId = new Map<string, number>();
    for (const t of monthTxs) {
      if (t.type !== "expense" || !t.cardInvoiceId) continue;
      if (!monthInvoiceIdSet.has(t.cardInvoiceId)) continue;
      linkedPaidByInvoiceId.set(
        t.cardInvoiceId,
        (linkedPaidByInvoiceId.get(t.cardInvoiceId) ?? 0) + t.amount
      );
    }
    const cardsMonthEffective = monthInvoices.reduce((sum, inv) => {
      const paidTx = linkedPaidByInvoiceId.get(inv.id) ?? 0;
      return sum + Math.max(inv.amount, paidTx);
    }, 0);

    const unlinkedMonthExpense = monthTxs
      .filter(
        (t) =>
          t.type === "expense" &&
          (!t.subscriptionId || !activeBillIdSet.has(t.subscriptionId)) &&
          !(t.cardInvoiceId && monthInvoiceIdSet.has(t.cardInvoiceId))
      )
      .reduce((s, t) => s + t.amount, 0);

    const fixedMonthlyIncome =
      (data?.profile.monthlyIncomePersonal ?? 0) +
      (data?.profile.monthlyIncomeBusiness ?? 0);
    const totalInflow = monthIncome + fixedMonthlyIncome;
    const totalOutflow =
      unlinkedMonthExpense + billsMonthlyEffective + cardsMonthEffective;

    const paidBillsCount = activeBills.filter((b) =>
      b.kind === "budget"
        ? (linkedSpentByBillId.get(b.id) ?? 0) >= b.amount
        : paidBillIds.has(b.id)
    ).length;
    const todayDayNum = Number(todayKey.slice(8, 10));

    const goals = data?.savingsGoals ?? [];

    return {
      monthIncome,
      monthExpense,
      monthExpenseCommon,
      monthGoalDeposit,
      monthBalance: totalInflow - totalOutflow,
      todayExpense,
      subsMonthly,
      recent: txs.slice(0, 4),
      monthTxCount: monthTxs.length,
      activeBills,
      paidBillIds,
      linkedSpentByBillId,
      paidBillsCount,
      todayDayNum,
      goals,
    };
  }, [
    data?.profile.monthlyIncomePersonal,
    data?.profile.monthlyIncomeBusiness,
    data?.transactions,
    data?.subscriptions,
    data?.billPayments,
    data?.cardInvoices,
    data?.savingsGoals,
    currentMonthKey,
    todayKey,
  ]);

  // Hábitos
  const habitStats = useMemo(() => {
    const habits = data?.habits ?? [];
    const quickHabits = habits.filter((h) => h.showOnNow !== false);
    const doneToday = habits.filter((h) => h.completedToday).length;
    const bestStreak = habits.reduce((max, h) => Math.max(max, h.streak), 0);
    return {
      habits,
      quickHabits,
      doneToday,
      total: habits.length,
      bestStreak,
    };
  }, [data?.habits]);

  // Tarefas
  const taskStats = useMemo(() => {
    const all = data?.tasks ?? [];
    const pending = all.filter((t) => t.status !== "done");
    const priorityRank = { high: 0, medium: 1, low: 2 };
    const sorted = [...pending].sort(
      (a, b) => priorityRank[a.priority] - priorityRank[b.priority]
    );
    const highCount = pending.filter((t) => t.priority === "high").length;
    return {
      pendingCount: pending.length,
      highCount,
      topTasks: sorted.slice(0, 5),
    };
  }, [data?.tasks]);

  // Lembretes
  const upcomingReminders = useMemo(() => {
    return (data?.reminders ?? [])
      .filter((r) => !r.completed)
      .sort((a, b) => a.remindAt.localeCompare(b.remindAt))
      .slice(0, 4);
  }, [data?.reminders]);

  // Dieta hoje
  const dietStats = useMemo(() => {
    const todayMeals = (data?.meals ?? []).filter(
      (m) =>
        new Date(m.eatenAt).toLocaleDateString("en-CA", {
          timeZone: "America/Sao_Paulo",
        }) === todayKey
    );
    const calories = todayMeals.reduce((s, m) => s + m.calories, 0);
    const protein = Math.round(todayMeals.reduce((s, m) => s + m.proteinG, 0));
    const carbs = Math.round(todayMeals.reduce((s, m) => s + m.carbsG, 0));
    const fat = Math.round(todayMeals.reduce((s, m) => s + m.fatG, 0));
    const goal = data?.profile.dailyCalorieGoal ?? 2100;
    const pct = Math.min(100, Math.round((calories / Math.max(1, goal)) * 100));
    return {
      calories,
      protein,
      carbs,
      fat,
      goal,
      pct,
      mealsCount: todayMeals.length,
    };
  }, [data?.meals, data?.profile, todayKey]);

  // Resoluções
  const resolutionStats = useMemo(() => {
    const boards = data?.resolutionBoards ?? [];
    const nodes = data?.resolutionNodes ?? [];
    const activeBoard = boards[0] ?? null;
    const activeNodes = activeBoard
      ? nodes.filter((n) => n.boardId === activeBoard.id)
      : [];
    const done = activeNodes.filter((n) => n.completed).length;
    const total = activeNodes.length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { activeBoard, done, total, pct };
  }, [data?.resolutionBoards, data?.resolutionNodes]);

  const latestJournal = data?.journalEntries?.[0] ?? null;
  const equippedCosmetics =
    data?.rewards?.equippedCosmetics ?? data?.profile.equippedCosmetics ?? {};
  const rewardCardStats = useMemo(() => {
    const rw = data?.rewards;
    const summary = rw?.summary;
    const activeItems = (rw?.items ?? []).filter((i) => !i.archived);
    const pinned =
      activeItems.find((i) => i.pinned) ?? activeItems[0] ?? null;
    const completedNodeIds = new Set(
      (data?.resolutionNodes ?? []).filter((n) => n.completed).map((n) => n.id)
    );
    const available = summary?.availablePoints ?? 0;
    const pinnedReady = pinned
      ? isRewardReadyToRedeem(pinned, available, completedNodeIds)
      : false;
    const pinnedPct =
      pinned && pinned.costPoints > 0
        ? Math.min(100, Math.round((available / pinned.costPoints) * 100))
        : pinnedReady
          ? 100
          : 0;
    return {
      available,
      appStreak: summary?.appStreak ?? 0,
      activeModulesToday: summary?.activeModulesToday ?? [],
      unlockedCosmeticsCount: summary?.unlockedCosmeticsCount ?? 0,
      totalCosmeticsCount: summary?.totalCosmeticsCount ?? 0,
      pinned,
      pinnedReady,
      pinnedPct,
    };
  }, [data?.rewards, data?.resolutionNodes]);

  // Sugestões inteligentes adaptadas ao contexto real do usuário (preenchem o campo para edição)
  const quickSuggestions = useMemo(() => {
    const nextSub = (data?.resolutionNodes ?? []).find(
      (n) => n.kind === "sub" && !n.completed
    );
    const pendingHabit = (data?.habits ?? []).find((h) => !h.completedToday);
    return [
      {
        label: 'Registrar gasto rápido: "Gastei 35 reais no almoço"',
        fill: "Gastei 35 reais no almoço de hoje",
      },
      {
        label: 'Agendar lembrete: "Me lembre amanhã às 14h de..."',
        fill: "Me lembre amanhã às 14h de ",
      },
      pendingHabit
        ? {
            label: `Marcar hábito: "Concluí ${pendingHabit.name} hoje"`,
            fill: `Marcar meu hábito "${pendingHabit.name}" como feito hoje`,
          }
        : {
            label: 'Consultar finanças: "Como está meu saldo este mês?"',
            fill: "Como está meu resumo financeiro deste mês?",
          },
      nextSub
        ? {
            label: `Avançar meta: "Me ajude com ${nextSub.title}"`,
            fill: `Me ajude com passos práticos para concluir "${nextSub.title}"`,
          }
        : {
            label: 'Criar tarefa: "Adicionar tarefa para fazer hoje"',
            fill: "Criar tarefa prioritária: ",
          },
    ];
  }, [data?.resolutionNodes, data?.habits]);

  const fillSuggestion = (text: string) => {
    setQuickPrompt(text);
    requestAnimationFrame(() => {
      const input = promptInputRef.current;
      if (!input) return;
      input.focus();
      input.setSelectionRange(text.length, text.length);
    });
  };

  const handleQuickSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickPrompt.trim();
    if (!trimmed || sendingChat) return;
    setQuickPrompt("");
    setChatExpanded(false);
    setActiveTab("chat");
    try {
      await sendChat({ text: trimmed });
    } catch {
      // Erro exibido na aba de conversa
    }
  };

  const handleQuickPhotoSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || sendingChat) return;
    setChatExpanded(false);
    setActiveTab("chat");
    try {
      await sendChat({
        imageFile: file,
        text: "Analise esta refeição e registre calorias e macros.",
      });
    } catch {
      // Erro exibido na aba de conversa
    }
  };

  const handleToggleQuickAudio = async () => {
    if (recordingAudio && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecordingAudio(false);
      return;
    }
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setChatExpanded(false);
      setActiveTab("chat");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const durationMs = Date.now() - audioStartedAtRef.current;
        if (durationMs < 1500) {
          audioChunksRef.current = [];
          setAudioNotice("Áudio muito curto (mínimo 1,5s). Grave um pouco mais.");
          setTimeout(() => {
            setAudioNotice(null);
          }, 4000);
          return;
        }
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size > 0) {
          setChatExpanded(false);
          setActiveTab("chat");
          void sendChat({ audioBlob: blob }).catch(() => {});
        }
      };
      setAudioNotice(null);
      mediaRecorderRef.current = recorder;
      audioStartedAtRef.current = Date.now();
      recorder.start();
      setRecordingAudio(true);
    } catch {
      setChatExpanded(false);
      setActiveTab("chat");
    }
  };

  const focusSet = useMemo(
    () => new Set<FocusModule>(effectiveFocusModules),
    [effectiveFocusModules]
  );

  const hasUserMessage = useMemo(
    () => (data?.messages.some((m) => m.role === "user") ?? false),
    [data?.messages]
  );

  const moduleHasData: Record<FocusModule, boolean> = useMemo(
    () => ({
      finances:
        (data?.transactions.length ?? 0) > 0 ||
        (data?.subscriptions.length ?? 0) > 0 ||
        (data?.savingsGoals.length ?? 0) > 0 ||
        (data?.creditCards.length ?? 0) > 0 ||
        (data?.profile.monthlyIncomePersonal ?? 0) > 0 ||
        (data?.profile.monthlyIncomeBusiness ?? 0) > 0,
      tasks: (data?.tasks.length ?? 0) > 0,
      reminders: (data?.reminders.length ?? 0) > 0,
      habits: (data?.habits.length ?? 0) > 0,
      resolutions:
        (data?.resolutionBoards.length ?? 0) > 0 ||
        (data?.resolutionNodes.length ?? 0) > 0,
      diet: (data?.meals.length ?? 0) > 0,
      journal: (data?.journalEntries.length ?? 0) > 0,
      rewards: Boolean(rewardCardStats.pinned),
    }),
    [data, rewardCardStats.pinned]
  );

  const showFinances = focusSet.has("finances") || moduleHasData.finances;
  const showHabits = focusSet.has("habits") || habitStats.total > 0;
  const showTasks = focusSet.has("tasks") || taskStats.pendingCount > 0;
  const showReminders =
    focusSet.has("reminders") || upcomingReminders.length > 0;
  const showResolutions =
    focusSet.has("resolutions") || resolutionStats.total > 0;
  const showDiet = focusSet.has("diet") || dietStats.mealsCount > 0;
  const showJournal = focusSet.has("journal") || Boolean(latestJournal);
  const showRewards =
    focusSet.has("rewards") || Boolean(rewardCardStats.pinned);

  const hasLeftColumn = showHabits || showTasks || showReminders;
  const hasRightColumn =
    showFinances || showResolutions || showDiet || showJournal;

  const firstSteps = useMemo(() => {
    const chosen = effectiveFocusModules.slice(0, 2);
    const items: Array<{
      id: string;
      label: string;
      done: boolean;
      cta: string;
      target: "chat_focus" | FocusModule;
    }> = [
      {
        id: "first-chat",
        label: "Mandar sua primeira mensagem para o Ciro",
        done: hasUserMessage,
        cta: "Falar agora",
        target: "chat_focus",
      },
    ];
    for (const mod of chosen) {
      const meta = FOCUS_MODULE_BY_ID[mod];
      if (!meta) continue;
      items.push({
        id: `first-${mod}`,
        label: meta.firstStepLabel,
        done: moduleHasData[mod],
        cta: meta.firstStepCta,
        target: mod,
      });
    }
    return items;
  }, [effectiveFocusModules, hasUserMessage, moduleHasData]);

  const handleFirstStepClick = (target: "chat_focus" | FocusModule) => {
    if (target === "chat_focus") {
      setChatExpanded(true);
      promptInputRef.current?.focus();
      return;
    }
    setActiveTab(target);
  };

  const completedFirstSteps = firstSteps.filter((s) => s.done).length;
  const activeModulesWithDataCount = Object.values(moduleHasData).filter(
    Boolean
  ).length;
  const showFirstStepsCard =
    Boolean(data) &&
    !firstStepsDismissed &&
    completedFirstSteps < firstSteps.length &&
    activeModulesWithDataCount < 3;

  const dismissFirstSteps = () => {
    setFirstStepsDismissed(true);
    try {
      window.localStorage.setItem(FIRST_STEPS_DISMISSED_KEY, "1");
    } catch {
      // localStorage indisponível
    }
  };

  const openCustomizeModal = () => {
    setDraftFocusModules([...effectiveFocusModules]);
    setCustomizeOpen(true);
  };

  const toggleDraftFocus = (mod: FocusModule) => {
    setDraftFocusModules((prev) =>
      prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod]
    );
  };

  const handleSaveCustomize = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFocus(true);
    try {
      await updateFocusModules(
        draftFocusModules.length > 0 ? draftFocusModules : DEFAULT_FOCUS_MODULES
      );
      setCustomizeOpen(false);
    } finally {
      setSavingFocus(false);
    }
  };

  const visibleKpis = useMemo(() => {
    const list: Array<"finances" | "habits" | "tasks" | "diet"> = [];
    if (showFinances) list.push("finances");
    if (showHabits) list.push("habits");
    if (showTasks) list.push("tasks");
    if (showDiet) list.push("diet");
    return list;
  }, [showFinances, showHabits, showTasks, showDiet]);

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-6 sm:space-y-7">
        {/* Cabeçalho editorial + ponto focal único da tela */}
        <header className="space-y-4">
          <div className="ciro-reveal ciro-reveal-1 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[13px] font-medium capitalize text-[var(--ink-secondary)]">
                {getGreeting()}, {data?.profile.displayName || "Você"} ·{" "}
                {todayFormatted}
              </p>
              <h1 className="mt-1 font-editorial text-[clamp(1.85rem,3.4vw,2.55rem)] font-medium leading-tight tracking-tight text-[var(--ink-primary)]">
                Como está o seu dia agora?
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openCustomizeModal}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              >
                <SlidersHorizontal
                  aria-hidden={true}
                  className="h-3.5 w-3.5 text-[var(--accent)]"
                />
                <span>Personalizar Agora</span>
              </button>
              {hasAnyUserData && (
                <button
                  type="button"
                  onClick={() => setActiveTab("summary")}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                >
                  <CalendarRange
                    aria-hidden={true}
                    className="h-4 w-4 text-[var(--accent)]"
                  />
                  <span>Resumo Semanal</span>
                </button>
              )}
            </div>
          </div>

          {/* Ponto focal: caixa única com morphing cinematográfico (560ms) + Estação Rápida à direita */}
          <div
            ref={chatMorphRef}
            className={`ciro-reveal ciro-reveal-2 now-chat-morph ${chatExpanded ? "is-open" : ""}`}
          >
            {/* Caixa principal do Ciro (expande e muda proporção continuamente) */}
            <form
              onSubmit={handleQuickSend}
              onClick={() => {
                if (!chatExpanded) {
                  setChatExpanded(true);
                  promptInputRef.current?.focus();
                }
              }}
              className="now-chat-box"
            >
              <div className="now-chat-inner">
                {/* Coluna da Logo Ciro (meio-corpo personalizado com acessórios de cima, olhar fixo) */}
                <div className="now-logo-col">
                  <div className="now-logo-frame">
                    <CiroCharacter
                      variant="bust"
                      size={54}
                      cosmetics={equippedCosmetics}
                      className="now-logo-img"
                    />
                  </div>
                  <span className="now-logo-name font-editorial text-lg font-semibold tracking-tight text-[var(--ink-primary)]">
                    Ciro
                  </span>
                </div>

                {/* Coluna do campo + sugestões que se desdobram suavemente */}
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-center gap-2">
                    <label htmlFor="now-quick-prompt" className="sr-only">
                      Fale com o Ciro agora
                    </label>
                    <input
                      ref={promptInputRef}
                      id="now-quick-prompt"
                      type="text"
                      value={quickPrompt}
                      onFocus={() => setChatExpanded(true)}
                      onChange={(e) => setQuickPrompt(e.target.value)}
                      placeholder="Fale com o Ciro..."
                      className="min-h-[42px] min-w-0 flex-1 bg-transparent px-1.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setVoiceOpen(true);
                      }}
                      aria-label="Abrir modo voz"
                      className="now-inline-voice flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                    >
                      <AudioLines aria-hidden={true} className="h-4 w-4 shrink-0" />
                      <span className="hidden sm:inline">Voz</span>
                    </button>
                    <button
                      type="submit"
                      onClick={(e) => e.stopPropagation()}
                      disabled={!quickPrompt.trim() || sendingChat}
                      className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-45"
                    >
                      <Send aria-hidden={true} className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Enviar</span>
                    </button>
                  </div>

                  {!chatExpanded && !hasUserMessage && (
                    <p className="px-1.5 pb-0.5 text-[11px] leading-snug text-[var(--ink-muted)]">
                      Ex.: &ldquo;gastei 35 no almoço&rdquo; ou &ldquo;me lembre
                      da reunião às 16h&rdquo;
                    </p>
                  )}

                  {/* Gaveta de sugestões clicáveis (preenche o campo para edição) */}
                  <div className="now-suggestions-drawer">
                    <div className="now-suggestions-inner">
                      <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                        <div className="flex items-center justify-between pb-0.5 text-xs">
                          <span className="font-medium text-[var(--ink-muted)]">
                            Sugestões rápidas (clique para preencher e editar)
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setChatExpanded(false);
                              promptInputRef.current?.blur();
                            }}
                            className="text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:underline"
                          >
                            Recolher (Esc)
                          </button>
                        </div>
                        {quickSuggestions.map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              fillSuggestion(item.fill);
                            }}
                            className="now-suggest-item flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-surface-hover)]"
                          >
                            <span className="truncate">{item.label}</span>
                            <ArrowRight
                              aria-hidden={true}
                              className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </form>

            {/* Painel da Direita: Estação Rápida Multimodal (Opção B) */}
            <aside
              aria-label="Estação rápida do Ciro"
              aria-hidden={!chatExpanded}
              className="now-right-drawer"
            >
              <div className="now-right-card flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-elevated)]">
                <div className="space-y-2.5">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                    Estação rápida
                  </span>

                  <button
                    type="button"
                    tabIndex={chatExpanded ? 0 : -1}
                    onClick={() => {
                      setChatExpanded(false);
                      setVoiceOpen(true);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl bg-[var(--accent)] p-3 text-left text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)]"
                  >
                    <div>
                      <div className="text-xs font-bold">Conversar por Voz</div>
                      <div className="text-[11px] opacity-90">
                        Falar ao vivo com o Ciro
                      </div>
                    </div>
                    <AudioLines aria-hidden={true} className="h-5 w-5 shrink-0" />
                  </button>

                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => void handleQuickPhotoSelected(e)}
                    className="hidden"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      tabIndex={chatExpanded ? 0 : -1}
                      onClick={() => photoInputRef.current?.click()}
                      className="flex flex-col gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-left transition hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
                    >
                      <Camera
                        aria-hidden={true}
                        className="h-4 w-4 text-[var(--accent)]"
                      />
                      <span className="text-xs font-semibold text-[var(--ink-primary)]">
                        Foto de prato
                      </span>
                      <span className="text-[11px] text-[var(--ink-muted)]">
                        Estimar kcal
                      </span>
                    </button>

                    <button
                      type="button"
                      tabIndex={chatExpanded ? 0 : -1}
                      onClick={() => void handleToggleQuickAudio()}
                      className={`flex flex-col gap-1 rounded-xl border p-2.5 text-left transition ${
                        recordingAudio
                          ? "border-[var(--clay-border)] bg-[var(--clay-bg)] text-[var(--clay-ink)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
                      }`}
                    >
                      {recordingAudio ? (
                        <Square
                          aria-hidden={true}
                          className="h-4 w-4 text-[var(--clay-ink)]"
                        />
                      ) : (
                        <Mic
                          aria-hidden={true}
                          className="h-4 w-4 text-[var(--accent)]"
                        />
                      )}
                      <span
                        className={`text-xs font-semibold ${
                          recordingAudio
                            ? "text-[var(--clay-ink)]"
                            : "text-[var(--ink-primary)]"
                        }`}
                      >
                        {recordingAudio ? "Parar e enviar" : "Nota de áudio"}
                      </span>
                      <span
                        className={`text-[11px] ${
                          recordingAudio
                            ? "text-[var(--clay-ink)]"
                            : "text-[var(--ink-muted)]"
                        }`}
                      >
                        {recordingAudio ? "Gravando..." : "Mande um audio curto"}
                      </span>
                    </button>
                  </div>

                  {audioNotice && (
                    <p
                      role="status"
                      className="rounded-lg border border-[var(--honey-border)] bg-[var(--honey-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--honey-ink)]"
                    >
                      {audioNotice}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  tabIndex={chatExpanded ? 0 : -1}
                  onClick={() => {
                    setChatExpanded(false);
                    setActiveTab("chat");
                  }}
                  className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:text-[var(--accent)]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <MessageSquare aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>Histórico completo</span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent)]">
                    <span>Abrir Chat</span>
                    <ArrowRight aria-hidden={true} className="h-3.5 w-3.5" />
                  </span>
                </button>
              </div>
            </aside>
          </div>

          {/* Cartão curto de Primeiros Passos (some sozinho após concluir ou dispensar) */}
          {showFirstStepsCard && (
            <section
              aria-label="Primeiros passos no Ciro"
              className="ciro-reveal ciro-reveal-3 w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                    Primeiros passos ({completedFirstSteps}/{firstSteps.length})
                  </span>
                  <h2 className="mt-0.5 font-editorial text-lg font-medium text-[var(--ink-primary)]">
                    Comece aos poucos, no seu ritmo
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={dismissFirstSteps}
                  aria-label="Ocultar primeiros passos"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-muted)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                >
                  <X aria-hidden={true} className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {firstSteps.map((step) => (
                  <div
                    key={step.id}
                    className={`flex min-h-[46px] flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                      step.done
                        ? "border-[var(--sage-border)] bg-[var(--sage-bg)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          step.done
                            ? "border-[var(--sage-ink)] bg-[var(--sage-ink)] text-[var(--bg-surface)]"
                            : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent"
                        }`}
                      >
                        <Check aria-hidden={true} className="h-3 w-3" />
                      </span>
                      <span
                        className={`break-words ${
                          step.done
                            ? "text-[var(--sage-ink)] line-through"
                            : "font-medium text-[var(--ink-primary)]"
                        }`}
                      >
                        {step.label}
                      </span>
                    </span>
                    {!step.done && (
                      <button
                        type="button"
                        onClick={() => handleFirstStepClick(step.target)}
                        className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 text-[11px] font-semibold text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
                      >
                        <span>{step.cta}</span>
                        <ArrowRight aria-hidden={true} className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Briefing do Dia (exibido somente quando a conta já tem registros) */}
          {hasAnyUserData && (
            <div
              aria-label="Briefing do dia do Ciro"
              className="ciro-reveal ciro-reveal-3 flex flex-col gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Sparkles aria-hidden={true} className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                    Briefing do dia
                  </span>
                  {briefingLoading && !activeBriefing ? (
                    <p className="mt-0.5 text-[13px] text-[var(--ink-muted)]">
                      O Ciro está olhando sua agenda, contas e hábitos de hoje...
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--ink-primary)]">
                      {activeBriefing ??
                        "Clique em atualizar para o Ciro resumir o que merece sua atenção hoje."}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={briefingLoading}
                onClick={() => void fetchDailyBriefing(true)}
                aria-label="Atualizar briefing do dia"
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 self-end rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[11px] font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-55 sm:self-start"
              >
                <RefreshCw
                  aria-hidden={true}
                  className={`h-3.5 w-3.5 ${briefingLoading ? "animate-spin" : ""}`}
                />
                <span>{briefingLoading ? "Atualizando" : "Atualizar"}</span>
              </button>
            </div>
          )}
        </header>

        {/* Faixa unificada de pulso do dia (apenas indicadores dos focos ativos quando há registros) */}
        {hasAnyUserData && visibleKpis.length > 0 && (
          <section
            aria-label="Resumo rápido de hoje"
            className={`ciro-reveal ciro-reveal-4 grid gap-px overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--border-subtle)] ${
              visibleKpis.length === 1
                ? "grid-cols-1"
                : visibleKpis.length === 2
                  ? "grid-cols-2"
                  : visibleKpis.length === 3
                    ? "grid-cols-1 sm:grid-cols-3"
                    : "grid-cols-2 sm:grid-cols-4"
            }`}
          >
            {visibleKpis.includes("finances") && (
              <button
                type="button"
                onClick={() => setActiveTab("finances")}
                className="flex flex-col justify-between bg-[var(--bg-surface)] p-4 text-left transition hover:bg-[var(--bg-surface-hover)]"
              >
                <span className="text-[13px] font-medium text-[var(--ink-secondary)]">
                  Saldo disponível
                </span>
                <span
                  className={`mt-2 font-editorial text-2xl font-semibold tabular-nums ${
                    financeStats.monthBalance >= 0
                      ? "text-[var(--sage-ink)]"
                      : "text-[var(--clay-ink)]"
                  }`}
                >
                  {formatBRL(financeStats.monthBalance)}
                </span>
                <span className="mt-1 text-xs tabular-nums text-[var(--ink-secondary)]">
                  Hoje: {formatBRL(financeStats.todayExpense)}
                </span>
              </button>
            )}

            {visibleKpis.includes("habits") && (
              <button
                type="button"
                onClick={() => setActiveTab("habits")}
                className="flex flex-col justify-between bg-[var(--bg-surface)] p-4 text-left transition hover:bg-[var(--bg-surface-hover)]"
              >
                <span className="text-[13px] font-medium text-[var(--ink-secondary)]">
                  Hábitos hoje
                </span>
                <span className="mt-2 font-editorial text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
                  {habitStats.doneToday}
                  <span className="font-sans text-sm font-medium text-[var(--ink-secondary)]">
                    {" "}
                    / {habitStats.total}
                  </span>
                </span>
                <span className="mt-1 text-xs text-[var(--ink-secondary)]">
                  Sequência: {habitStats.bestStreak}{" "}
                  {habitStats.bestStreak === 1 ? "dia" : "dias"}
                </span>
              </button>
            )}

            {visibleKpis.includes("tasks") && (
              <button
                type="button"
                onClick={() => setActiveTab("tasks")}
                className="flex flex-col justify-between bg-[var(--bg-surface)] p-4 text-left transition hover:bg-[var(--bg-surface-hover)]"
              >
                <span className="text-[13px] font-medium text-[var(--ink-secondary)]">
                  Tarefas abertas
                </span>
                <span className="mt-2 font-editorial text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
                  {taskStats.pendingCount}
                </span>
                <span className="mt-1 text-xs text-[var(--ink-secondary)]">
                  {taskStats.highCount > 0
                    ? `${taskStats.highCount} prioridade alta`
                    : "Nenhuma urgente"}
                </span>
              </button>
            )}

            {visibleKpis.includes("diet") && (
              <button
                type="button"
                onClick={() => setActiveTab("diet")}
                className="flex flex-col justify-between bg-[var(--bg-surface)] p-4 text-left transition hover:bg-[var(--bg-surface-hover)]"
              >
                <span className="text-[13px] font-medium text-[var(--ink-secondary)]">
                  Alimentação hoje
                </span>
                <span className="mt-2 font-editorial text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
                  {dietStats.calories}
                  <span className="font-sans text-xs font-medium text-[var(--ink-secondary)]">
                    {" "}
                    / {dietStats.goal} kcal
                  </span>
                </span>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all"
                    style={{ width: `${dietStats.pct}%` }}
                  />
                </div>
              </button>
            )}
          </section>
        )}

        {/* Card dinâmico de Rotina em Andamento */}
        {hasAnyUserData && <NowRoutineCard />}

        {/* Card editorial Ritmo & Recompensas (contextual: só quando fixado ou nos focos) */}
        {showRewards && (
        <section
          aria-label="Ritmo e Recompensas"
          className="ciro-reveal ciro-reveal-4 w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                <Award aria-hidden={true} className="h-3.5 w-3.5" />
                <span>Ritmo &amp; Recompensas</span>
              </div>
              <h2 className="mt-0.5 font-editorial text-xl font-medium text-[var(--ink-primary)]">
                {rewardCardStats.pinned
                  ? rewardCardStats.pinned.title
                  : "Defina seu próximo prêmio"}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--honey-border)] bg-[var(--honey-bg)] px-3 py-1 text-xs font-bold tabular-nums text-[var(--honey-ink)]">
                <span>{rewardCardStats.available} pts</span>
                {rewardCardStats.appStreak > 0 && (
                  <span className="opacity-80">
                    · {rewardCardStats.appStreak}d ritmo
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => setActiveTab("rewards")}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <Gift aria-hidden={true} className="h-3.5 w-3.5" />
                <span>Abrir Recompensas</span>
              </button>
            </div>
          </div>

          {rewardCardStats.pinned ? (
            <div className="mt-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">
                  {rewardCardStats.pinnedReady
                    ? "Recompensa liberada! Pronta para resgate."
                    : rewardCardStats.pinned.costPoints > rewardCardStats.available
                      ? `Faltam ${rewardCardStats.pinned.costPoints - rewardCardStats.available} pts para liberar`
                      : "Conclua a resolução vinculada para liberar"}
                </span>
                <span className="font-bold tabular-nums text-[var(--ink-primary)]">
                  {rewardCardStats.pinned.costPoints > 0
                    ? `${rewardCardStats.available} / ${rewardCardStats.pinned.costPoints} pts`
                    : rewardCardStats.pinnedReady
                      ? "Liberada"
                      : "Por meta"}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    rewardCardStats.pinnedReady
                      ? "bg-[var(--sage-ink)]"
                      : "bg-[var(--accent)]"
                  }`}
                  style={{ width: `${rewardCardStats.pinnedPct}%` }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--ink-muted)]">
                  Presença hoje:{" "}
                  <strong className="text-[var(--ink-primary)]">
                    {rewardCardStats.activeModulesToday.length}{" "}
                    {rewardCardStats.activeModulesToday.length === 1
                      ? "módulo"
                      : "módulos"}
                  </strong>{" "}
                  · Itens do Ciro: {rewardCardStats.unlockedCosmeticsCount}/
                  {rewardCardStats.totalCosmeticsCount}
                </span>
                {rewardCardStats.pinnedReady && (
                  <button
                    type="button"
                    disabled={redeemingPinned}
                    onClick={async () => {
                      if (!rewardCardStats.pinned) return;
                      setRedeemingPinned(true);
                      try {
                        await redeemRewardOptimistic(rewardCardStats.pinned.id);
                      } finally {
                        setRedeemingPinned(false);
                      }
                    }}
                    className="min-h-[34px] rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    {redeemingPinned ? "Resgatando..." : "Resgatar agora"}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-3 text-xs text-[var(--ink-secondary)]">
              <span>
                Escolha uma recompensa pessoal para acompanhar a barra de progresso aqui.
              </span>
              <button
                type="button"
                onClick={() => setActiveTab("rewards")}
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                Escolher alvo
              </button>
            </div>
          )}
        </section>
        )}

        {/* Grade progressiva: mostra apenas módulos dos focos ativos ou que já têm dados */}
        {(hasLeftColumn || hasRightColumn) && (
        <div
          className={`ciro-reveal ciro-reveal-5 grid gap-6 ${
            hasLeftColumn && hasRightColumn
              ? "lg:grid-cols-[1.15fr_0.85fr]"
              : "grid-cols-1"
          }`}
        >
          {/* Coluna Esquerda: Ações imediatas de hoje */}
          {hasLeftColumn && (
          <div className="space-y-6">
            {/* Hábitos de Hoje */}
            {showHabits && (
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="mb-3.5 flex items-center justify-between gap-2">
                <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                  Hábitos de hoje
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("habits")}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Abrir calendário
                </button>
              </div>

              {habitStats.quickHabits.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--ink-secondary)]">
                  <p>
                    {habitStats.habits.length === 0
                      ? "Nenhum hábito cadastrado ainda."
                      : "Nenhum hábito marcado para aparecer no check-in rápido."}
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("habits")}
                    className="mt-2 font-semibold text-[var(--accent)] hover:underline"
                  >
                    {habitStats.habits.length === 0
                      ? "Criar primeiro hábito"
                      : "Gerenciar hábitos"}
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {habitStats.quickHabits.slice(0, 6).map((h) => {
                    const isExcused = h.todayStatus === "excused";
                    const isQuant = h.goalType === "quant";
                    const pct = isQuant
                      ? Math.min(
                          100,
                          Math.round(
                            (h.todayProgress / Math.max(0.01, h.targetValue)) *
                              100
                          )
                        )
                      : h.completedToday
                        ? 100
                        : 0;

                    if (isQuant) {
                      return (
                        <div
                          key={h.id}
                          className={`w-full min-w-0 overflow-hidden rounded-xl border px-3.5 py-2.5 transition ${
                            h.completedToday
                              ? "border-[var(--sage-border)] bg-[var(--sage-bg)]"
                              : isExcused
                                ? "border-[var(--mist-border)] bg-[var(--mist-bg)]/50"
                                : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: resolveHabitColorHex(h.color),
                                }}
                              />
                              <span
                                className={`truncate font-medium ${
                                  h.completedToday
                                    ? "text-[var(--sage-ink)]"
                                    : "text-[var(--ink-primary)]"
                                }`}
                              >
                                {h.name}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void updateHabitProgressOptimistic(h.id, {
                                    mode: "add",
                                    amount: h.stepValue,
                                    unit: h.unit,
                                  })
                                }
                                className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-semibold tabular-nums text-[var(--accent)] transition hover:brightness-105"
                              >
                                +{formatHabitNumber(h.stepValue)} {h.unit}
                              </button>
                              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--honey-bg)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--honey-ink)]">
                                <Flame aria-hidden={true} className="h-3 w-3" />
                                <span>{h.streak}d</span>
                              </span>
                            </div>
                          </div>
                          <div className="mt-2 flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-surface)]">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  h.completedToday
                                    ? "bg-[var(--sage-ink)]"
                                    : isExcused
                                      ? "bg-[#60A5FA]"
                                      : "bg-[var(--accent)]"
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="shrink-0 text-[11px] font-medium tabular-nums text-[var(--ink-secondary)]">
                              {formatHabitNumber(h.todayProgress)} /{" "}
                              {formatHabitNumber(h.targetValue)} {h.unit}
                            </span>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => void toggleHabitOptimistic(h.id)}
                        className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                          h.completedToday
                            ? "border-[var(--sage-border)] bg-[var(--sage-bg)]"
                            : isExcused
                              ? "border-[var(--mist-border)] bg-[var(--mist-bg)]/50"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-3 text-xs">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                              h.completedToday
                                ? "border-[var(--sage-ink)] bg-[var(--sage-ink)] text-[var(--bg-surface)]"
                                : isExcused
                                  ? "border-[var(--mist-border)] bg-[var(--mist-bg)] text-[var(--mist-ink)]"
                                  : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent"
                            }`}
                          >
                            {isExcused ? (
                              <Shield aria-hidden={true} className="h-3 w-3" />
                            ) : (
                              <Check aria-hidden={true} className="h-3.5 w-3.5" />
                            )}
                          </span>
                          <span
                            className={`truncate ${
                              h.completedToday
                                ? "text-[var(--sage-ink)] line-through"
                                : "font-medium text-[var(--ink-primary)]"
                            }`}
                          >
                            {h.name}
                          </span>
                          {isExcused && (
                            <span className="shrink-0 rounded bg-[var(--mist-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--mist-ink)]">
                              Folga
                            </span>
                          )}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--honey-bg)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--honey-ink)]">
                          <Flame aria-hidden={true} className="h-3 w-3" />
                          <span>{h.streak}d</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
            )}

            {/* Tarefas em Foco */}
            {showTasks && (
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="mb-3.5 flex items-center justify-between gap-2">
                <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                  Tarefas em foco
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("tasks")}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Abrir Agenda
                </button>
              </div>

              {taskStats.topTasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--ink-secondary)]">
                  <p>Nenhuma tarefa pendente no momento.</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("tasks")}
                    className="mt-2 font-semibold text-[var(--accent)] hover:underline"
                  >
                    Adicionar nova tarefa
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {taskStats.topTasks.map((t) => (
                    <div
                      key={t.id}
                      className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => void setTaskStatusOptimistic(t.id, "done")}
                        className="flex min-h-[36px] min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <Circle
                          aria-hidden={true}
                          className="h-4 w-4 shrink-0 text-[var(--ink-muted)] transition hover:text-[var(--sage-ink)]"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[var(--ink-primary)]">
                            {t.title}
                          </div>
                          {t.dueDate && (
                            <div className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                              Prazo: {formatDate(t.dueDate)}
                            </div>
                          )}
                        </div>
                      </button>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                          t.priority === "high"
                            ? "bg-[var(--clay-bg)] text-[var(--clay-ink)]"
                            : t.priority === "medium"
                              ? "bg-[var(--honey-bg)] text-[var(--honey-ink)]"
                              : "bg-[var(--mist-bg)] text-[var(--mist-ink)]"
                        }`}
                      >
                        {t.priority === "high"
                          ? "Alta"
                          : t.priority === "medium"
                            ? "Média"
                            : "Baixa"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
            )}

            {/* Próximos Lembretes */}
            {showReminders && (
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="mb-3.5 flex items-center justify-between gap-2">
                <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                  Próximos lembretes
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("reminders")}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Gerenciar
                </button>
              </div>

              {upcomingReminders.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--ink-secondary)]">
                  <p>Nenhum lembrete pendente. Você está em dia.</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("reminders")}
                    className="mt-2 font-semibold text-[var(--accent)] hover:underline"
                  >
                    Agendar lembrete
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {upcomingReminders.map((r) => {
                    const isLate = new Date(r.remindAt).getTime() < nowMs;
                    return (
                      <div
                        key={r.id}
                        className={`flex min-h-[44px] items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                          isLate
                            ? "border-[var(--clay-border)] bg-[var(--clay-bg)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Bell
                            aria-hidden={true}
                            className={`h-4 w-4 shrink-0 ${
                              isLate
                                ? "text-[var(--clay-ink)]"
                                : "text-[var(--accent)]"
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-[var(--ink-primary)]">
                              {r.title}
                            </div>
                            <div
                              className={`text-[11px] tabular-nums ${
                                isLate
                                  ? "font-medium text-[var(--clay-ink)]"
                                  : "text-[var(--ink-secondary)]"
                              }`}
                            >
                              {new Date(r.remindAt).toLocaleString("pt-BR", {
                                day: "2-digit",
                                month: "2-digit",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                              {isLate ? " · Atrasado" : ""}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void toggleReminderOptimistic(r.id, true)
                          }
                          aria-label={`Concluir lembrete ${r.title}`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition hover:border-[var(--sage-ink)] hover:text-[var(--sage-ink)]"
                        >
                          <Check aria-hidden={true} className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
            )}
          </div>
          )}

          {/* Coluna Direita: Finanças, Resoluções e Notas */}
          {hasRightColumn && (
          <div className="space-y-6">
            {/* Financeiro do mês com pré-visualização por subcategoria */}
            {showFinances && (
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                  Financeiro neste mês
                </h2>
                <button
                  type="button"
                  onClick={() => openFinancesTab(financePreviewTab)}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Ver detalhes
                </button>
              </div>

              <div className="mb-4 grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl border border-[var(--sage-border)] bg-[var(--sage-bg)] p-3">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--sage-ink)]">
                    <ArrowUpRight aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>Entradas</span>
                  </div>
                  <div className="mt-1 font-semibold tabular-nums text-[var(--sage-ink)]">
                    {formatBRL(financeStats.monthIncome)}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] p-3">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--clay-ink)]">
                    <ArrowDownRight aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>Gastos</span>
                  </div>
                  <div className="mt-1 font-semibold tabular-nums text-[var(--clay-ink)]">
                    {formatBRL(financeStats.monthExpenseCommon)}
                  </div>
                  {financeStats.monthGoalDeposit > 0 && (
                    <div className="mt-0.5 text-[10px] font-medium tabular-nums text-[var(--ink-secondary)]">
                      + {formatBRL(financeStats.monthGoalDeposit)} em metas
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <div className="text-[11px] font-medium text-[var(--ink-secondary)]">
                    Fixas / mês
                  </div>
                  <div className="mt-1 font-semibold tabular-nums text-[var(--ink-primary)]">
                    {formatBRL(financeStats.subsMonthly)}
                  </div>
                </div>
              </div>

              {/* Seletor das subcategorias do Financeiro */}
              <div
                role="tablist"
                aria-label="Pré-visualização do financeiro"
                className="mb-3 grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1 text-[11px]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={financePreviewTab === "tx"}
                  onClick={() => setFinancePreviewTab("tx")}
                  className={`flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 py-1 font-semibold transition ${
                    financePreviewTab === "tx"
                      ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <span className="truncate">Lançamentos</span>
                  <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] tabular-nums text-[var(--ink-muted)]">
                    {financeStats.monthTxCount}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={financePreviewTab === "bills"}
                  onClick={() => setFinancePreviewTab("bills")}
                  className={`flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 py-1 font-semibold transition ${
                    financePreviewTab === "bills"
                      ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <span className="truncate">Contas</span>
                  <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] tabular-nums text-[var(--ink-muted)]">
                    {financeStats.paidBillsCount}/{financeStats.activeBills.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={financePreviewTab === "goals"}
                  onClick={() => setFinancePreviewTab("goals")}
                  className={`flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 py-1 font-semibold transition ${
                    financePreviewTab === "goals"
                      ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <span className="truncate">Metas</span>
                  <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] tabular-nums text-[var(--ink-muted)]">
                    {financeStats.goals.length}
                  </span>
                </button>
              </div>

              {/* Pré-visualização: Lançamentos */}
              {financePreviewTab === "tx" && (
                <div className="space-y-2">
                  {financeStats.recent.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--ink-secondary)]">
                      <p>Nenhum lançamento registrado ainda.</p>
                      <button
                        type="button"
                        onClick={() => openFinancesTab("tx")}
                        className="mt-2 font-semibold text-[var(--accent)] hover:underline"
                      >
                        Adicionar lançamento
                      </button>
                    </div>
                  ) : (
                    <>
                      {financeStats.recent.map((t) => {
                        const linkedGoal = t.savingsGoalId
                          ? financeStats.goals.find((g) => g.id === t.savingsGoalId)
                          : undefined;
                        return (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate font-medium text-[var(--ink-primary)]">
                                  {t.description}
                                </span>
                                {t.savingsGoalId && (
                                  <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                                    {t.type === "expense"
                                      ? "Depósito em meta"
                                      : "Resgate de meta"}
                                    {linkedGoal ? `: ${linkedGoal.name}` : ""}
                                  </span>
                                )}
                                {t.cardInvoiceId && (
                                  <span className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                                    Fatura
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[var(--ink-muted)]">
                                {t.category} ·{" "}
                                {new Date(t.occurredAt).toLocaleDateString("pt-BR")}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 font-semibold tabular-nums ${
                                t.type === "income"
                                  ? "text-[var(--sage-ink)]"
                                  : "text-[var(--clay-ink)]"
                              }`}
                            >
                              {t.type === "income" ? "+" : "-"}{" "}
                              {formatBRL(t.amount)}
                            </span>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => openFinancesTab("tx")}
                        className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                      >
                        <span>Abrir todos os lançamentos</span>
                        <ArrowRight aria-hidden={true} className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Pré-visualização: Contas Mensais */}
              {financePreviewTab === "bills" && (
                <div className="space-y-2">
                  {financeStats.activeBills.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--ink-secondary)]">
                      <p>Nenhuma conta mensal cadastrada ainda.</p>
                      <button
                        type="button"
                        onClick={() => openFinancesTab("bills")}
                        className="mt-2 font-semibold text-[var(--accent)] hover:underline"
                      >
                        Cadastrar conta mensal
                      </button>
                    </div>
                  ) : (
                    <>
                      {financeStats.activeBills.slice(0, 4).map((bill) => {
                        const isBudget = bill.kind === "budget";
                        const spent =
                          financeStats.linkedSpentByBillId.get(bill.id) ?? 0;
                        const pct = Math.min(
                          100,
                          Math.round((spent / Math.max(1, bill.amount)) * 100)
                        );
                        const overBudget = isBudget && spent > bill.amount;
                        const isPaid = isBudget
                          ? spent >= bill.amount
                          : financeStats.paidBillIds.has(bill.id);
                        const isOverdue =
                          !isBudget &&
                          !isPaid &&
                          bill.billingDay < financeStats.todayDayNum;

                        if (isBudget) {
                          return (
                            <button
                              key={bill.id}
                              type="button"
                              onClick={() => openFinancesTab("bills")}
                              className={`w-full rounded-xl border px-3 py-2.5 text-left text-xs transition hover:border-[var(--border-strong)] ${
                                overBudget
                                  ? "border-[var(--clay-border)] bg-[var(--clay-bg)]"
                                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex min-w-0 items-center gap-1.5 font-medium text-[var(--ink-primary)]">
                                  <span className="truncate">{bill.name}</span>
                                  <span className="shrink-0 rounded bg-[var(--honey-bg)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--honey-ink)]">
                                    Estimativa
                                  </span>
                                </span>
                                <span className="shrink-0 font-semibold tabular-nums text-[var(--ink-primary)]">
                                  {formatBRL(spent)} / {formatBRL(bill.amount)}
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                                <div
                                  className={`h-full rounded-full ${
                                    overBudget
                                      ? "bg-[var(--clay-ink)]"
                                      : "bg-[var(--accent)]"
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </button>
                          );
                        }

                        return (
                          <div
                            key={bill.id}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                              isPaid
                                ? "border-[var(--sage-border)] bg-[var(--sage-bg)]"
                                : isOverdue
                                  ? "border-[var(--clay-border)] bg-[var(--clay-bg)]"
                                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="flex h-8 w-8 shrink-0 flex-col items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[9px] leading-tight">
                                <span className="text-[var(--ink-muted)]">Dia</span>
                                <span className="font-bold tabular-nums text-[var(--ink-primary)]">
                                  {String(bill.billingDay).padStart(2, "0")}
                                </span>
                              </span>
                              <div className="min-w-0">
                                <div className="truncate font-medium text-[var(--ink-primary)]">
                                  {bill.name}
                                </div>
                                <div className="text-[11px] tabular-nums text-[var(--ink-secondary)]">
                                  {formatBRL(bill.amount)}
                                  {isOverdue ? " · Venceu" : ""}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void toggleBillPaymentOptimistic(
                                  bill.id,
                                  currentMonthKey,
                                  !isPaid
                                )
                              }
                              className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                isPaid
                                  ? "bg-[var(--sage-ink)] text-[var(--bg-surface)]"
                                  : "border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--sage-ink)] hover:text-[var(--sage-ink)]"
                              }`}
                            >
                              {isPaid ? "Pago" : "Pagar"}
                            </button>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => openFinancesTab("bills")}
                        className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                      >
                        <Repeat aria-hidden={true} className="h-3.5 w-3.5" />
                        <span>Gerenciar contas mensais</span>
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Pré-visualização: Metas e Reserva */}
              {financePreviewTab === "goals" && (
                <div className="space-y-2">
                  {financeStats.goals.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--ink-secondary)]">
                      <p>Nenhuma meta ou reserva criada ainda.</p>
                      <button
                        type="button"
                        onClick={() => openFinancesTab("goals")}
                        className="mt-2 font-semibold text-[var(--accent)] hover:underline"
                      >
                        Criar primeira meta
                      </button>
                    </div>
                  ) : (
                    <>
                      {financeStats.goals.slice(0, 3).map((g) => {
                        const pace = computeGoalPace(
                          g.currentAmount,
                          g.targetAmount,
                          g.deadline,
                          todayKey
                        );
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => openFinancesTab("goals")}
                            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left text-xs transition hover:border-[var(--border-strong)]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                                <Target
                                  aria-hidden={true}
                                  className="h-3.5 w-3.5 shrink-0 text-[var(--sage-ink)]"
                                />
                                <span className="truncate">{g.name}</span>
                              </span>
                              <span className="shrink-0 font-semibold tabular-nums text-[var(--sage-ink)]">
                                {pace.pct}%
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-[var(--ink-secondary)]">
                              <span>{formatBRL(g.currentAmount)}</span>
                              <span>Meta: {formatBRL(g.targetAmount)}</span>
                            </div>
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                              <div
                                className="h-full rounded-full bg-[var(--sage-ink)]"
                                style={{ width: `${pace.pct}%` }}
                              />
                            </div>
                            {pace.status === "active" && (
                              <div className="mt-1.5 text-[11px] tabular-nums text-[var(--ink-muted)]">
                                Guardar {formatBRL(pace.perDay)}/dia ·{" "}
                                {formatBRL(pace.perMonth)}/mês até{" "}
                                {formatDeadlineBR(g.deadline)}
                              </div>
                            )}
                            {pace.status === "completed" && (
                              <div className="mt-1.5 text-[11px] font-semibold text-[var(--sage-ink)]">
                                Meta atingida!
                              </div>
                            )}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => openFinancesTab("goals")}
                        className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                      >
                        <span>Abrir metas e reserva</span>
                        <ArrowRight aria-hidden={true} className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </section>
            )}

            {/* Mapa de Resoluções */}
            {showResolutions && (
            <section className="rounded-2xl border border-[var(--mist-border)] bg-[var(--mist-bg)] p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--mist-ink)]">
                    <GitBranch aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>Mapa de Resoluções</span>
                  </div>
                  <h2 className="mt-1 font-editorial text-lg font-medium text-[var(--ink-primary)]">
                    {resolutionStats.activeBoard
                      ? resolutionStats.activeBoard.title
                      : "Trace sua primeira rota"}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("resolutions")}
                  className="min-h-[36px] rounded-xl bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--mist-ink)] transition hover:opacity-90"
                >
                  Abrir mapa
                </button>
              </div>

              {resolutionStats.total > 0 ? (
                <div className="mt-3.5">
                  <div className="mb-1.5 flex justify-between text-xs text-[var(--mist-ink)]">
                    <span>
                      {resolutionStats.done} de {resolutionStats.total} passos
                      concluídos
                    </span>
                    <span className="font-semibold tabular-nums">
                      {resolutionStats.pct}%
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div
                      className="h-full rounded-full bg-[var(--mist-ink)] transition-all"
                      style={{ width: `${resolutionStats.pct}%` }}
                    />
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--mist-ink)]">
                  Organize metas grandes em passos pequenos conectados no quadro
                  livre.
                </p>
              )}
            </section>
            )}

            {/* Macros e Diário */}
            {(showDiet || showJournal) && (
            <div
              className={`grid gap-3 ${
                showDiet && showJournal ? "sm:grid-cols-2" : "grid-cols-1"
              }`}
            >
              {showDiet && (
              <button
                type="button"
                onClick={() => setActiveTab("diet")}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left transition hover:border-[var(--border-strong)]"
              >
                <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Macros hoje</span>
                  <Utensils
                    aria-hidden={true}
                    className="h-3.5 w-3.5 text-[var(--accent)]"
                  />
                </div>
                <div className="mt-2 text-xs tabular-nums text-[var(--ink-primary)]">
                  P: <strong>{dietStats.protein}g</strong> · C:{" "}
                  <strong>{dietStats.carbs}g</strong> · G:{" "}
                  <strong>{dietStats.fat}g</strong>
                </div>
                <div className="mt-1 text-[11px] text-[var(--ink-muted)]">
                  {dietStats.mealsCount}{" "}
                  {dietStats.mealsCount === 1
                    ? "refeição registrada"
                    : "refeições registradas"}
                </div>
              </button>
              )}

              {showJournal && (
              <button
                type="button"
                onClick={() => setActiveTab("journal")}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left transition hover:border-[var(--border-strong)]"
              >
                <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Diário</span>
                  <BookOpen
                    aria-hidden={true}
                    className="h-3.5 w-3.5 text-[var(--sage-ink)]"
                  />
                </div>
                {latestJournal ? (
                  <>
                    <div className="mt-2 truncate text-xs font-semibold text-[var(--ink-primary)]">
                      {latestJournal.title || latestJournal.content}
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--ink-muted)]">
                      Humor: {latestJournal.mood}
                    </div>
                  </>
                ) : (
                  <div className="mt-2 text-xs text-[var(--ink-muted)]">
                    Escrever primeira anotação
                  </div>
                )}
              </button>
              )}
            </div>
            )}
          </div>
          )}
        </div>
        )}
      </div>

      {/* Modal para personalizar os focos exibidos na aba Agora e na navegação */}
      <EditorModal
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        onSubmit={handleSaveCustomize}
        submitLabel="Salvar focos"
        saving={savingFocus}
        title="Personalizar aba Agora"
        subtitle="Escolha quais áreas aparecem em destaque na sua aba Agora e na barra superior."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {FOCUS_MODULES_META.map((item) => {
              const checked = draftFocusModules.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleDraftFocus(item.id)}
                  aria-pressed={checked}
                  className={`flex min-h-[54px] w-full min-w-0 items-start justify-between gap-2.5 rounded-xl border p-3 text-left transition ${
                    checked
                      ? "border-[var(--accent)] bg-[var(--accent-soft)]/70"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-[var(--ink-primary)]">
                      {item.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-[var(--ink-secondary)]">
                      {item.shortDesc}
                    </span>
                  </span>
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      checked
                        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                        : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent"
                    }`}
                  >
                    <Check aria-hidden={true} className="h-2.5 w-2.5" />
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[var(--ink-muted)]">
            Módulos que já têm registros continuam acessíveis normalmente, e você
            pode abrir qualquer aba pelo menu &ldquo;Mais&rdquo; ou pela busca
            rápida.
          </p>
        </div>
      </EditorModal>
    </div>
  );
}
