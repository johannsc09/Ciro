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

  // Renda fixa mensal editável
  const [editingIncome, setEditingIncome] = useState(false);
  const [incomePersonalDraft, setIncomePersonalDraft] = useState("");
  const [incomeBusinessDraft, setIncomeBusinessDraft] = useState("");
  const [incomeError, setIncomeError] = useState<string | null>(null);

  // Lançamentos form & edit
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txType, setTxType] = useState<TransactionType>("expense");
  const [txScope, setTxScope] = useState<FinanceScope>("personal");
  const [txAmount, setTxAmount] = useState("");
  const [txCategory, setTxCategory] = useState("Alimentação");
  const [txDesc, setTxDesc] = useState("");
  const [txSubscriptionId, setTxSubscriptionId] = useState("");
  const [txDate, setTxDate] = useState(todayDateKey);
  const [txSearch, setTxSearch] = useState("");
  const [txTypeFilter, setTxTypeFilter] = useState<"all" | TransactionType>("all");

  // Contas Fixas / Estimativas Mensais form & edit
  const [editingBill, setEditingBill] = useState<Subscription | null>(null);
  const [billKind, setBillKind] = useState<SubscriptionKind>("fixed");
  const [billName, setBillName] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [billDay, setBillDay] = useState("10");
  const [billCategory, setBillCategory] = useState("Moradia");
  const [billCycle, setBillCycle] = useState<"monthly" | "yearly">("monthly");
  const [billScope, setBillScope] = useState<FinanceScope>("personal");

  // Metas form & edit
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalName, setGoalName] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalCurrent, setGoalCurrent] = useState("");
  const [goalDeadline, setGoalDeadline] = useState("");
  const [goalScope, setGoalScope] = useState<FinanceScope>("personal");
  const [goalBalanceDrafts, setGoalBalanceDrafts] = useState<Record<string, string>>({});
  const [goalSavingId, setGoalSavingId] = useState<string | null>(null);
  const [goalActionNote, setGoalActionNote] = useState<Record<string, string>>({});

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
      const payload =
        mode === "set"
          ? { currentAmount: parsed }
          : { addAmount: mode === "add" ? parsed : -parsed };
      const res = await fetch(`/api/goals/${goal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error("Erro ao atualizar saldo");
      }
      setGoalBalanceDrafts((prev) => ({ ...prev, [goal.id]: "" }));
      await refresh();
    } catch {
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

    const unlinkedPeriodExpense = periodTransactions
      .filter(
        (t) =>
          t.type === "expense" &&
          (!t.subscriptionId || !activeBillIdSet.has(t.subscriptionId))
      )
      .reduce((s, t) => s + t.amount, 0);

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
    const cardsMonthTotal = cardInvoices
      .filter(
        (inv) =>
          inv.monthKey === selectedMonthKey && scopedCardIds.has(inv.cardId)
      )
      .reduce((sum, inv) => sum + inv.amount, 0);

    const periodFixedIncome =
      periodMode === "yearly"
        ? fixedMonthlyIncome * 12
        : periodMode === "monthly"
          ? fixedMonthlyIncome
          : 0;
    const periodCards = periodMode === "monthly" ? cardsMonthTotal : 0;

    const totalInflow = txIncome + periodFixedIncome;
    // No modo mensal: lançamentos avulsos + max(planejado, gasto) das contas/estimativas + cartões (sem contar em dobro!)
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
      unlinkedPeriodExpense,
      billsMonthlyTotal,
      billsMonthlyEffective,
      billsPaidCount,
      activeBillsCount: activeBills.length,
      billsPendingAmount,
      cardsMonthTotal,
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

  // Categorias (Donut)
  const categorySlices = useMemo<CategorySlice[]>(() => {
    const map = new Map<string, number>();
    for (const t of periodTransactions) {
      if (t.type !== "expense") continue;
      map.set(t.category, (map.get(t.category) ?? 0) + t.amount);
    }
    const total = Array.from(map.values()).reduce((s, v) => s + v, 0);
    if (total <= 0) return [];
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([category, amount]) => ({
        category,
        amount,
        pct: Math.max(1, Math.round((amount / total) * 100)),
      }));
  }, [periodTransactions]);

  // Filtro de pesquisa da lista de lançamentos
  const filteredTransactions = useMemo(() => {
    return periodTransactions.filter((t) => {
      if (txTypeFilter !== "all" && t.type !== txTypeFilter) return false;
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
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        monthlyIncomePersonal: Number(incomePersonalDraft.replace(",", ".")) || 0,
        monthlyIncomeBusiness: Number(incomeBusinessDraft.replace(",", ".")) || 0,
      }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setIncomeError(
        j.error || "Rode migration_etapa3_finances.sql no Supabase para salvar renda fixa."
      );
      return;
    }
    setEditingIncome(false);
    await refresh();
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(txAmount.replace(",", "."));
    if (!amount || !txDesc.trim()) return;
    const occurredAt = `${txDate}T12:00:00-03:00`;
    const linkedSubId =
      txType === "expense" && txSubscriptionId ? txSubscriptionId : null;

    if (editingTx) {
      await fetch(`/api/transactions/${editingTx.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: txScope,
          type: txType,
          amount,
          category: txCategory.trim() || "Outros",
          description: txDesc.trim(),
          subscriptionId: linkedSubId,
          occurredAt,
        }),
      });
      setEditingTx(null);
    } else {
      await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: txScope,
          type: txType,
          amount,
          category: txCategory.trim() || "Outros",
          description: txDesc.trim(),
          subscriptionId: linkedSubId,
          occurredAt,
        }),
      });
    }
    setTxAmount("");
    setTxDesc("");
    setTxSubscriptionId("");
    await refresh();
  };

  const startEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    setTxType(tx.type);
    setTxScope(tx.scope);
    setTxAmount(String(tx.amount));
    setTxCategory(tx.category);
    setTxDesc(tx.description);
    setTxSubscriptionId(tx.subscriptionId ?? "");
    setTxDate(toDateKeyBR(tx.occurredAt));
    setSubTab("tx");
  };

  const startLogExpenseForBill = (bill: Subscription) => {
    setEditingTx(null);
    setTxType("expense");
    setTxScope(bill.scope);
    setTxCategory(bill.category);
    setTxDesc("");
    setTxAmount("");
    setTxSubscriptionId(bill.id);
    setTxDate(todayDateKey);
    setSubTab("tx");
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(billAmount.replace(",", "."));
    if (!amount || !billName.trim()) return;

    const payload = {
      scope: billScope,
      kind: billKind,
      name: billName.trim(),
      amount,
      billingDay:
        billKind === "budget"
          ? 1
          : Math.min(31, Math.max(1, Number(billDay) || 1)),
      billingCycle: billCycle,
      category:
        billCategory.trim() || (billKind === "budget" ? "Estimativa" : "Fixas"),
    };

    if (editingBill) {
      await fetch(`/api/subscriptions/${editingBill.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setEditingBill(null);
    } else {
      await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    }
    setBillName("");
    setBillAmount("");
    await refresh();
  };

  const startEditBill = (b: Subscription) => {
    setEditingBill(b);
    setBillKind(b.kind === "budget" ? "budget" : "fixed");
    setBillName(b.name);
    setBillAmount(String(b.amount));
    setBillDay(String(b.billingDay));
    setBillCategory(b.category);
    setBillCycle(b.billingCycle);
    setBillScope(b.scope);
    setSubTab("bills");
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAmount = Number(goalTarget.replace(",", "."));
    const currentAmount = Number(goalCurrent.replace(",", ".")) || 0;
    if (!targetAmount || !goalName.trim()) return;

    if (editingGoal) {
      await fetch(`/api/goals/${editingGoal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: goalName.trim(),
          scope: goalScope,
          targetAmount,
          currentAmount,
          deadline: goalDeadline || null,
        }),
      });
      setEditingGoal(null);
    } else {
      await fetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: goalScope,
          name: goalName.trim(),
          targetAmount,
          currentAmount,
          deadline: goalDeadline || null,
        }),
      });
    }
    setGoalName("");
    setGoalTarget("");
    setGoalCurrent("");
    setGoalDeadline("");
    await refresh();
  };

  const startEditGoal = (g: SavingsGoal) => {
    setEditingGoal(g);
    setGoalName(g.name);
    setGoalTarget(String(g.targetAmount));
    setGoalCurrent(String(g.currentAmount));
    setGoalDeadline(g.deadline ?? "");
    setGoalScope(g.scope);
    setSubTab("goals");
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

        {/* Inline Editor de Renda Fixa */}
        {editingIncome && (
          <form
            onSubmit={handleSaveIncome}
            className="space-y-3 rounded-2xl border border-[var(--accent)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-elevated)]"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--ink-primary)]">
                Configurar Renda Fixa Mensal (Salário / Pró-labore)
              </span>
              <button
                type="button"
                onClick={() => setEditingIncome(false)}
                aria-label="Fechar editor de renda fixa"
                className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                <X aria-hidden={true} className="h-4 w-4" />
              </button>
            </div>
            {incomeError && (
              <div
                role="alert"
                className="rounded-lg border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3 py-1.5 text-xs font-medium text-[var(--clay-ink)]"
              >
                {incomeError}
              </div>
            )}
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Renda Pessoal / mês (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={incomePersonalDraft}
                  onChange={(e) => setIncomePersonalDraft(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Renda Negócio / mês (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={incomeBusinessDraft}
                  onChange={(e) => setIncomeBusinessDraft(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="min-h-[40px] w-full rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  Salvar Renda Fixa
                </button>
              </div>
            </div>
          </form>
        )}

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
              Lançamentos: {formatBRL(stats.txIncome)}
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
              Variáveis: {formatBRL(stats.txExpense)}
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
                totalExpense={stats.txExpense}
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
            <form
              onSubmit={handleSaveTx}
              className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--ink-primary)]">
                  {editingTx
                    ? `Editando lançamento: ${editingTx.description}`
                    : "Novo Lançamento"}
                </span>
                {editingTx && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTx(null);
                      setTxDesc("");
                      setTxAmount("");
                      setTxSubscriptionId("");
                    }}
                    className="inline-flex items-center gap-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    <X aria-hidden={true} className="h-3.5 w-3.5" />
                    Cancelar edição
                  </button>
                )}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-7">
                <select
                  value={txType}
                  onChange={(e) => {
                    const nextType = e.target.value as TransactionType;
                    setTxType(nextType);
                    if (nextType === "income") setTxSubscriptionId("");
                  }}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                >
                  <option value="expense">Despesa</option>
                  <option value="income">Receita</option>
                </select>
                <select
                  value={txScope}
                  onChange={(e) => setTxScope(e.target.value as FinanceScope)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                >
                  <option value="personal">Pessoal</option>
                  <option value="business">Negócio</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Valor (R$)"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                />
                <input
                  type="text"
                  aria-label="Categoria"
                  placeholder="Ex.: Mercado"
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                />
                <input
                  type="text"
                  required
                  aria-label="Descrição"
                  placeholder="Ex.: Almoço"
                  value={txDesc}
                  onChange={(e) => setTxDesc(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                />
                <input
                  type="date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                />
                <button
                  type="submit"
                  className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  {editingTx ? (
                    <Check aria-hidden={true} className="h-3.5 w-3.5" />
                  ) : (
                    <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                  )}
                  <span>{editingTx ? "Salvar" : "Adicionar"}</span>
                </button>
              </div>

              {txType === "expense" &&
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
                        if (chosen && !editingTx) {
                          setTxScope(chosen.scope);
                          if (chosen.category) setTxCategory(chosen.category);
                        }
                      }}
                      className="min-h-[34px] min-w-[200px] flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--ink-primary)] sm:max-w-sm"
                    >
                      <option value="">Nenhuma (gasto avulso)</option>
                      {[...scopedBills]
                        .filter((b) => b.active)
                        .sort((a, b) =>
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
            <form
              onSubmit={handleSaveBill}
              className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--ink-primary)]">
                  {editingBill
                    ? `Editando: ${editingBill.name}`
                    : "Nova Conta Mensal ou Estimativa"}
                </span>
                <div className="flex items-center gap-2">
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
                  {editingBill && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBill(null);
                        setBillName("");
                        setBillAmount("");
                      }}
                      className="inline-flex items-center gap-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    >
                      <X aria-hidden={true} className="h-3.5 w-3.5" />
                      Cancelar
                    </button>
                  )}
                </div>
              </div>

              <div
                className={`grid gap-2.5 sm:grid-cols-3 ${
                  billKind === "budget" ? "lg:grid-cols-6" : "lg:grid-cols-7"
                }`}
              >
                <input
                  type="text"
                  required
                  aria-label={
                    billKind === "budget"
                      ? "Nome da estimativa mensal"
                      : "Nome da conta fixa"
                  }
                  placeholder={
                    billKind === "budget" ? "Ex.: Moto" : "Ex.: Aluguel"
                  }
                  value={billName}
                  onChange={(e) => setBillName(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                />
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder={
                    billKind === "budget" ? "Estimativa (R$)" : "Valor (R$)"
                  }
                  value={billAmount}
                  onChange={(e) => setBillAmount(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                />
                {billKind === "fixed" && (
                  <input
                    type="number"
                    min={1}
                    max={31}
                    required
                    placeholder="Dia (1 a 31)"
                    title="Dia específico do mês em que a conta vence"
                    value={billDay}
                    onChange={(e) => setBillDay(e.target.value)}
                    className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                  />
                )}
                <input
                  type="text"
                  aria-label="Categoria da conta"
                  placeholder={
                    billKind === "budget" ? "Ex.: Transporte" : "Ex.: Moradia"
                  }
                  value={billCategory}
                  onChange={(e) => setBillCategory(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                />
                <select
                  value={billCycle}
                  onChange={(e) =>
                    setBillCycle(e.target.value as "monthly" | "yearly")
                  }
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                >
                  <option value="monthly">Mensal</option>
                  <option value="yearly">Anual</option>
                </select>
                <select
                  value={billScope}
                  onChange={(e) => setBillScope(e.target.value as FinanceScope)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                >
                  <option value="personal">Pessoal</option>
                  <option value="business">Negócio</option>
                </select>
                <button
                  type="submit"
                  className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  {editingBill ? (
                    <Check aria-hidden={true} className="h-3.5 w-3.5" />
                  ) : (
                    <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                  )}
                  <span>{editingBill ? "Salvar" : "Adicionar"}</span>
                </button>
              </div>
              <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                {billKind === "budget"
                  ? "Estimativa Mensal: ideal para gastos picados (ex.: Moto R$ 80/mês, Mercado R$ 600/mês). Cada lançamento vinculado abate daqui sem somar em dobro na projeção."
                  : "Conta Fixa: valor único com dia de vencimento (ex.: Aluguel, luz, internet ou academia)."}
              </p>
            </form>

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
                            await fetch(`/api/subscriptions/${s.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ active: !s.active }),
                            });
                            await refresh();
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
              selectedMonthKey={selectedMonthKey}
              onRefresh={refresh}
            />
          </div>
        )}

        {/* SUBTAB 5: METAS & RESERVA */}
        {subTab === "goals" && (
          <div className="ciro-reveal ciro-reveal-5 space-y-4">
            <form
              onSubmit={handleSaveGoal}
              className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--ink-primary)]">
                  {editingGoal
                    ? `Editando meta: ${editingGoal.name}`
                    : "Nova Meta de Economia / Reserva"}
                </span>
                {editingGoal && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingGoal(null);
                      setGoalName("");
                      setGoalTarget("");
                      setGoalCurrent("");
                      setGoalDeadline("");
                    }}
                    className="inline-flex items-center gap-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    <X aria-hidden={true} className="h-3.5 w-3.5" />
                    Cancelar
                  </button>
                )}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                <input
                  type="text"
                  required
                  aria-label="Nome da meta"
                  placeholder="Ex.: Reserva"
                  value={goalName}
                  onChange={(e) => setGoalName(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                />
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Alvo (R$)"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Guardado (R$)"
                  value={goalCurrent}
                  onChange={(e) => setGoalCurrent(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                />
                <input
                  type="date"
                  value={goalDeadline}
                  onChange={(e) => setGoalDeadline(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                />
                <select
                  value={goalScope}
                  onChange={(e) => setGoalScope(e.target.value as FinanceScope)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                >
                  <option value="personal">Pessoal</option>
                  <option value="business">Negócio</option>
                </select>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  {editingGoal ? "Salvar Meta" : "Nova Meta"}
                </button>
              </div>
              <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                Ex.: Reserva de emergência, viagem de férias ou trocar de notebook.
              </p>
            </form>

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
                        {note ? (
                          <p className="text-[11px] font-medium text-[var(--clay-ink)]">
                            {note}
                          </p>
                        ) : (
                          <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                            Digite qualquer valor para somar, retirar ou substituir
                            o saldo atual.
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
    </div>
  );
}
