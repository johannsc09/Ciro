"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard as CardIcon,
  Minus,
  Pencil,
  PiggyBank,
  Plus,
  Repeat,
  Search,
  Target,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import {
  computeGoalPace,
  formatDeadlineBR,
  parseMoneyInput,
} from "@/lib/finances/goal-pace";
import type {
  FinanceScope,
  SavingsGoal,
  Subscription,
  SubscriptionKind,
  Transaction,
  TransactionType,
} from "@/types/domain";
import {
  CategoryDonutChart,
  IncomeExpenseBarChart,
  type CategorySlice,
  type ChartSeriesPoint,
} from "@/components/finances/FinanceCharts";
import { CreditCardsPanel } from "@/components/finances/CreditCardsPanel";
import {
  addMonthsToKey,
  calculateInstallmentPlan,
  formatMonthKeyShort,
  resolveInvoiceMonthKey,
  type InstallmentInterestMode,
} from "@/lib/finances/card-math";
import { EditorModal } from "@/components/ui/EditorModal";
import { CollapsibleCreatePanel } from "@/components/ui/CollapsibleCreatePanel";

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const MONTH_SHORT = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

function formatBRL(v: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(v);
}

function toDateKeyBR(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

type PeriodMode = "daily" | "monthly" | "yearly";

export function FinancesView() {
  const {
    data,
    refresh,
    patchData,
    updateProfileOptimistic,
    financeSubTab: subTab,
    setFinanceSubTab: setSubTab,
    toggleBillPaymentOptimistic,
    deleteWithUndo,
  } = useTony();

  const [scopeFilter, setScopeFilter] = useState<"all" | FinanceScope>("all");
  const [periodMode, setPeriodMode] = useState<PeriodMode>("monthly");

  const [todayDateKey] = useState(() =>
    new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })
  );
  const [selectedDay, setSelectedDay] = useState(todayDateKey); // YYYY-MM-DD
  const [selectedYear, setSelectedYear] = useState(() =>
    Number(todayDateKey.slice(0, 4))
  );
  const [selectedMonth, setSelectedMonth] = useState(() =>
    Number(todayDateKey.slice(5, 7)) - 1
  );

  const selectedMonthKey = `${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}`;

  // Renda fixa mensal editável (modal separado)
  const [editingIncome, setEditingIncome] = useState(false);
  const [incomePersonalDraft, setIncomePersonalDraft] = useState("");
  const [incomeBusinessDraft, setIncomeBusinessDraft] = useState("");
  const [incomeError, setIncomeError] = useState<string | null>(null);
  const [savingIncome, setSavingIncome] = useState(false);

  // Lançamentos: criar (expansível) e editar (modal isolado)
  type TxFormKind = "expense" | "income" | "goal_deposit" | "goal_withdraw";
  type CreateTxFormKind = TxFormKind | "card_purchase";
  const [createTxOpen, setCreateTxOpen] = useState(false);
  const [txKind, setTxKind] = useState<CreateTxFormKind>("expense");
  const [txScope, setTxScope] = useState<FinanceScope>("personal");
  const [txAmount, setTxAmount] = useState("");
  const [txCategory, setTxCategory] = useState("Alimentação");
  const [txDesc, setTxDesc] = useState("");
  const [txSubscriptionId, setTxSubscriptionId] = useState("");
  const [txSavingsGoalId, setTxSavingsGoalId] = useState("");
  const [txCardId, setTxCardId] = useState("");
  const [txCardMonthKey, setTxCardMonthKey] = useState(todayDateKey.slice(0, 7));
  const [txCardInstallments, setTxCardInstallments] = useState("1");
  const [txCardInterestRate, setTxCardInterestRate] = useState("0");
  const [txCardInterestMode, setTxCardInterestMode] =
    useState<InstallmentInterestMode>("monthly");
  const [txDate, setTxDate] = useState(todayDateKey);
  const [txSearch, setTxSearch] = useState("");
  const [txTypeFilter, setTxTypeFilter] = useState<"all" | TransactionType | "goals">("all");

  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editTxKind, setEditTxKind] = useState<TxFormKind>("expense");
  const [editTxScope, setEditTxScope] = useState<FinanceScope>("personal");
  const [editTxAmount, setEditTxAmount] = useState("");
  const [editTxCategory, setEditTxCategory] = useState("Alimentação");
  const [editTxDesc, setEditTxDesc] = useState("");
  const [editTxSubscriptionId, setEditTxSubscriptionId] = useState("");
  const [editTxSavingsGoalId, setEditTxSavingsGoalId] = useState("");
  const [editTxDate, setEditTxDate] = useState(todayDateKey);
  const [savingEditTx, setSavingEditTx] = useState(false);

  // Contas Fixas / Estimativas Mensais: criar (expansível) e editar (modal isolado)
  const [createBillOpen, setCreateBillOpen] = useState(false);
  const [billKind, setBillKind] = useState<SubscriptionKind>("fixed");
  const [billName, setBillName] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [billDay, setBillDay] = useState("10");
  const [billCategory, setBillCategory] = useState("Moradia");
  const [billCycle, setBillCycle] = useState<"monthly" | "yearly">("monthly");
  const [billScope, setBillScope] = useState<FinanceScope>("personal");

  const [editingBill, setEditingBill] = useState<Subscription | null>(null);
  const [editBillKind, setEditBillKind] = useState<SubscriptionKind>("fixed");
  const [editBillName, setEditBillName] = useState("");
  const [editBillAmount, setEditBillAmount] = useState("");
  const [editBillDay, setEditBillDay] = useState("10");
  const [editBillCategory, setEditBillCategory] = useState("Moradia");
  const [editBillCycle, setEditBillCycle] = useState<"monthly" | "yearly">("monthly");
  const [editBillScope, setEditBillScope] = useState<FinanceScope>("personal");
  const [savingEditBill, setSavingEditBill] = useState(false);

  // Metas: criar (expansível) e editar (modal isolado)
  const [createGoalOpen, setCreateGoalOpen] = useState(false);
  const [goalName, setGoalName] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalCurrent, setGoalCurrent] = useState("");
  const [goalDeadline, setGoalDeadline] = useState("");
  const [goalScope, setGoalScope] = useState<FinanceScope>("personal");
  const [goalBalanceDrafts, setGoalBalanceDrafts] = useState<Record<string, string>>({});
  const [goalSavingId, setGoalSavingId] = useState<string | null>(null);
  const [goalActionNote, setGoalActionNote] = useState<Record<string, string>>({});

  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [editGoalName, setEditGoalName] = useState("");
  const [editGoalTarget, setEditGoalTarget] = useState("");
  const [editGoalCurrent, setEditGoalCurrent] = useState("");
  const [editGoalDeadline, setEditGoalDeadline] = useState("");
  const [editGoalScope, setEditGoalScope] = useState<FinanceScope>("personal");
  const [savingEditGoal, setSavingEditGoal] = useState(false);
  const [goalRecordTx, setGoalRecordTx] = useState<Record<string, boolean>>({});

  const handleGoalBalanceAction = async (
    goal: SavingsGoal,
    mode: "add" | "subtract" | "set"
  ) => {
    const raw = goalBalanceDrafts[goal.id] ?? "";
    const parsed = parseMoneyInput(raw);
    if (parsed === null || (mode !== "set" && parsed <= 0)) {
      setGoalActionNote((prev) => ({
        ...prev,
        [goal.id]:
          mode === "set"
            ? "Digite o novo saldo (pode ser 0 ou qualquer valor)."
            : "Digite um valor maior que zero.",
      }));
      return;
    }

    setGoalSavingId(goal.id);
    setGoalActionNote((prev) => {
      const next = { ...prev };
      delete next[goal.id];
      return next;
    });

    try {
      const shouldRecordTx = goalRecordTx[goal.id] ?? true;
      const nextOptimisticAmount =
        mode === "set"
          ? Math.max(0, parsed)
          : Math.max(
              0,
              goal.currentAmount + (mode === "add" ? parsed : -parsed)
            );
      patchData((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) =>
          g.id === goal.id ? { ...g, currentAmount: nextOptimisticAmount } : g
        ),
      }));
      setGoalBalanceDrafts((prev) => ({ ...prev, [goal.id]: "" }));

      const payload =
        mode === "set"
          ? { currentAmount: parsed }
          : {
              addAmount: mode === "add" ? parsed : -parsed,
              recordTransaction: shouldRecordTx,
            };
      const res = await fetch(`/api/goals/${goal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error("Erro ao atualizar saldo");
      }
      const updatedGoal = (await res.json().catch(() => null)) as SavingsGoal | null;
      if (updatedGoal?.id) {
        patchData((prev) => ({
          ...prev,
          savingsGoals: prev.savingsGoals.map((g) =>
            g.id === goal.id ? updatedGoal : g
          ),
        }));
      }
      if (mode !== "set" && shouldRecordTx) {
        // Sincroniza em segundo plano o lançamento automático criado no servidor
        void refresh().catch(() => {});
      }
    } catch {
      patchData((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) =>
          g.id === goal.id ? goal : g
        ),
      }));
      setGoalActionNote((prev) => ({
        ...prev,
        [goal.id]: "Não foi possível atualizar o saldo agora.",
      }));
    } finally {
      setGoalSavingId(null);
    }
  };

  const scopedTransactions = useMemo(() => {
    const all = data?.transactions ?? [];
    return scopeFilter === "all"
      ? all
      : all.filter((t) => t.scope === scopeFilter);
  }, [data?.transactions, scopeFilter]);

  const scopedBills = useMemo(() => {
    const all = data?.subscriptions ?? [];
    const list =
      scopeFilter === "all"
        ? all
        : all.filter((s) => s.scope === scopeFilter);
    return [...list].sort((a, b) => a.billingDay - b.billingDay);
  }, [data?.subscriptions, scopeFilter]);

  const scopedGoals = useMemo(() => {
    const all = data?.savingsGoals ?? [];
    return scopeFilter === "all"
      ? all
      : all.filter((g) => g.scope === scopeFilter);
  }, [data?.savingsGoals, scopeFilter]);

  const scopedCards = useMemo(() => {
    const all = data?.creditCards ?? [];
    return scopeFilter === "all"
      ? all
      : all.filter((c) => c.scope === scopeFilter);
  }, [data?.creditCards, scopeFilter]);

  const billPayments = useMemo(
    () => data?.billPayments ?? [],
    [data?.billPayments]
  );
  const cardInvoices = useMemo(
    () => data?.cardInvoices ?? [],
    [data?.cardInvoices]
  );

  // Transações filtradas pelo período selecionado (Diário / Mensal / Anual)
  const periodTransactions = useMemo(() => {
    return scopedTransactions.filter((t) => {
      const dk = toDateKeyBR(t.occurredAt);
      if (periodMode === "daily") return dk === selectedDay;
      if (periodMode === "monthly") return dk.startsWith(selectedMonthKey);
      return dk.startsWith(String(selectedYear));
    });
  }, [scopedTransactions, periodMode, selectedDay, selectedMonthKey, selectedYear]);

  // Renda fixa mensal no escopo
  const fixedMonthlyIncome = useMemo(() => {
    const p = data?.profile;
    if (!p) return 0;
    if (scopeFilter === "personal") return p.monthlyIncomePersonal;
    if (scopeFilter === "business") return p.monthlyIncomeBusiness;
    return p.monthlyIncomePersonal + p.monthlyIncomeBusiness;
  }, [data?.profile, scopeFilter]);

  // Totais do período + projeção mensal (sem somar em dobro gastos vinculados a contas/estimativas)
  const stats = useMemo(() => {
    const txIncome = periodTransactions
      .filter((t) => t.type === "income")
      .reduce((s, t) => s + t.amount, 0);
    const txExpense = periodTransactions
      .filter((t) => t.type === "expense")
      .reduce((s, t) => s + t.amount, 0);

    const activeBills = scopedBills.filter((b) => b.active);
    const activeBillIdSet = new Set(activeBills.map((b) => b.id));
    const billsById = new Map<string, Subscription>(
      (data?.subscriptions ?? []).map((b) => [b.id, b])
    );

    // Soma de lançamentos vinculados a cada conta/estimativa no mês selecionado
    const linkedSpentByBillId = new Map<string, number>();
    const linkedCountByBillId = new Map<string, number>();
    for (const t of scopedTransactions) {
      if (t.type !== "expense" || !t.subscriptionId) continue;
      if (!toDateKeyBR(t.occurredAt).startsWith(selectedMonthKey)) continue;
      linkedSpentByBillId.set(
        t.subscriptionId,
        (linkedSpentByBillId.get(t.subscriptionId) ?? 0) + t.amount
      );
      linkedCountByBillId.set(
        t.subscriptionId,
        (linkedCountByBillId.get(t.subscriptionId) ?? 0) + 1
      );
    }

    const billsMonthlyTotal = activeBills.reduce(
      (sum, b) => sum + (b.billingCycle === "yearly" ? b.amount / 12 : b.amount),
      0
    );

    // Custo efetivo mensal das contas/estimativas: reserva o planejado e só aumenta se os lançamentos ultrapassarem
    const billsMonthlyEffective = activeBills.reduce((sum, b) => {
      const planned = b.billingCycle === "yearly" ? b.amount / 12 : b.amount;
      const spent = linkedSpentByBillId.get(b.id) ?? 0;
      return sum + Math.max(planned, spent);
    }, 0);

    const paidBillIds = new Set(
      billPayments
        .filter((bp) => bp.monthKey === selectedMonthKey && bp.paid)
        .map((bp) => bp.subscriptionId)
    );

    const billsPaidCount = activeBills.filter((b) => {
      if (b.kind === "budget") {
        const spent = linkedSpentByBillId.get(b.id) ?? 0;
        return spent >= b.amount || paidBillIds.has(b.id);
      }
      return paidBillIds.has(b.id);
    }).length;

    const billsPendingAmount = activeBills.reduce((sum, b) => {
      const spent = linkedSpentByBillId.get(b.id) ?? 0;
      if (b.kind === "budget") {
        return sum + Math.max(0, b.amount - spent);
      }
      if (paidBillIds.has(b.id)) return sum;
      return sum + Math.max(0, b.amount - spent);
    }, 0);

    const scopedCardIds = new Set(scopedCards.map((c) => c.id));
    const cardsById = new Map((data?.creditCards ?? []).map((c) => [c.id, c]));
    const invoicesById = new Map(cardInvoices.map((inv) => [inv.id, inv]));
    const scopedMonthInvoices = cardInvoices.filter(
      (inv) =>
        inv.monthKey === selectedMonthKey && scopedCardIds.has(inv.cardId)
    );
    const scopedMonthInvoiceIdSet = new Set(
      scopedMonthInvoices.map((inv) => inv.id)
    );
    const linkedPaidByInvoiceId = new Map<string, number>();
    for (const t of periodTransactions) {
      if (t.type !== "expense" || !t.cardInvoiceId) continue;
      if (!scopedMonthInvoiceIdSet.has(t.cardInvoiceId)) continue;
      linkedPaidByInvoiceId.set(
        t.cardInvoiceId,
        (linkedPaidByInvoiceId.get(t.cardInvoiceId) ?? 0) + t.amount
      );
    }

    const cardsMonthTotal = scopedMonthInvoices.reduce(
      (sum, inv) => sum + inv.amount,
      0
    );
    // Custo efetivo dos cartões no mês: evita contar em dobro quando o pagamento da fatura é lançado no extrato
    const cardsMonthEffective = scopedMonthInvoices.reduce((sum, inv) => {
      const paidTx = linkedPaidByInvoiceId.get(inv.id) ?? 0;
      return sum + Math.max(inv.amount, paidTx);
    }, 0);

    const unlinkedPeriodExpense = periodTransactions
      .filter(
        (t) =>
          t.type === "expense" &&
          (!t.subscriptionId || !activeBillIdSet.has(t.subscriptionId)) &&
          !(
            periodMode === "monthly" &&
            t.cardInvoiceId &&
            scopedMonthInvoiceIdSet.has(t.cardInvoiceId)
          )
      )
      .reduce((s, t) => s + t.amount, 0);

    const periodFixedIncome =
      periodMode === "yearly"
        ? fixedMonthlyIncome * 12
        : periodMode === "monthly"
          ? fixedMonthlyIncome
          : 0;
    const periodCards = periodMode === "monthly" ? cardsMonthEffective : 0;

    const goalsById = new Map((data?.savingsGoals ?? []).map((g) => [g.id, g]));
    const txGoalDeposit = periodTransactions
      .filter((t) => t.type === "expense" && Boolean(t.savingsGoalId))
      .reduce((s, t) => s + t.amount, 0);
    const txGoalWithdraw = periodTransactions
      .filter((t) => t.type === "income" && Boolean(t.savingsGoalId))
      .reduce((s, t) => s + t.amount, 0);
    const txExpenseCommon = Math.max(0, txExpense - txGoalDeposit);

    const totalInflow = txIncome + periodFixedIncome;
    // No modo mensal: lançamentos avulsos (inclui depósitos em metas) + max(planejado, gasto) das contas/estimativas + cartões (sem contar em dobro!)
    const totalOutflow =
      periodMode === "monthly"
        ? unlinkedPeriodExpense + billsMonthlyEffective + periodCards
        : periodMode === "yearly"
          ? unlinkedPeriodExpense + billsMonthlyTotal * 12
          : txExpense;
    const projectedLeftover = totalInflow - totalOutflow;

    return {
      txIncome,
      txExpense,
      txExpenseCommon,
      txGoalDeposit,
      txGoalWithdraw,
      goalsById,
      cardsById,
      invoicesById,
      unlinkedPeriodExpense,
      billsMonthlyTotal,
      billsMonthlyEffective,
      billsPaidCount,
      activeBillsCount: activeBills.length,
      billsPendingAmount,
      cardsMonthTotal,
      cardsMonthEffective,
      totalInflow,
      totalOutflow,
      projectedLeftover,
      paidBillIds,
      linkedSpentByBillId,
      linkedCountByBillId,
      billsById,
    };
  }, [
    data?.subscriptions,
    data?.savingsGoals,
    data?.creditCards,
    periodTransactions,
    scopedTransactions,
    scopedBills,
    billPayments,
    selectedMonthKey,
    scopedCards,
    cardInvoices,
    periodMode,
    fixedMonthlyIncome,
  ]);

  // Dados para gráfico de barras (Diário: últimos 7 dias | Mensal: 4 semanas | Anual: 12 meses)
  const chartPoints = useMemo<ChartSeriesPoint[]>(() => {
    if (periodMode === "yearly") {
      return MONTH_SHORT.map((label, mIdx) => {
        const key = `${selectedYear}-${String(mIdx + 1).padStart(2, "0")}`;
        const monthTxs = scopedTransactions.filter((t) =>
          toDateKeyBR(t.occurredAt).startsWith(key)
        );
        return {
          label,
          income:
            monthTxs
              .filter((t) => t.type === "income")
              .reduce((s, t) => s + t.amount, 0) + fixedMonthlyIncome,
          expense: monthTxs
            .filter((t) => t.type === "expense")
            .reduce((s, t) => s + t.amount, 0),
        };
      });
    }

    if (periodMode === "monthly") {
      const buckets: ChartSeriesPoint[] = [
        { label: "Sem 1", income: 0, expense: 0 },
        { label: "Sem 2", income: 0, expense: 0 },
        { label: "Sem 3", income: 0, expense: 0 },
        { label: "Sem 4", income: 0, expense: 0 },
      ];
      for (const t of periodTransactions) {
        const day = Number(toDateKeyBR(t.occurredAt).slice(8, 10)) || 1;
        const idx = Math.min(3, Math.floor((day - 1) / 8));
        if (t.type === "income") buckets[idx].income += t.amount;
        else buckets[idx].expense += t.amount;
      }
      return buckets;
    }

    // Diário: 7 dias terminando no selectedDay
    const [y, m, d] = selectedDay.split("-").map(Number);
    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(Date.UTC(y, m - 1, d - (6 - i)));
      const dk = dt.toISOString().slice(0, 10);
      const dayTxs = scopedTransactions.filter(
        (t) => toDateKeyBR(t.occurredAt) === dk
      );
      return {
        label: `${dk.slice(8, 10)}/${dk.slice(5, 7)}`,
        income: dayTxs
          .filter((t) => t.type === "income")
          .reduce((s, t) => s + t.amount, 0),
        expense: dayTxs
          .filter((t) => t.type === "expense")
          .reduce((s, t) => s + t.amount, 0),
      };
    });
  }, [
    periodMode,
    selectedYear,
    selectedDay,
    scopedTransactions,
    periodTransactions,
    fixedMonthlyIncome,
  ]);

  // Categorias (Donut) - exclui depósitos em metas e pagamentos de fatura, incluindo as categorias reais das compras no cartão
  const { categorySlices, categoryTotal } = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of periodTransactions) {
      if (t.type !== "expense" || t.savingsGoalId || t.cardInvoiceId) continue;
      map.set(t.category, (map.get(t.category) ?? 0) + t.amount);
    }

    const scopedCardIdSet = new Set(scopedCards.map((c) => c.id));
    const cardItems = data?.cardInvoiceItems ?? [];
    for (const it of cardItems) {
      if (!scopedCardIdSet.has(it.cardId)) continue;
      const inPeriod =
        periodMode === "monthly"
          ? it.monthKey === selectedMonthKey
          : periodMode === "yearly"
            ? it.monthKey.startsWith(String(selectedYear))
            : toDateKeyBR(it.purchasedAt) === selectedDay;
      if (!inPeriod) continue;
      map.set(it.category, (map.get(it.category) ?? 0) + it.amount);
    }

    if (periodMode === "monthly" || periodMode === "yearly") {
      for (const inv of cardInvoices) {
        if (!scopedCardIdSet.has(inv.cardId)) continue;
        const inPeriod =
          periodMode === "monthly"
            ? inv.monthKey === selectedMonthKey
            : inv.monthKey.startsWith(String(selectedYear));
        if (!inPeriod) continue;
        const manualVal = Number(inv.manualAmount ?? 0);
        if (manualVal > 0) {
          map.set(
            "Cartão de crédito",
            (map.get("Cartão de crédito") ?? 0) + manualVal
          );
        }
      }
    }

    const total = Array.from(map.values()).reduce((s, v) => s + v, 0);
    if (total <= 0) return { categorySlices: [] as CategorySlice[], categoryTotal: 0 };
    const slices: CategorySlice[] = Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([category, amount]) => ({
        category,
        amount,
        pct: Math.max(1, Math.round((amount / total) * 100)),
      }));
    return { categorySlices: slices, categoryTotal: total };
  }, [
    periodTransactions,
    scopedCards,
    data?.cardInvoiceItems,
    cardInvoices,
    periodMode,
    selectedMonthKey,
    selectedYear,
    selectedDay,
  ]);

  // Filtro de pesquisa da lista de lançamentos
  const filteredTransactions = useMemo(() => {
    return periodTransactions.filter((t) => {
      if (txTypeFilter === "goals") {
        if (!t.savingsGoalId) return false;
      } else if (txTypeFilter === "expense") {
        if (t.type !== "expense" || Boolean(t.savingsGoalId)) return false;
      } else if (txTypeFilter === "income") {
        if (t.type !== "income" || Boolean(t.savingsGoalId)) return false;
      }
      if (txSearch.trim()) {
        const q = txSearch.toLowerCase();
        return (
          t.description.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [periodTransactions, txTypeFilter, txSearch]);

  // Navegação de período
  const stepPeriod = (delta: number) => {
    if (periodMode === "yearly") {
      setSelectedYear((y) => y + delta);
    } else if (periodMode === "monthly") {
      const dt = new Date(Date.UTC(selectedYear, selectedMonth + delta, 1));
      setSelectedYear(dt.getUTCFullYear());
      setSelectedMonth(dt.getUTCMonth());
    } else {
      const [y, m, d] = selectedDay.split("-").map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d + delta));
      setSelectedDay(dt.toISOString().slice(0, 10));
    }
  };

  // Handlers
  const handleSaveIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    setIncomeError(null);
    setSavingIncome(true);
    try {
      const result = await updateProfileOptimistic({
        monthlyIncomePersonal: Number(incomePersonalDraft.replace(",", ".")) || 0,
        monthlyIncomeBusiness: Number(incomeBusinessDraft.replace(",", ".")) || 0,
      });
      if (!result.ok) {
        setIncomeError(
          result.error || "Não foi possível salvar a renda fixa mensal."
        );
        return;
      }
      setEditingIncome(false);
    } finally {
      setSavingIncome(false);
    }
  };

  const txCardPreview = useMemo(() => {
    if (txKind !== "card_purchase") return null;
    const principal = Number(txAmount.replace(",", ".")) || 0;
    const installments = Math.min(24, Math.max(1, Number(txCardInstallments) || 1));
    const interestRate = Number(txCardInterestRate.replace(",", ".")) || 0;
    if (principal <= 0) return null;
    return calculateInstallmentPlan({
      principalAmount: principal,
      installments,
      interestRate,
      interestMode: txCardInterestMode,
    });
  }, [
    txKind,
    txAmount,
    txCardInstallments,
    txCardInterestRate,
    txCardInterestMode,
  ]);

  const handleCreateTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(txAmount.replace(",", "."));
    const cleanDesc = txDesc.trim();
    if (!amount || !cleanDesc) return;

    if (txKind === "card_purchase") {
      if (!txCardId) return;
      const res = await fetch(`/api/cards/${txCardId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: cleanDesc,
          category: txCategory.trim() || "Outros",
          principalAmount: amount,
          installments: Math.min(24, Math.max(1, Number(txCardInstallments) || 1)),
          interestRate: Number(txCardInterestRate.replace(",", ".")) || 0,
          interestMode: txCardInterestMode,
          firstMonthKey: txCardMonthKey,
          purchasedAt: `${txDate}T12:00:00-03:00`,
        }),
      });
      if (res.ok) {
        setTxAmount("");
        setTxDesc("");
        setTxCardInstallments("1");
        setTxCardInterestRate("0");
        setCreateTxOpen(false);
        await refresh();
      }
      return;
    }

    const isGoalTx = txKind === "goal_deposit" || txKind === "goal_withdraw";
    if (isGoalTx && !txSavingsGoalId) return;
    const occurredAt = `${txDate}T12:00:00-03:00`;
    const txType: TransactionType =
      txKind === "income" || txKind === "goal_withdraw" ? "income" : "expense";
    const linkedSubId =
      txKind === "expense" && txSubscriptionId ? txSubscriptionId : null;
    const linkedGoalId = isGoalTx ? txSavingsGoalId : null;
    const category = txCategory.trim() || (isGoalTx ? "Metas" : "Outros");

    const tempId = `__tmp_tx_${Date.now()}`;
    const optimisticTx: Transaction = {
      id: tempId,
      userId: data?.profile.userId ?? "local",
      scope: txScope,
      type: txType,
      amount,
      category,
      description: cleanDesc,
      subscriptionId: linkedSubId,
      savingsGoalId: linkedGoalId,
      occurredAt,
      createdAt: new Date().toISOString(),
    };
    const goalDelta = linkedGoalId
      ? txType === "expense"
        ? amount
        : -amount
      : 0;

    setTxAmount("");
    setTxDesc("");
    setTxSubscriptionId("");
    setTxSavingsGoalId("");
    setCreateTxOpen(false);

    patchData((prev) => ({
      ...prev,
      transactions: [optimisticTx, ...prev.transactions],
      savingsGoals: linkedGoalId
        ? prev.savingsGoals.map((g) =>
            g.id === linkedGoalId
              ? { ...g, currentAmount: Math.max(0, g.currentAmount + goalDelta) }
              : g
          )
        : prev.savingsGoals,
    }));

    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: txScope,
          type: txType,
          amount,
          category,
          description: cleanDesc,
          subscriptionId: linkedSubId,
          savingsGoalId: linkedGoalId,
          occurredAt,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const created = (await res.json()) as Transaction;
      patchData((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === tempId ? created : t
        ),
      }));
    } catch {
      patchData((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== tempId),
        savingsGoals: linkedGoalId
          ? prev.savingsGoals.map((g) =>
              g.id === linkedGoalId
                ? {
                    ...g,
                    currentAmount: Math.max(0, g.currentAmount - goalDelta),
                  }
                : g
            )
          : prev.savingsGoals,
      }));
    }
  };

  const handleUpdateTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    const amount = Number(editTxAmount.replace(",", "."));
    const isGoalTx =
      editTxKind === "goal_deposit" || editTxKind === "goal_withdraw";
    const cleanDesc = editTxDesc.trim();
    if (!amount || !cleanDesc) return;
    if (isGoalTx && !editTxSavingsGoalId) return;
    const occurredAt = `${editTxDate}T12:00:00-03:00`;
    const editType: TransactionType =
      editTxKind === "income" || editTxKind === "goal_withdraw"
        ? "income"
        : "expense";
    const linkedSubId =
      editTxKind === "expense" && editTxSubscriptionId
        ? editTxSubscriptionId
        : null;
    const linkedGoalId = isGoalTx ? editTxSavingsGoalId : null;
    const category = editTxCategory.trim() || (isGoalTx ? "Metas" : "Outros");

    const originalTx = editingTx;
    const updatedLocal: Transaction = {
      ...originalTx,
      scope: editTxScope,
      type: editType,
      amount,
      category,
      description: cleanDesc,
      subscriptionId: linkedSubId,
      savingsGoalId: linkedGoalId,
      occurredAt,
    };

    setSavingEditTx(true);
    setEditingTx(null);
    patchData((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) =>
        t.id === originalTx.id ? updatedLocal : t
      ),
    }));

    try {
      const res = await fetch(`/api/transactions/${originalTx.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: editTxScope,
          type: editType,
          amount,
          category,
          description: cleanDesc,
          subscriptionId: linkedSubId,
          savingsGoalId: linkedGoalId,
          occurredAt,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const saved = (await res.json().catch(() => null)) as Transaction | null;
      if (saved?.id) {
        patchData((prev) => ({
          ...prev,
          transactions: prev.transactions.map((t) =>
            t.id === originalTx.id ? saved : t
          ),
        }));
      }
      if (originalTx.savingsGoalId || linkedGoalId) {
        void refresh().catch(() => {});
      }
    } catch {
      patchData((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === originalTx.id ? originalTx : t
        ),
      }));
    } finally {
      setSavingEditTx(false);
    }
  };

  const startEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    if (tx.savingsGoalId) {
      setEditTxKind(tx.type === "expense" ? "goal_deposit" : "goal_withdraw");
      setEditTxSavingsGoalId(tx.savingsGoalId);
      setEditTxSubscriptionId("");
    } else {
      setEditTxKind(tx.type);
      setEditTxSavingsGoalId("");
      setEditTxSubscriptionId(tx.subscriptionId ?? "");
    }
    setEditTxScope(tx.scope);
    setEditTxAmount(String(tx.amount));
    setEditTxCategory(tx.category);
    setEditTxDesc(tx.description);
    setEditTxDate(toDateKeyBR(tx.occurredAt));
  };

  const startLogExpenseForBill = (bill: Subscription) => {
    setTxKind("expense");
    setTxSavingsGoalId("");
    setTxScope(bill.scope);
    setTxCategory(bill.category);
    setTxDesc("");
    setTxAmount("");
    setTxSubscriptionId(bill.id);
    setTxDate(todayDateKey);
    setCreateTxOpen(true);
    setSubTab("tx");
  };

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(billAmount.replace(",", "."));
    const cleanName = billName.trim();
    if (!amount || !cleanName) return;

    const dayVal =
      billKind === "budget"
        ? 1
        : Math.min(31, Math.max(1, Number(billDay) || 1));
    const catVal =
      billCategory.trim() || (billKind === "budget" ? "Estimativa" : "Fixas");
    const tempId = `__tmp_sub_${Date.now()}`;
    const optimisticSub: Subscription = {
      id: tempId,
      userId: data?.profile.userId ?? "local",
      scope: billScope,
      kind: billKind,
      name: cleanName,
      amount,
      billingDay: dayVal,
      billingCycle: billCycle,
      category: catVal,
      active: true,
      createdAt: new Date().toISOString(),
    };

    setBillName("");
    setBillAmount("");
    setCreateBillOpen(false);
    patchData((prev) => ({
      ...prev,
      subscriptions: [...prev.subscriptions, optimisticSub],
    }));

    try {
      const res = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: billScope,
          kind: billKind,
          name: cleanName,
          amount,
          billingDay: dayVal,
          billingCycle: billCycle,
          category: catVal,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const created = (await res.json()) as Subscription;
      patchData((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) =>
          s.id === tempId ? created : s
        ),
      }));
    } catch {
      patchData((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.filter((s) => s.id !== tempId),
      }));
    }
  };

  const handleUpdateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBill) return;
    const amount = Number(editBillAmount.replace(",", "."));
    const cleanName = editBillName.trim();
    if (!amount || !cleanName) return;

    const originalBill = editingBill;
    const dayVal =
      editBillKind === "budget"
        ? 1
        : Math.min(31, Math.max(1, Number(editBillDay) || 1));
    const catVal =
      editBillCategory.trim() ||
      (editBillKind === "budget" ? "Estimativa" : "Fixas");
    const updatedLocal: Subscription = {
      ...originalBill,
      scope: editBillScope,
      kind: editBillKind,
      name: cleanName,
      amount,
      billingDay: dayVal,
      billingCycle: editBillCycle,
      category: catVal,
    };

    setSavingEditBill(true);
    setEditingBill(null);
    patchData((prev) => ({
      ...prev,
      subscriptions: prev.subscriptions.map((s) =>
        s.id === originalBill.id ? updatedLocal : s
      ),
    }));

    try {
      const res = await fetch(`/api/subscriptions/${originalBill.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: editBillScope,
          kind: editBillKind,
          name: cleanName,
          amount,
          billingDay: dayVal,
          billingCycle: editBillCycle,
          category: catVal,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const saved = (await res.json().catch(() => null)) as Subscription | null;
      if (saved?.id) {
        patchData((prev) => ({
          ...prev,
          subscriptions: prev.subscriptions.map((s) =>
            s.id === originalBill.id ? saved : s
          ),
        }));
      }
    } catch {
      patchData((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) =>
          s.id === originalBill.id ? originalBill : s
        ),
      }));
    } finally {
      setSavingEditBill(false);
    }
  };

  const startEditBill = (b: Subscription) => {
    setEditingBill(b);
    setEditBillKind(b.kind === "budget" ? "budget" : "fixed");
    setEditBillName(b.name);
    setEditBillAmount(String(b.amount));
    setEditBillDay(String(b.billingDay));
    setEditBillCategory(b.category);
    setEditBillCycle(b.billingCycle);
    setEditBillScope(b.scope);
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAmount = Number(goalTarget.replace(",", "."));
    const currentAmount = Number(goalCurrent.replace(",", ".")) || 0;
    const cleanName = goalName.trim();
    if (!targetAmount || !cleanName) return;

    const deadlineVal = goalDeadline || null;
    const tempId = `__tmp_goal_${Date.now()}`;
    const optimisticGoal: SavingsGoal = {
      id: tempId,
      userId: data?.profile.userId ?? "local",
      scope: goalScope,
      name: cleanName,
      targetAmount,
      currentAmount,
      deadline: deadlineVal,
      createdAt: new Date().toISOString(),
    };

    setGoalName("");
    setGoalTarget("");
    setGoalCurrent("");
    setGoalDeadline("");
    setCreateGoalOpen(false);
    patchData((prev) => ({
      ...prev,
      savingsGoals: [...prev.savingsGoals, optimisticGoal],
    }));

    try {
      const res = await fetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: goalScope,
          name: cleanName,
          targetAmount,
          currentAmount,
          deadline: deadlineVal,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const created = (await res.json()) as SavingsGoal;
      patchData((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) =>
          g.id === tempId ? created : g
        ),
      }));
    } catch {
      patchData((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.filter((g) => g.id !== tempId),
      }));
    }
  };

  const handleUpdateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGoal) return;
    const targetAmount = Number(editGoalTarget.replace(",", "."));
    const currentAmount = Number(editGoalCurrent.replace(",", ".")) || 0;
    const cleanName = editGoalName.trim();
    if (!targetAmount || !cleanName) return;

    const originalGoal = editingGoal;
    const deadlineVal = editGoalDeadline || null;
    const updatedLocal: SavingsGoal = {
      ...originalGoal,
      name: cleanName,
      scope: editGoalScope,
      targetAmount,
      currentAmount,
      deadline: deadlineVal,
    };

    setSavingEditGoal(true);
    setEditingGoal(null);
    patchData((prev) => ({
      ...prev,
      savingsGoals: prev.savingsGoals.map((g) =>
        g.id === originalGoal.id ? updatedLocal : g
      ),
    }));

    try {
      const res = await fetch(`/api/goals/${originalGoal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          scope: editGoalScope,
          targetAmount,
          currentAmount,
          deadline: deadlineVal,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const saved = (await res.json().catch(() => null)) as SavingsGoal | null;
      if (saved?.id) {
        patchData((prev) => ({
          ...prev,
          savingsGoals: prev.savingsGoals.map((g) =>
            g.id === originalGoal.id ? saved : g
          ),
        }));
      }
    } catch {
      patchData((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) =>
          g.id === originalGoal.id ? originalGoal : g
        ),
      }));
    } finally {
      setSavingEditGoal(false);
    }
  };

  const startEditGoal = (g: SavingsGoal) => {
    setEditingGoal(g);
    setEditGoalName(g.name);
    setEditGoalTarget(String(g.targetAmount));
    setEditGoalCurrent(String(g.currentAmount));
    setEditGoalDeadline(g.deadline ?? "");
    setEditGoalScope(g.scope);
  };

  const periodTitle =
    periodMode === "yearly"
      ? `${selectedYear}`
      : periodMode === "monthly"
        ? `${MONTH_NAMES[selectedMonth]} ${selectedYear}`
        : `${selectedDay.slice(8, 10)}/${selectedDay.slice(5, 7)}/${selectedDay.slice(0, 4)}`;

  const todayDayNum = Number(todayDateKey.slice(8, 10));

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Header + Controls */}
        <div className="ciro-reveal ciro-reveal-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              Finanças
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Controle diário, mensal e anual com contas fixas, cartões e
              projeção de sobra.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Escopo */}
            <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs">
              {(
                [
                  ["all", "Todos"],
                  ["personal", "Pessoal"],
                  ["business", "Negócio"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setScopeFilter(val)}
                  className={`min-h-[34px] rounded-lg px-3 py-1 font-semibold transition ${
                    scopeFilter === val
                      ? "bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Período */}
            <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs">
              {(
                [
                  ["daily", "Diário"],
                  ["monthly", "Mensal"],
                  ["yearly", "Anual"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setPeriodMode(val)}
                  className={`min-h-[34px] rounded-lg px-3 py-1 font-semibold transition ${
                    periodMode === val
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Period Navigator + Renda Fixa Quick Button */}
        <div className="ciro-reveal ciro-reveal-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              aria-label="Período anterior"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <ChevronLeft aria-hidden={true} className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 px-2 text-sm font-semibold text-[var(--ink-primary)]">
              <Calendar
                aria-hidden={true}
                className="h-4 w-4 text-[var(--accent)]"
              />
              <span>{periodTitle}</span>
            </div>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              aria-label="Próximo período"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <ChevronRight aria-hidden={true} className="h-4 w-4" />
            </button>
            {periodMode === "daily" && (
              <input
                type="date"
                value={selectedDay}
                onChange={(e) => setSelectedDay(e.target.value)}
                className="ml-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
              />
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setIncomePersonalDraft(
                String(data?.profile.monthlyIncomePersonal ?? 0)
              );
              setIncomeBusinessDraft(
                String(data?.profile.monthlyIncomeBusiness ?? 0)
              );
              setEditingIncome((v) => !v);
            }}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-xs text-[var(--ink-primary)] transition hover:border-[var(--accent)]"
          >
            <PiggyBank
              aria-hidden={true}
              className="h-4 w-4 text-[var(--sage-ink)]"
            />
            <span>
              Renda fixa mensal:{" "}
              <strong className="tabular-nums">
                {formatBRL(fixedMonthlyIncome)}
              </strong>
            </span>
            <Pencil
              aria-hidden={true}
              className="h-3.5 w-3.5 text-[var(--ink-secondary)]"
            />
          </button>
        </div>

        {/* Faixa de Resumo Financeiro */}
        <div className="ciro-reveal ciro-reveal-3 grid grid-cols-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-secondary)]">
              <span>
                {periodMode === "daily"
                  ? "Saldo do dia"
                  : periodMode === "monthly"
                    ? "Projeção de sobra"
                    : "Saldo projetado no ano"}
              </span>
              <Wallet
                aria-hidden={true}
                className="h-4 w-4 text-[var(--sage-ink)]"
              />
            </div>
            <div
              className={`mt-2 font-editorial text-2xl font-semibold tabular-nums ${
                stats.projectedLeftover >= 0
                  ? "text-[var(--sage-ink)]"
                  : "text-[var(--clay-ink)]"
              }`}
            >
              {formatBRL(stats.projectedLeftover)}
            </div>
            <div className="mt-1 text-xs text-[var(--ink-secondary)]">
              Entradas menos saídas
              {periodMode === "monthly" ? ", fixas e cartões" : ""}
            </div>
          </div>

          <div className="border-l border-[var(--border-subtle)] p-4 lg:border-l-0">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-secondary)]">
              <span>Entradas ({periodTitle})</span>
              <ArrowUpRight
                aria-hidden={true}
                className="h-4 w-4 text-[var(--sage-ink)]"
              />
            </div>
            <div className="mt-2 font-editorial text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
              {formatBRL(stats.totalInflow)}
            </div>
            <div className="mt-1 text-xs tabular-nums text-[var(--ink-secondary)]">
              Lançamentos: {formatBRL(Math.max(0, stats.txIncome - stats.txGoalWithdraw))}
              {stats.txGoalWithdraw > 0
                ? ` · Resgates: ${formatBRL(stats.txGoalWithdraw)}`
                : ""}
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-secondary)]">
              <span>Saídas ({periodTitle})</span>
              <ArrowDownRight
                aria-hidden={true}
                className="h-4 w-4 text-[var(--clay-ink)]"
              />
            </div>
            <div className="mt-2 font-editorial text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
              {formatBRL(stats.totalOutflow)}
            </div>
            <div className="mt-1 text-xs tabular-nums text-[var(--ink-secondary)]">
              Gastos: {formatBRL(stats.txExpenseCommon)}
              {stats.txGoalDeposit > 0
                ? ` · Metas: ${formatBRL(stats.txGoalDeposit)}`
                : ""}
              {periodMode === "monthly" && stats.cardsMonthTotal > 0
                ? ` · Cartões: ${formatBRL(stats.cardsMonthTotal)}`
                : ""}
            </div>
          </div>

          <div className="border-l border-[var(--border-subtle)] p-4 lg:border-l-0">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-secondary)]">
              <span>Contas Fixas ({MONTH_SHORT[selectedMonth]})</span>
              <Repeat
                aria-hidden={true}
                className="h-4 w-4 text-[var(--mist-ink)]"
              />
            </div>
            <div className="mt-2 font-editorial text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
              {stats.billsPaidCount}
              <span className="font-sans text-sm font-medium text-[var(--ink-secondary)]">
                {" "}
                / {stats.activeBillsCount} pagas
              </span>
            </div>
            <div className="mt-1 text-xs tabular-nums text-[var(--ink-secondary)]">
              Pendente: {formatBRL(stats.billsPendingAmount)}
            </div>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="ciro-reveal ciro-reveal-4 flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-2.5 text-xs">
          {(
            [
              ["overview", "Visão Geral e Gráficos"],
              ["tx", "Lançamentos"],
              ["bills", "Contas Mensais"],
              ["cards", "Cartões e Faturas"],
              ["goals", "Metas e Reserva"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`min-h-[38px] rounded-xl px-3.5 py-1.5 font-semibold transition ${
                subTab === id
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* SUBTAB 1: VISÃO GERAL & GRÁFICOS */}
        {subTab === "overview" && (
          <div className="ciro-reveal ciro-reveal-5 space-y-5">
            {(stats.txGoalDeposit > 0 || stats.txGoalWithdraw > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                    <PiggyBank aria-hidden={true} className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--ink-primary)]">
                      Guardado em metas ({periodTitle})
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums text-[var(--ink-secondary)]">
                      <span>
                        Depósitos:{" "}
                        <strong className="text-[var(--accent)]">
                          {formatBRL(stats.txGoalDeposit)}
                        </strong>
                      </span>
                      {stats.txGoalWithdraw > 0 && (
                        <span>
                          Resgates:{" "}
                          <strong className="text-[var(--sage-ink)]">
                            {formatBRL(stats.txGoalWithdraw)}
                          </strong>
                        </span>
                      )}
                      <span className="text-[11px] text-[var(--ink-muted)]">
                        Separado dos gastos comuns por categoria
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab("goals")}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Ver metas
                </button>
              </div>
            )}

            <div className="grid gap-5 lg:grid-cols-2">
              <IncomeExpenseBarChart
                title={
                  periodMode === "yearly"
                    ? `Evolução anual (${selectedYear})`
                    : periodMode === "monthly"
                      ? `Entradas vs saídas (${MONTH_NAMES[selectedMonth]})`
                      : "Últimos 7 dias"
                }
                subtitle={
                  periodMode === "yearly"
                    ? "Comparativo mês a mês (Jan a Dez)"
                    : periodMode === "monthly"
                      ? "Distribuição por semana do mês"
                      : `Até ${periodTitle}`
                }
                points={chartPoints}
              />
              <CategoryDonutChart
                slices={categorySlices}
                totalExpense={categoryTotal}
              />
            </div>

            {/* Agenda de Contas Fixas e Estimativas */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                    Contas e Estimativas: {MONTH_NAMES[selectedMonth]}
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Dê baixa em contas fixas ou acompanhe o saldo das estimativas mensais.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab("bills")}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Gerenciar contas
                </button>
              </div>

              {scopedBills.filter((b) => b.active).length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--ink-secondary)]">
                  Nenhuma conta fixa ou estimativa cadastrada ainda. Adicione em
                  &ldquo;Contas Mensais&rdquo;.
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {scopedBills
                    .filter((b) => b.active)
                    .map((bill) => {
                      const isBudget = bill.kind === "budget";
                      const spent = stats.linkedSpentByBillId.get(bill.id) ?? 0;
                      const pct = Math.min(
                        100,
                        Math.round((spent / Math.max(1, bill.amount)) * 100)
                      );
                      const overBudget = isBudget && spent > bill.amount;
                      const isPaid = isBudget
                        ? spent >= bill.amount
                        : stats.paidBillIds.has(bill.id);
                      const isOverdue =
                        !isBudget &&
                        !isPaid &&
                        selectedMonthKey === todayDateKey.slice(0, 7) &&
                        bill.billingDay < todayDayNum;

                      if (isBudget) {
                        const remaining = Math.max(0, bill.amount - spent);
                        return (
                          <div
                            key={bill.id}
                            className={`flex flex-col justify-between gap-2 rounded-xl border p-3 ${
                              overBudget
                                ? "border-[var(--clay-border)] bg-[var(--clay-bg)]"
                                : isPaid
                                  ? "border-[var(--sage-border)] bg-[var(--sage-bg)]"
                                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                                    {bill.name}
                                  </span>
                                  <span className="shrink-0 rounded bg-[var(--honey-bg)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--honey-ink)]">
                                    Estimativa
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[11px] tabular-nums text-[var(--ink-secondary)]">
                                  {formatBRL(spent)} / {formatBRL(bill.amount)}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => startLogExpenseForBill(bill)}
                                className="shrink-0 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                              >
                                + Lançar
                              </button>
                            </div>
                            <div>
                              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                                <div
                                  className={`h-full rounded-full ${
                                    overBudget
                                      ? "bg-[var(--clay-ink)]"
                                      : "bg-[var(--accent)]"
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="mt-1 flex justify-between text-[10px] tabular-nums text-[var(--ink-muted)]">
                                <span>{pct}% usado</span>
                                <span>
                                  {overBudget
                                    ? `+${formatBRL(spent - bill.amount)} acima`
                                    : `Restam ${formatBRL(remaining)}`}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={bill.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                            isPaid
                              ? "border-[var(--sage-border)] bg-[var(--sage-bg)]"
                              : isOverdue
                                ? "border-[var(--clay-border)] bg-[var(--clay-bg)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[10px]">
                              <span className="text-[var(--ink-secondary)]">
                                Dia
                              </span>
                              <span className="font-bold tabular-nums text-[var(--ink-primary)]">
                                {String(bill.billingDay).padStart(2, "0")}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[var(--ink-primary)]">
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
                                selectedMonthKey,
                                !isPaid
                              )
                            }
                            className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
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
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUBTAB 2: LANÇAMENTOS */}
        {subTab === "tx" && (
          <div className="ciro-reveal ciro-reveal-5 space-y-4">
            <CollapsibleCreatePanel
              open={createTxOpen}
              onOpen={() => setCreateTxOpen(true)}
              onClose={() => setCreateTxOpen(false)}
              buttonLabel="Novo lançamento"
              title="Novo Lançamento"
            >
              <form onSubmit={handleCreateTx} className="space-y-3">
                <div className="grid items-end gap-2.5 sm:grid-cols-3 lg:grid-cols-7">
                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="tx-type"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Tipo
                    </label>
                    <select
                      id="tx-type"
                      value={txKind}
                      onChange={(e) => {
                        const nextKind = e.target.value as CreateTxFormKind;
                        setTxKind(nextKind);
                        if (nextKind === "card_purchase") {
                          setTxSubscriptionId("");
                          setTxSavingsGoalId("");
                          if (txCategory === "Metas") setTxCategory("Alimentação");
                          if (
                            txDesc.startsWith("Depósito em ") ||
                            txDesc.startsWith("Resgate de ")
                          ) {
                            setTxDesc("");
                          }
                          const availableCards = data?.creditCards ?? [];
                          const chosen =
                            availableCards.find((c) => c.id === txCardId) ??
                            availableCards[0];
                          if (chosen) {
                            setTxCardId(chosen.id);
                            setTxScope(chosen.scope);
                            setTxCardMonthKey(
                              resolveInvoiceMonthKey(txDate, chosen.closingDay)
                            );
                          }
                        } else if (
                          nextKind === "goal_deposit" ||
                          nextKind === "goal_withdraw"
                        ) {
                          setTxSubscriptionId("");
                          setTxCategory("Metas");
                          const availableGoals = data?.savingsGoals ?? [];
                          const chosen =
                            availableGoals.find((g) => g.id === txSavingsGoalId) ??
                            availableGoals[0];
                          if (chosen) {
                            setTxSavingsGoalId(chosen.id);
                            setTxScope(chosen.scope);
                            setTxDesc(
                              nextKind === "goal_deposit"
                                ? `Depósito em ${chosen.name}`
                                : `Resgate de ${chosen.name}`
                            );
                          }
                        } else {
                          setTxSavingsGoalId("");
                          if (nextKind === "income") setTxSubscriptionId("");
                          if (txCategory === "Metas") {
                            setTxCategory(
                              nextKind === "income" ? "Salário" : "Alimentação"
                            );
                          }
                          if (
                            txDesc.startsWith("Depósito em ") ||
                            txDesc.startsWith("Resgate de ")
                          ) {
                            setTxDesc("");
                          }
                        }
                      }}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                    >
                      <option value="expense">Despesa</option>
                      <option value="income">Receita</option>
                      <option value="card_purchase">Compra no cartão</option>
                      <option value="goal_deposit">Depósito em meta</option>
                      <option value="goal_withdraw">Resgate de meta</option>
                    </select>
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="tx-scope"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Escopo
                    </label>
                    <select
                      id="tx-scope"
                      value={txScope}
                      onChange={(e) => setTxScope(e.target.value as FinanceScope)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                    >
                      <option value="personal">Pessoal</option>
                      <option value="business">Negócio</option>
                    </select>
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="tx-amount"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Valor (R$)
                    </label>
                    <input
                      id="tx-amount"
                      type="number"
                      step="0.01"
                      required
                      placeholder="0,00"
                      value={txAmount}
                      onChange={(e) => setTxAmount(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="tx-category"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Categoria
                    </label>
                    <input
                      id="tx-category"
                      type="text"
                      list="tx-category-suggestions"
                      placeholder="Ex.: Alimentação"
                      value={txCategory}
                      onChange={(e) => setTxCategory(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="tx-desc"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Descrição
                    </label>
                    <input
                      id="tx-desc"
                      type="text"
                      required
                      placeholder="Ex.: Almoço"
                      value={txDesc}
                      onChange={(e) => setTxDesc(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="tx-date"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Data
                    </label>
                    <input
                      id="tx-date"
                      type="date"
                      value={txDate}
                      onChange={(e) => setTxDate(e.target.value)}
                      className="block min-h-[40px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={
                      ((txKind === "goal_deposit" || txKind === "goal_withdraw") &&
                        !txSavingsGoalId) ||
                      (txKind === "card_purchase" && !txCardId)
                    }
                    className="flex min-h-[40px] w-full items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-45"
                  >
                    <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>Adicionar</span>
                  </button>
                </div>

                {txKind === "card_purchase" && (
                  <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                    {(data?.creditCards ?? []).length === 0 ? (
                      <span className="text-xs text-[var(--clay-ink)]">
                        Cadastre um cartão na aba &ldquo;Cartões e Faturas&rdquo; primeiro.
                      </span>
                    ) : (
                      <>
                        <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                          <div className="flex min-w-0 flex-col gap-1">
                            <label
                              htmlFor="tx-card-link"
                              className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                            >
                              Cartão
                            </label>
                            <select
                              id="tx-card-link"
                              required
                              value={txCardId}
                              onChange={(e) => {
                                const nextId = e.target.value;
                                setTxCardId(nextId);
                                const chosen = (data?.creditCards ?? []).find(
                                  (c) => c.id === nextId
                                );
                                if (chosen) {
                                  setTxScope(chosen.scope);
                                  setTxCardMonthKey(
                                    resolveInvoiceMonthKey(txDate, chosen.closingDay)
                                  );
                                }
                              }}
                              className="min-h-[36px] w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--ink-primary)]"
                            >
                              <option value="">Selecione um cartão</option>
                              {(data?.creditCards ?? []).map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name} ({c.brand})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex min-w-0 flex-col gap-1">
                            <label
                              htmlFor="tx-card-month"
                              className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                            >
                              1ª fatura
                            </label>
                            <select
                              id="tx-card-month"
                              value={txCardMonthKey}
                              onChange={(e) => setTxCardMonthKey(e.target.value)}
                              className="min-h-[36px] w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--ink-primary)]"
                            >
                              {Array.from({ length: 19 }, (_, idx) => {
                                const mk = addMonthsToKey(selectedMonthKey, idx - 6);
                                return (
                                  <option key={mk} value={mk}>
                                    {formatMonthKeyShort(mk)}
                                  </option>
                                );
                              })}
                            </select>
                          </div>

                          <div className="flex min-w-0 flex-col gap-1">
                            <label
                              htmlFor="tx-card-installments"
                              className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                            >
                              Parcelas
                            </label>
                            <select
                              id="tx-card-installments"
                              value={txCardInstallments}
                              onChange={(e) => {
                                setTxCardInstallments(e.target.value);
                                if (e.target.value === "1") setTxCardInterestRate("0");
                              }}
                              className="min-h-[36px] w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--ink-primary)]"
                            >
                              {Array.from({ length: 24 }, (_, idx) => idx + 1).map(
                                (n) => (
                                  <option key={n} value={String(n)}>
                                    {n === 1 ? "À vista (1x)" : `${n}x`}
                                  </option>
                                )
                              )}
                            </select>
                          </div>

                          {Number(txCardInstallments) > 1 && (
                            <>
                              <div className="flex min-w-0 flex-col gap-1">
                                <label
                                  htmlFor="tx-card-interest"
                                  className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                                >
                                  Juros (%)
                                </label>
                                <input
                                  id="tx-card-interest"
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  placeholder="0"
                                  value={txCardInterestRate}
                                  onChange={(e) =>
                                    setTxCardInterestRate(e.target.value)
                                  }
                                  className="min-h-[36px] w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--ink-primary)]"
                                />
                              </div>

                              <div className="flex min-w-0 flex-col gap-1">
                                <label
                                  htmlFor="tx-card-interest-mode"
                                  className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                                >
                                  Modo de juros
                                </label>
                                <select
                                  id="tx-card-interest-mode"
                                  value={txCardInterestMode}
                                  onChange={(e) =>
                                    setTxCardInterestMode(
                                      e.target.value as InstallmentInterestMode
                                    )
                                  }
                                  className="min-h-[36px] w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--ink-primary)]"
                                >
                                  <option value="monthly">% ao mês (Price)</option>
                                  <option value="total">% total</option>
                                </select>
                              </div>
                            </>
                          )}
                        </div>

                        {txCardPreview && txCardPreview.installments > 1 && (
                          <div className="text-[11px] tabular-nums text-[var(--ink-secondary)]">
                            <strong className="text-[var(--ink-primary)]">
                              {txCardPreview.installments}x de{" "}
                              {formatBRL(txCardPreview.regularInstallmentAmount)}
                            </strong>{" "}
                            · Total final: {formatBRL(txCardPreview.totalAmount)}
                            {txCardPreview.totalInterest > 0
                              ? ` · Juros: +${formatBRL(txCardPreview.totalInterest)}`
                              : " · Sem juros"}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {(txKind === "goal_deposit" || txKind === "goal_withdraw") && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                    <label
                      htmlFor="tx-goal-link"
                      className="text-[11px] font-semibold text-[var(--ink-secondary)]"
                    >
                      Meta vinculada:
                    </label>
                    {(data?.savingsGoals ?? []).length === 0 ? (
                      <span className="text-xs text-[var(--clay-ink)]">
                        Crie uma meta na aba &ldquo;Metas e Reserva&rdquo; primeiro.
                      </span>
                    ) : (
                      <select
                        id="tx-goal-link"
                        required
                        value={txSavingsGoalId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setTxSavingsGoalId(nextId);
                          const chosen = (data?.savingsGoals ?? []).find(
                            (g) => g.id === nextId
                          );
                          if (chosen) {
                            setTxScope(chosen.scope);
                            setTxCategory("Metas");
                            setTxDesc(
                              txKind === "goal_deposit"
                                ? `Depósito em ${chosen.name}`
                                : `Resgate de ${chosen.name}`
                            );
                          }
                        }}
                        className="min-h-[34px] min-w-[200px] flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--ink-primary)] sm:max-w-sm"
                      >
                        <option value="">Selecione uma meta</option>
                        {(data?.savingsGoals ?? []).map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({formatBRL(g.currentAmount)} /{" "}
                            {formatBRL(g.targetAmount)})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {txKind === "expense" &&
                  scopedBills.some((b) => b.active) && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                      <label
                        htmlFor="tx-bill-link"
                        className="text-[11px] font-semibold text-[var(--ink-secondary)]"
                      >
                        Abater de uma conta / estimativa mensal (opcional):
                      </label>
                      <select
                        id="tx-bill-link"
                        value={txSubscriptionId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setTxSubscriptionId(nextId);
                          const chosen = scopedBills.find((b) => b.id === nextId);
                          if (chosen) {
                            setTxScope(chosen.scope);
                            if (chosen.category) setTxCategory(chosen.category);
                          }
                        }}
                        className="min-h-[34px] min-w-[200px] flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--ink-primary)] sm:max-w-sm"
                      >
                        <option value="">Nenhuma (gasto avulso)</option>
                        {[...scopedBills]
                          .filter((b) => b.active)
                          .sort(
                            (a, b) =>
                              (a.kind === "budget" ? 0 : 1) -
                              (b.kind === "budget" ? 0 : 1)
                          )
                          .map((b) => {
                            const spent = stats.linkedSpentByBillId.get(b.id) ?? 0;
                            const tag =
                              b.kind === "budget" ? "Estimativa" : "Conta fixa";
                            return (
                              <option key={b.id} value={b.id}>
                                {tag}: {b.name} ({formatBRL(spent)} /{" "}
                                {formatBRL(b.amount)})
                              </option>
                            );
                          })}
                      </select>
                    </div>
                  )}

                <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                  Ex.: Categoria &ldquo;Transporte&rdquo;, descrição
                  &ldquo;Gasolina&rdquo; vinculada à estimativa &ldquo;Moto&rdquo;.
                </p>
              </form>
            </CollapsibleCreatePanel>

            {/* Busca e filtro */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 sm:max-w-xs">
                <Search
                  aria-hidden={true}
                  className="absolute left-3 top-3 h-3.5 w-3.5 text-[var(--ink-secondary)]"
                />
                <input
                  type="text"
                  aria-label="Filtrar lançamentos por descrição ou categoria"
                  placeholder="Filtrar lançamentos..."
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pl-8 pr-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                />
              </div>
              <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs">
                {(
                  [
                    ["all", "Todos"],
                    ["income", "Receitas"],
                    ["expense", "Despesas"],
                    ["goals", "Metas"],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setTxTypeFilter(v)}
                    className={`rounded-lg px-2.5 py-1 font-semibold ${
                      txTypeFilter === v
                        ? "bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {filteredTransactions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--ink-secondary)]">
                  Nenhum lançamento encontrado em {periodTitle}.
                </div>
              ) : (
                filteredTransactions.map((t) => {
                  const linkedBill = t.subscriptionId
                    ? stats.billsById.get(t.subscriptionId)
                    : undefined;
                  const linkedGoal = t.savingsGoalId
                    ? stats.goalsById.get(t.savingsGoalId)
                    : undefined;
                  const linkedInvoice = t.cardInvoiceId
                    ? stats.invoicesById.get(t.cardInvoiceId)
                    : undefined;
                  const linkedCard = linkedInvoice
                    ? stats.cardsById.get(linkedInvoice.cardId)
                    : undefined;
                  return (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                            {t.description}
                          </span>
                          <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                            {t.scope === "business" ? "Negócio" : "Pessoal"}
                          </span>
                          {linkedBill && (
                            <span className="rounded-md bg-[var(--honey-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--honey-ink)]">
                              {linkedBill.kind === "budget"
                                ? `Estimativa: ${linkedBill.name}`
                                : `Conta: ${linkedBill.name}`}
                            </span>
                          )}
                          {t.cardInvoiceId && (
                            <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-primary)]">
                              Fatura
                              {linkedCard ? `: ${linkedCard.name}` : ""}
                              {linkedInvoice
                                ? ` · ${formatMonthKeyShort(linkedInvoice.monthKey)}`
                                : ""}
                            </span>
                          )}
                          {t.savingsGoalId && (
                            <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                              {t.type === "expense"
                                ? "Depósito em meta"
                                : "Resgate de meta"}
                              {linkedGoal ? `: ${linkedGoal.name}` : ""}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--ink-secondary)]">
                          {t.category} ·{" "}
                          {new Date(t.occurredAt).toLocaleDateString("pt-BR")}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-semibold tabular-nums ${
                            t.type === "income"
                              ? "text-[var(--sage-ink)]"
                              : "text-[var(--clay-ink)]"
                          }`}
                        >
                          {t.type === "income" ? "+" : "-"} {formatBRL(t.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => startEditTx(t)}
                          aria-label={`Editar ${t.description}`}
                          className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                        >
                          <Pencil aria-hidden={true} className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteWithUndo({ type: "transaction", item: t })
                          }
                          aria-label={`Excluir ${t.description}`}
                          className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                        >
                          <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* SUBTAB 3: CONTAS MENSAIS */}
        {subTab === "bills" && (
          <div className="ciro-reveal ciro-reveal-5 space-y-4">
            <CollapsibleCreatePanel
              open={createBillOpen}
              onOpen={() => setCreateBillOpen(true)}
              onClose={() => setCreateBillOpen(false)}
              buttonLabel="Nova conta / estimativa"
              title="Nova Conta Mensal ou Estimativa"
              headerRight={
                <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setBillKind("fixed")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                      billKind === "fixed"
                        ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    Conta Fixa
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillKind("budget")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                      billKind === "budget"
                        ? "bg-[var(--honey-bg)] text-[var(--honey-ink)] shadow-xs"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    Estimativa Mensal
                  </button>
                </div>
              }
            >
              <form onSubmit={handleCreateBill} className="space-y-3">
                <div
                  className={`grid items-end gap-2.5 sm:grid-cols-3 ${
                    billKind === "budget" ? "lg:grid-cols-6" : "lg:grid-cols-7"
                  }`}
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="bill-name"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      {billKind === "budget" ? "Nome da estimativa" : "Nome da conta"}
                    </label>
                    <input
                      id="bill-name"
                      type="text"
                      required
                      placeholder={
                        billKind === "budget" ? "Ex.: Moto" : "Ex.: Aluguel"
                      }
                      value={billName}
                      onChange={(e) => setBillName(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="bill-amount"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      {billKind === "budget" ? "Estimativa (R$)" : "Valor (R$)"}
                    </label>
                    <input
                      id="bill-amount"
                      type="number"
                      step="0.01"
                      required
                      placeholder="0,00"
                      value={billAmount}
                      onChange={(e) => setBillAmount(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>

                  {billKind === "fixed" && (
                    <div className="flex min-w-0 flex-col gap-1">
                      <label
                        htmlFor="bill-day"
                        className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                      >
                        Dia vencimento
                      </label>
                      <input
                        id="bill-day"
                        type="number"
                        min={1}
                        max={31}
                        required
                        placeholder="1 a 31"
                        title="Dia específico do mês em que a conta vence"
                        value={billDay}
                        onChange={(e) => setBillDay(e.target.value)}
                        className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                      />
                    </div>
                  )}

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="bill-category"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Categoria
                    </label>
                    <input
                      id="bill-category"
                      type="text"
                      list="tx-category-suggestions"
                      placeholder={
                        billKind === "budget" ? "Ex.: Transporte" : "Ex.: Moradia"
                      }
                      value={billCategory}
                      onChange={(e) => setBillCategory(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="bill-cycle"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Ciclo
                    </label>
                    <select
                      id="bill-cycle"
                      value={billCycle}
                      onChange={(e) =>
                        setBillCycle(e.target.value as "monthly" | "yearly")
                      }
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                    >
                      <option value="monthly">Mensal</option>
                      <option value="yearly">Anual</option>
                    </select>
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="bill-scope"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Escopo
                    </label>
                    <select
                      id="bill-scope"
                      value={billScope}
                      onChange={(e) => setBillScope(e.target.value as FinanceScope)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                    >
                      <option value="personal">Pessoal</option>
                      <option value="business">Negócio</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    className="flex min-h-[40px] w-full items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                  >
                    <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>Adicionar</span>
                  </button>
                </div>
                <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                  {billKind === "budget"
                    ? "Estimativa Mensal: ideal para gastos picados (ex.: Moto R$ 80/mês, Mercado R$ 600/mês). Cada lançamento vinculado abate daqui sem somar em dobro na projeção."
                    : "Conta Fixa: valor único com dia de vencimento (ex.: Aluguel, luz, internet ou academia)."}
                </p>
              </form>
            </CollapsibleCreatePanel>

            <div className="space-y-2.5">
              {scopedBills.map((s) => {
                const isBudget = s.kind === "budget";
                const spent = stats.linkedSpentByBillId.get(s.id) ?? 0;
                const linkedCount = stats.linkedCountByBillId.get(s.id) ?? 0;
                const pct = Math.min(
                  100,
                  Math.round((spent / Math.max(1, s.amount)) * 100)
                );
                const overBudget = isBudget && spent > s.amount;
                const isPaid = isBudget
                  ? spent >= s.amount
                  : stats.paidBillIds.has(s.id);

                return (
                  <div
                    key={s.id}
                    className={`space-y-2.5 rounded-2xl border px-4 py-3 ${
                      !s.active
                        ? "border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-60"
                        : overBudget
                          ? "border-[var(--clay-border)] bg-[var(--clay-bg)]"
                          : isPaid
                            ? "border-[var(--sage-border)] bg-[var(--sage-bg)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {isBudget ? (
                          <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl border border-[var(--honey-border)] bg-[var(--honey-bg)] text-[10px] font-bold text-[var(--honey-ink)] tabular-nums">
                            {pct}%
                          </div>
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[10px]">
                            <span className="text-[var(--ink-secondary)]">
                              Dia
                            </span>
                            <span className="text-xs font-bold tabular-nums text-[var(--ink-primary)]">
                              {String(s.billingDay).padStart(2, "0")}
                            </span>
                          </div>
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-[var(--ink-primary)]">
                              {s.name}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                isBudget
                                  ? "bg-[var(--honey-bg)] text-[var(--honey-ink)]"
                                  : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                              }`}
                            >
                              {isBudget ? "Estimativa" : "Fixa"}
                            </span>
                            <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                              {s.category}
                            </span>
                          </div>
                          <div className="text-xs text-[var(--ink-secondary)]">
                            {s.scope === "business" ? "Negócio" : "Pessoal"} ·{" "}
                            {s.billingCycle === "yearly" ? "Anual" : "Mensal"} ·{" "}
                            {s.active ? "Ativa" : "Pausada"}
                            {isBudget && linkedCount > 0
                              ? ` · ${linkedCount} ${linkedCount === 1 ? "lançamento" : "lançamentos"} em ${MONTH_SHORT[selectedMonth]}`
                              : ""}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold tabular-nums text-[var(--ink-primary)]">
                          {isBudget
                            ? `${formatBRL(spent)} / ${formatBRL(s.amount)}`
                            : formatBRL(s.amount)}
                        </span>
                        {s.active &&
                          (isBudget ? (
                            <button
                              type="button"
                              onClick={() => startLogExpenseForBill(s)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                            >
                              <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                              <span>Lançar gasto</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                void toggleBillPaymentOptimistic(
                                  s.id,
                                  selectedMonthKey,
                                  !isPaid
                                )
                              }
                              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                                isPaid
                                  ? "bg-[var(--sage-ink)] text-[var(--bg-surface)]"
                                  : "border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:border-[var(--sage-ink)]"
                              }`}
                            >
                              {isPaid
                                ? `Pago (${MONTH_SHORT[selectedMonth]})`
                                : `Pendente (${MONTH_SHORT[selectedMonth]})`}
                            </button>
                          ))}
                        <button
                          type="button"
                          onClick={async () => {
                            const nextActive = !s.active;
                            patchData((prev) => ({
                              ...prev,
                              subscriptions: prev.subscriptions.map((sub) =>
                                sub.id === s.id
                                  ? { ...sub, active: nextActive }
                                  : sub
                              ),
                            }));
                            try {
                              const res = await fetch(`/api/subscriptions/${s.id}`, {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ active: nextActive }),
                              });
                              if (!res.ok) throw new Error("Failed");
                            } catch {
                              patchData((prev) => ({
                                ...prev,
                                subscriptions: prev.subscriptions.map((sub) =>
                                  sub.id === s.id
                                    ? { ...sub, active: s.active }
                                    : sub
                                ),
                              }));
                            }
                          }}
                          className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:opacity-85"
                        >
                          {s.active ? "Pausar" : "Ativar"}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditBill(s)}
                          aria-label={`Editar conta ${s.name}`}
                          className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                        >
                          <Pencil aria-hidden={true} className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteWithUndo({ type: "subscription", item: s })
                          }
                          aria-label={`Excluir conta ${s.name}`}
                          className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                        >
                          <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {isBudget && s.active && (
                      <div className="space-y-1">
                        <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className={`h-full rounded-full transition-all ${
                              overBudget
                                ? "bg-[var(--clay-ink)]"
                                : "bg-[var(--accent)]"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] tabular-nums text-[var(--ink-secondary)]">
                          <span>
                            {overBudget
                              ? `Ultrapassou a estimativa em ${formatBRL(spent - s.amount)}`
                              : spent >= s.amount
                                ? "Estimativa do mês completa"
                                : `Restam ${formatBRL(s.amount - spent)} da estimativa em ${MONTH_SHORT[selectedMonth]}`}
                          </span>
                          <span className="font-semibold">{pct}%</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SUBTAB 4: CARTÕES & PRÓXIMAS FATURAS */}
        {subTab === "cards" && (
          <div className="ciro-reveal ciro-reveal-5">
            <CreditCardsPanel
              cards={scopedCards}
              invoices={cardInvoices}
              items={data?.cardInvoiceItems ?? []}
              selectedMonthKey={selectedMonthKey}
              onRefresh={refresh}
            />
          </div>
        )}

        {/* SUBTAB 5: METAS & RESERVA */}
        {subTab === "goals" && (
          <div className="ciro-reveal ciro-reveal-5 space-y-4">
            <CollapsibleCreatePanel
              open={createGoalOpen}
              onOpen={() => setCreateGoalOpen(true)}
              onClose={() => setCreateGoalOpen(false)}
              buttonLabel="Nova meta"
              title="Nova Meta de Economia / Reserva"
            >
              <form onSubmit={handleCreateGoal} className="space-y-3">
                <div className="grid items-end gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="goal-name"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Nome da meta
                    </label>
                    <input
                      id="goal-name"
                      type="text"
                      required
                      placeholder="Ex.: Reserva"
                      value={goalName}
                      onChange={(e) => setGoalName(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="goal-target"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Valor alvo (R$)
                    </label>
                    <input
                      id="goal-target"
                      type="number"
                      step="0.01"
                      required
                      placeholder="0,00"
                      value={goalTarget}
                      onChange={(e) => setGoalTarget(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="goal-current"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Já guardado (R$)
                    </label>
                    <input
                      id="goal-current"
                      type="number"
                      step="0.01"
                      placeholder="0,00"
                      value={goalCurrent}
                      onChange={(e) => setGoalCurrent(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="goal-deadline"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Prazo (opcional)
                    </label>
                    <input
                      id="goal-deadline"
                      type="date"
                      value={goalDeadline}
                      onChange={(e) => setGoalDeadline(e.target.value)}
                      className="block min-h-[40px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                    />
                  </div>

                  <div className="flex min-w-0 flex-col gap-1">
                    <label
                      htmlFor="goal-scope"
                      className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Escopo
                    </label>
                    <select
                      id="goal-scope"
                      value={goalScope}
                      onChange={(e) => setGoalScope(e.target.value as FinanceScope)}
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                    >
                      <option value="personal">Pessoal</option>
                      <option value="business">Negócio</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    className="min-h-[40px] w-full rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                  >
                    Criar Meta
                  </button>
                </div>
                <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                  Ex.: Reserva de emergência, viagem de férias ou trocar de notebook.
                </p>
              </form>
            </CollapsibleCreatePanel>

            <div className="grid gap-4 lg:grid-cols-2">
              {scopedGoals.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)] lg:col-span-2">
                  Nenhuma meta cadastrada ainda. Crie sua primeira meta acima e
                  defina um prazo para acompanhar quanto guardar por dia, mês e ano.
                </div>
              ) : (
                scopedGoals.map((g) => {
                  const pace = computeGoalPace(
                    g.currentAmount,
                    g.targetAmount,
                    g.deadline,
                    todayDateKey
                  );
                  const draftValue = goalBalanceDrafts[g.id] ?? "";
                  const isBusy = goalSavingId === g.id;
                  const note = goalActionNote[g.id];

                  return (
                    <div
                      key={g.id}
                      className="flex flex-col justify-between gap-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--sage-bg)] text-[var(--sage-ink)]">
                              <Target aria-hidden={true} className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="font-semibold text-[var(--ink-primary)]">
                                {g.name}
                              </div>
                              <div className="text-xs text-[var(--ink-secondary)]">
                                {g.deadline
                                  ? `Prazo: ${formatDeadlineBR(g.deadline)}`
                                  : "Sem prazo definido"}
                                {" · "}
                                {g.scope === "business" ? "Negócio" : "Pessoal"}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditGoal(g)}
                              aria-label={`Editar meta ${g.name}`}
                              className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                            >
                              <Pencil aria-hidden={true} className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void deleteWithUndo({
                                  type: "savings_goal",
                                  item: g,
                                })
                              }
                              aria-label={`Excluir meta ${g.name}`}
                              className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                            >
                              <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-3.5 flex items-baseline justify-between gap-2 text-xs tabular-nums">
                          <span className="font-editorial text-lg font-semibold text-[var(--ink-primary)]">
                            {formatBRL(g.currentAmount)}
                            <span className="ml-1 font-sans text-[11px] font-medium text-[var(--ink-secondary)]">
                              guardados
                            </span>
                          </span>
                          <span className="font-medium text-[var(--ink-secondary)]">
                            Alvo: {formatBRL(g.targetAmount)}
                          </span>
                        </div>

                        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className="h-full rounded-full bg-[var(--sage-ink)] transition-all"
                            style={{ width: `${pace.pct}%` }}
                          />
                        </div>

                        <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums">
                          <span className="font-semibold text-[var(--sage-ink)]">
                            {pace.pct}% concluído
                          </span>
                          <span className="text-[var(--ink-secondary)]">
                            {pace.status === "completed"
                              ? pace.surplus > 0
                                ? `+${formatBRL(pace.surplus)} acima da meta`
                                : "Meta atingida!"
                              : `Faltam ${formatBRL(pace.remaining)}`}
                          </span>
                        </div>

                        {/* Cálculo de ritmo para atingir a meta (Dia / Mês / Ano) */}
                        {pace.status === "active" && (
                          <div className="mt-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                              <span className="font-semibold text-[var(--ink-primary)]">
                                Quanto guardar para bater no prazo
                              </span>
                              <span className="tabular-nums text-[var(--ink-muted)]">
                                {pace.horizonLabel}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-center">
                              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-2">
                                <div className="text-[10px] font-medium text-[var(--ink-muted)]">
                                  Por dia
                                </div>
                                <div className="mt-0.5 text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                                  {formatBRL(pace.perDay)}
                                </div>
                              </div>
                              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-2">
                                <div className="text-[10px] font-medium text-[var(--ink-muted)]">
                                  {pace.lessThanMonth ? "Neste mês" : "Por mês"}
                                </div>
                                <div className="mt-0.5 text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                                  {formatBRL(pace.perMonth)}
                                </div>
                              </div>
                              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-2">
                                <div className="text-[10px] font-medium text-[var(--ink-muted)]">
                                  {pace.lessThanYear ? "Neste ano" : "Por ano"}
                                </div>
                                <div className="mt-0.5 text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                                  {formatBRL(pace.perYear)}
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {pace.status === "no_deadline" && (
                          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-[11px] text-[var(--ink-secondary)]">
                            <span>
                              Defina um prazo para calcular quanto guardar por dia,
                              mês e ano.
                            </span>
                            <button
                              type="button"
                              onClick={() => startEditGoal(g)}
                              className="font-semibold text-[var(--accent)] hover:underline"
                            >
                              Definir prazo
                            </button>
                          </div>
                        )}

                        {pace.status === "overdue" && (
                          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3 py-2.5 text-[11px] text-[var(--clay-ink)]">
                            <span>
                              {pace.overdueDays === 0
                                ? "O prazo vence hoje."
                                : `Prazo venceu há ${pace.overdueDays} ${pace.overdueDays === 1 ? "dia" : "dias"}.`}{" "}
                              Restam {formatBRL(pace.remaining)}.
                            </span>
                            <button
                              type="button"
                              onClick={() => startEditGoal(g)}
                              className="font-semibold underline"
                            >
                              Ajustar prazo
                            </button>
                          </div>
                        )}

                        {pace.status === "completed" && (
                          <div className="mt-3.5 rounded-xl border border-[var(--sage-border)] bg-[var(--sage-bg)] px-3 py-2 text-xs font-semibold text-[var(--sage-ink)]">
                            Meta alcançada! Você já guardou o valor planejado.
                          </div>
                        )}
                      </div>

                      {/* Edição livre de saldo (sem valores predefinidos) */}
                      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Valor para movimentar ou definir saldo de ${g.name}`}
                            placeholder="Valor livre (ex.: 250,00)"
                            value={draftValue}
                            onChange={(e) =>
                              setGoalBalanceDrafts((prev) => ({
                                ...prev,
                                [g.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void handleGoalBalanceAction(g, "add");
                              }
                            }}
                            className="min-h-[38px] min-w-[140px] flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleGoalBalanceAction(g, "add")}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--sage-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--sage-ink)] transition hover:opacity-85 disabled:opacity-45"
                            >
                              <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                              <span>Adicionar</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleGoalBalanceAction(g, "subtract")
                              }
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--clay-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--clay-ink)] transition hover:opacity-85 disabled:opacity-45"
                            >
                              <Minus aria-hidden={true} className="h-3.5 w-3.5" />
                              <span>Retirar</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleGoalBalanceAction(g, "set")}
                              title="Substitui o saldo atual pelo valor digitado"
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] disabled:opacity-45"
                            >
                              <span>Definir saldo</span>
                            </button>
                          </div>
                        </div>
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--ink-secondary)]">
                          <input
                            type="checkbox"
                            checked={goalRecordTx[g.id] ?? true}
                            onChange={(e) =>
                              setGoalRecordTx((prev) => ({
                                ...prev,
                                [g.id]: e.target.checked,
                              }))
                            }
                            className="h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                          />
                          <span>Registrar no saldo do mês</span>
                        </label>
                        {note ? (
                          <p className="text-[11px] font-medium text-[var(--clay-ink)]">
                            {note}
                          </p>
                        ) : (
                          <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                            Adicionar e Retirar registram no extrato quando marcado; Definir saldo faz apenas ajuste manual.
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Sugestões compartilhadas de categoria para criação e edição */}
      <datalist id="tx-category-suggestions">
        <option value="Alimentação" />
        <option value="Mercado" />
        <option value="Transporte" />
        <option value="Moradia" />
        <option value="Saúde" />
        <option value="Lazer" />
        <option value="Software" />
        <option value="Serviços" />
        <option value="Salário" />
        <option value="Outros" />
      </datalist>

      {/* Modal de Edição: Renda Fixa Mensal */}
      <EditorModal
        open={editingIncome}
        title="Renda Fixa Mensal"
        subtitle="Configure seu salário ou pró-labore mensal pessoal e do negócio."
        onClose={() => setEditingIncome(false)}
        onSubmit={handleSaveIncome}
        saving={savingIncome}
        error={incomeError}
        submitLabel="Salvar renda fixa"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-income-personal"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Renda Pessoal / mês (R$)
            </label>
            <input
              id="edit-income-personal"
              type="number"
              step="0.01"
              placeholder="0,00"
              value={incomePersonalDraft}
              onChange={(e) => setIncomePersonalDraft(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-income-business"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Renda Negócio / mês (R$)
            </label>
            <input
              id="edit-income-business"
              type="number"
              step="0.01"
              placeholder="0,00"
              value={incomeBusinessDraft}
              onChange={(e) => setIncomeBusinessDraft(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>
        </div>
      </EditorModal>

      {/* Modal de Edição: Lançamento */}
      <EditorModal
        open={Boolean(editingTx)}
        title="Editar Lançamento"
        subtitle={editingTx ? `Ajuste os dados de "${editingTx.description}".` : undefined}
        onClose={() => setEditingTx(null)}
        onSubmit={handleUpdateTx}
        onDelete={
          editingTx
            ? async () => {
                const target = editingTx;
                setEditingTx(null);
                await deleteWithUndo({ type: "transaction", item: target });
              }
            : undefined
        }
        saving={savingEditTx}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-tx-type"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Tipo
            </label>
            <select
              id="edit-tx-type"
              value={editTxKind}
              onChange={(e) => {
                const nextKind = e.target.value as TxFormKind;
                setEditTxKind(nextKind);
                if (nextKind === "goal_deposit" || nextKind === "goal_withdraw") {
                  setEditTxSubscriptionId("");
                  setEditTxCategory("Metas");
                  const availableGoals = data?.savingsGoals ?? [];
                  const chosen =
                    availableGoals.find((g) => g.id === editTxSavingsGoalId) ??
                    availableGoals[0];
                  if (chosen) {
                    setEditTxSavingsGoalId(chosen.id);
                    setEditTxScope(chosen.scope);
                    setEditTxDesc(
                      nextKind === "goal_deposit"
                        ? `Depósito em ${chosen.name}`
                        : `Resgate de ${chosen.name}`
                    );
                  }
                } else {
                  setEditTxSavingsGoalId("");
                  if (nextKind === "income") setEditTxSubscriptionId("");
                  if (editTxCategory === "Metas") {
                    setEditTxCategory(nextKind === "income" ? "Salário" : "Alimentação");
                  }
                  if (
                    editTxDesc.startsWith("Depósito em ") ||
                    editTxDesc.startsWith("Resgate de ")
                  ) {
                    setEditTxDesc("");
                  }
                }
              }}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              <option value="expense">Despesa</option>
              <option value="income">Receita</option>
              <option value="goal_deposit">Depósito em meta</option>
              <option value="goal_withdraw">Resgate de meta</option>
            </select>
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-tx-scope"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Escopo
            </label>
            <select
              id="edit-tx-scope"
              value={editTxScope}
              onChange={(e) => setEditTxScope(e.target.value as FinanceScope)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              <option value="personal">Pessoal</option>
              <option value="business">Negócio</option>
            </select>
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-tx-amount"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Valor (R$)
            </label>
            <input
              id="edit-tx-amount"
              type="number"
              step="0.01"
              required
              placeholder="0,00"
              value={editTxAmount}
              onChange={(e) => setEditTxAmount(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-tx-date"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Data
            </label>
            <input
              id="edit-tx-date"
              type="date"
              value={editTxDate}
              onChange={(e) => setEditTxDate(e.target.value)}
              className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-tx-category"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Categoria
            </label>
            <input
              id="edit-tx-category"
              type="text"
              list="tx-category-suggestions"
              placeholder="Ex.: Alimentação"
              value={editTxCategory}
              onChange={(e) => setEditTxCategory(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-tx-desc"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Descrição
            </label>
            <input
              id="edit-tx-desc"
              type="text"
              required
              placeholder="Ex.: Almoço"
              value={editTxDesc}
              onChange={(e) => setEditTxDesc(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>
        </div>

        {(editTxKind === "goal_deposit" || editTxKind === "goal_withdraw") && (
          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-tx-goal-link"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Meta vinculada
            </label>
            <select
              id="edit-tx-goal-link"
              required
              value={editTxSavingsGoalId}
              onChange={(e) => {
                const nextId = e.target.value;
                setEditTxSavingsGoalId(nextId);
                const chosen = (data?.savingsGoals ?? []).find(
                  (g) => g.id === nextId
                );
                if (chosen) {
                  setEditTxScope(chosen.scope);
                  setEditTxCategory("Metas");
                  setEditTxDesc(
                    editTxKind === "goal_deposit"
                      ? `Depósito em ${chosen.name}`
                      : `Resgate de ${chosen.name}`
                  );
                }
              }}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              <option value="">Selecione uma meta</option>
              {(data?.savingsGoals ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({formatBRL(g.currentAmount)} /{" "}
                  {formatBRL(g.targetAmount)})
                </option>
              ))}
            </select>
          </div>
        )}

        {editTxKind === "expense" && (data?.subscriptions ?? []).some((b) => b.active) && (
          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-tx-bill-link"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Abater de uma conta / estimativa mensal (opcional)
            </label>
            <select
              id="edit-tx-bill-link"
              value={editTxSubscriptionId}
              onChange={(e) => setEditTxSubscriptionId(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              <option value="">Nenhuma (gasto avulso)</option>
              {[...(data?.subscriptions ?? [])]
                .filter((b) => b.active)
                .sort(
                  (a, b) =>
                    (a.kind === "budget" ? 0 : 1) - (b.kind === "budget" ? 0 : 1)
                )
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.kind === "budget" ? "Estimativa" : "Conta fixa"}: {b.name} (
                    {formatBRL(b.amount)})
                  </option>
                ))}
            </select>
          </div>
        )}
      </EditorModal>

      {/* Modal de Edição: Conta Fixa / Estimativa Mensal */}
      <EditorModal
        open={Boolean(editingBill)}
        title={editBillKind === "budget" ? "Editar Estimativa Mensal" : "Editar Conta Fixa"}
        subtitle={editingBill ? `Alterando "${editingBill.name}".` : undefined}
        onClose={() => setEditingBill(null)}
        onSubmit={handleUpdateBill}
        onDelete={
          editingBill
            ? async () => {
                const target = editingBill;
                setEditingBill(null);
                await deleteWithUndo({ type: "subscription", item: target });
              }
            : undefined
        }
        saving={savingEditBill}
        headerExtra={
          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setEditBillKind("fixed")}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                editBillKind === "fixed"
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Conta Fixa
            </button>
            <button
              type="button"
              onClick={() => setEditBillKind("budget")}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                editBillKind === "budget"
                  ? "bg-[var(--honey-bg)] text-[var(--honey-ink)] shadow-xs"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Estimativa Mensal
            </button>
          </div>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
            <label
              htmlFor="edit-bill-name"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              {editBillKind === "budget" ? "Nome da estimativa" : "Nome da conta"}
            </label>
            <input
              id="edit-bill-name"
              type="text"
              required
              placeholder={editBillKind === "budget" ? "Ex.: Moto" : "Ex.: Aluguel"}
              value={editBillName}
              onChange={(e) => setEditBillName(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-bill-amount"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              {editBillKind === "budget" ? "Estimativa (R$)" : "Valor (R$)"}
            </label>
            <input
              id="edit-bill-amount"
              type="number"
              step="0.01"
              required
              placeholder="0,00"
              value={editBillAmount}
              onChange={(e) => setEditBillAmount(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          {editBillKind === "fixed" && (
            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="edit-bill-day"
                className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
              >
                Dia vencimento
              </label>
              <input
                id="edit-bill-day"
                type="number"
                min={1}
                max={31}
                required
                placeholder="1 a 31"
                value={editBillDay}
                onChange={(e) => setEditBillDay(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
              />
            </div>
          )}

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-bill-category"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Categoria
            </label>
            <input
              id="edit-bill-category"
              type="text"
              list="tx-category-suggestions"
              placeholder={editBillKind === "budget" ? "Ex.: Transporte" : "Ex.: Moradia"}
              value={editBillCategory}
              onChange={(e) => setEditBillCategory(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-bill-cycle"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Ciclo
            </label>
            <select
              id="edit-bill-cycle"
              value={editBillCycle}
              onChange={(e) =>
                setEditBillCycle(e.target.value as "monthly" | "yearly")
              }
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              <option value="monthly">Mensal</option>
              <option value="yearly">Anual</option>
            </select>
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-bill-scope"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Escopo
            </label>
            <select
              id="edit-bill-scope"
              value={editBillScope}
              onChange={(e) => setEditBillScope(e.target.value as FinanceScope)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              <option value="personal">Pessoal</option>
              <option value="business">Negócio</option>
            </select>
          </div>
        </div>
      </EditorModal>

      {/* Modal de Edição: Meta de Economia */}
      <EditorModal
        open={Boolean(editingGoal)}
        title="Editar Meta de Economia"
        subtitle={editingGoal ? `Ajuste valores e prazo de "${editingGoal.name}".` : undefined}
        onClose={() => setEditingGoal(null)}
        onSubmit={handleUpdateGoal}
        onDelete={
          editingGoal
            ? async () => {
                const target = editingGoal;
                setEditingGoal(null);
                await deleteWithUndo({ type: "savings_goal", item: target });
              }
            : undefined
        }
        saving={savingEditGoal}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
            <label
              htmlFor="edit-goal-name"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Nome da meta
            </label>
            <input
              id="edit-goal-name"
              type="text"
              required
              placeholder="Ex.: Reserva"
              value={editGoalName}
              onChange={(e) => setEditGoalName(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-goal-target"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Valor alvo (R$)
            </label>
            <input
              id="edit-goal-target"
              type="number"
              step="0.01"
              required
              placeholder="0,00"
              value={editGoalTarget}
              onChange={(e) => setEditGoalTarget(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-goal-current"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Já guardado (R$)
            </label>
            <input
              id="edit-goal-current"
              type="number"
              step="0.01"
              placeholder="0,00"
              value={editGoalCurrent}
              onChange={(e) => setEditGoalCurrent(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-goal-deadline"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Prazo (opcional)
            </label>
            <input
              id="edit-goal-deadline"
              type="date"
              value={editGoalDeadline}
              onChange={(e) => setEditGoalDeadline(e.target.value)}
              className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-goal-scope"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Escopo
            </label>
            <select
              id="edit-goal-scope"
              value={editGoalScope}
              onChange={(e) => setEditGoalScope(e.target.value as FinanceScope)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              <option value="personal">Pessoal</option>
              <option value="business">Negócio</option>
            </select>
          </div>
        </div>
      </EditorModal>
    </div>
  );
}
