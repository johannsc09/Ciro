"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard as CardIcon,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type {
  CardInvoice,
  CardInvoiceItem,
  CreditCard,
  FinanceScope,
} from "@/types/domain";
import { useTony } from "@/context/TonyContext";
import { CollapsibleCreatePanel } from "@/components/ui/CollapsibleCreatePanel";
import { EditorModal } from "@/components/ui/EditorModal";
import {
  addMonthsToKey,
  calculateInstallmentPlan,
  formatMonthKeyShort,
  getInvoiceStatus,
  type InstallmentInterestMode,
} from "@/lib/finances/card-math";

function formatBRL(v: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(v);
}

function todayDateKeyBR(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

function toDateKeyBR(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Date(iso).toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

const CARD_SURFACES: Record<string, string> = {
  violet: "from-[#4F3B78] to-[#2F2347]",
  emerald: "from-[#21593C] to-[#133824]",
  sky: "from-[#24537A] to-[#173650]",
  amber: "from-[#9A4A24] to-[#632D14]",
  zinc: "from-[#3B352E] to-[#1F1B16]",
};

function buildFourMonths(
  baseMonthKey: string,
  offset: number
): Array<{ key: string; label: string }> {
  return Array.from({ length: 4 }, (_, idx) => {
    const key = addMonthsToKey(baseMonthKey, offset + idx);
    return { key, label: formatMonthKeyShort(key) };
  });
}

function buildMonthOptions(centerMonthKey: string): Array<{ key: string; label: string }> {
  return Array.from({ length: 19 }, (_, idx) => {
    const key = addMonthsToKey(centerMonthKey, idx - 6);
    return { key, label: formatMonthKeyShort(key) };
  });
}

const STATUS_STYLES = {
  paid: {
    label: "Paga",
    className: "bg-[var(--sage-bg)] text-[var(--sage-ink)]",
  },
  partial: {
    label: "Parcial",
    className: "bg-[var(--accent-soft)] text-[var(--accent)]",
  },
  closed: {
    label: "Fechada",
    className: "bg-[var(--clay-bg)] text-[var(--clay-ink)]",
  },
  open: {
    label: "Aberta",
    className: "bg-[var(--honey-bg)] text-[var(--honey-ink)]",
  },
  empty: {
    label: "",
    className: "",
  },
} as const;

export function CreditCardsPanel({
  cards,
  invoices,
  items,
  selectedMonthKey,
  onRefresh,
}: {
  cards: CreditCard[];
  invoices: CardInvoice[];
  items: CardInvoiceItem[];
  selectedMonthKey: string;
  onRefresh?: () => Promise<void>;
}) {
  const {
    refresh,
    deleteWithUndo,
    saveCreditCardOptimistic,
    saveCardInvoiceOptimistic,
  } = useTony();

  const doRefresh = onRefresh ?? refresh;
  const todayKey = useMemo(() => todayDateKeyBR(), []);

  // Criar cartão (painel expansível isolado)
  const [createCardOpen, setCreateCardOpen] = useState(false);
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("Mastercard");
  const [creditLimit, setCreditLimit] = useState("");
  const [closingDay, setClosingDay] = useState("25");
  const [dueDay, setDueDay] = useState("5");
  const [scope, setScope] = useState<FinanceScope>("personal");
  const [color, setColor] = useState("amber");
  const [error, setError] = useState<string | null>(null);
  const [savingCard, setSavingCard] = useState(false);

  // Editar cartão (modal flutuante isolado)
  const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
  const [editName, setEditName] = useState("");
  const [editBrand, setEditBrand] = useState("Mastercard");
  const [editCreditLimit, setEditCreditLimit] = useState("");
  const [editClosingDay, setEditClosingDay] = useState("25");
  const [editDueDay, setEditDueDay] = useState("5");
  const [editScope, setEditScope] = useState<FinanceScope>("personal");
  const [editColor, setEditColor] = useState("amber");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEditCard, setSavingEditCard] = useState(false);

  // Navegação e fatura selecionada por cartão
  const [monthOffsetByCard, setMonthOffsetByCard] = useState<Record<string, number>>({});
  const [activeMonthByCard, setActiveMonthByCard] = useState<Record<string, string>>({});

  // Ajuste manual inline da fatura selecionada
  const [editingManualKey, setEditingManualKey] = useState<string | null>(null);
  const [manualDraft, setManualDraft] = useState("");

  // Modal: Novo lançamento na fatura
  const [addingItemTarget, setAddingItemTarget] = useState<{
    card: CreditCard;
    monthKey: string;
  } | null>(null);
  const [itemDesc, setItemDesc] = useState("");
  const [itemAmount, setItemAmount] = useState("");
  const [itemCategory, setItemCategory] = useState("Alimentação");
  const [itemDate, setItemDate] = useState(todayKey);
  const [itemMonthKey, setItemMonthKey] = useState(selectedMonthKey);
  const [itemInstallments, setItemInstallments] = useState("1");
  const [itemInterestRate, setItemInterestRate] = useState("0");
  const [itemInterestMode, setItemInterestMode] =
    useState<InstallmentInterestMode>("monthly");
  const [itemError, setItemError] = useState<string | null>(null);
  const [savingItem, setSavingItem] = useState(false);

  // Modal: Editar lançamento da fatura
  const [editingItem, setEditingItem] = useState<CardInvoiceItem | null>(null);
  const [editItemDesc, setEditItemDesc] = useState("");
  const [editItemAmount, setEditItemAmount] = useState("");
  const [editItemCategory, setEditItemCategory] = useState("Alimentação");
  const [editItemDate, setEditItemDate] = useState(todayKey);
  const [editItemMonthKey, setEditItemMonthKey] = useState(selectedMonthKey);
  const [editItemError, setEditItemError] = useState<string | null>(null);
  const [savingEditItem, setSavingEditItem] = useState(false);

  // Modal: Excluir compra parcelada (escolher escopo)
  const [deletingInstallmentItem, setDeletingInstallmentItem] =
    useState<CardInvoiceItem | null>(null);
  const [deletingItemBusy, setDeletingItemBusy] = useState(false);

  // Modal: Pagar fatura
  const [payingTarget, setPayingTarget] = useState<{
    card: CreditCard;
    monthKey: string;
    totalAmount: number;
    paidAmount: number;
  } | null>(null);
  const [payAmountDraft, setPayAmountDraft] = useState("");
  const [payDateDraft, setPayDateDraft] = useState(todayKey);
  const [payRecordTx, setPayRecordTx] = useState(true);
  const [payError, setPayError] = useState<string | null>(null);
  const [savingPay, setSavingPay] = useState(false);

  const installmentPreview = useMemo(() => {
    const principal = Number(itemAmount.replace(",", ".")) || 0;
    const installments = Math.min(24, Math.max(1, Number(itemInstallments) || 1));
    const interestRate = Number(itemInterestRate.replace(",", ".")) || 0;
    if (principal <= 0) return null;
    return calculateInstallmentPlan({
      principalAmount: principal,
      installments,
      interestRate,
      interestMode: itemInterestMode,
    });
  }, [itemAmount, itemInstallments, itemInterestRate, itemInterestMode]);

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCard) return;
    setError(null);
    const limitVal = Number(creditLimit.replace(",", ".")) || 0;
    if (!name.trim()) return;

    const payload = {
      name: name.trim(),
      brand,
      creditLimit: limitVal,
      closingDay: Number(closingDay) || 1,
      dueDay: Number(dueDay) || 10,
      scope,
      color,
    };

    setName("");
    setCreditLimit("");
    setCreateCardOpen(false);
    setSavingCard(true);

    try {
      const result = await saveCreditCardOptimistic(payload, null);
      if (!result.ok) {
        setError(result.error || "Não foi possível salvar o cartão agora.");
      }
    } finally {
      setSavingCard(false);
    }
  };

  const handleUpdateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard || savingEditCard) return;
    setEditError(null);
    const limitVal = Number(editCreditLimit.replace(",", ".")) || 0;
    if (!editName.trim()) return;

    const targetId = editingCard.id;
    const payload = {
      name: editName.trim(),
      brand: editBrand,
      creditLimit: limitVal,
      closingDay: Number(editClosingDay) || 1,
      dueDay: Number(editDueDay) || 10,
      scope: editScope,
      color: editColor,
    };

    setSavingEditCard(true);
    try {
      const result = await saveCreditCardOptimistic(payload, targetId);
      if (!result.ok) {
        setEditError(result.error || "Não foi possível atualizar o cartão agora.");
        return;
      }
      setEditingCard(null);
    } finally {
      setSavingEditCard(false);
    }
  };

  const startEditCard = (card: CreditCard) => {
    if (card.id.startsWith("__opt_card__")) return;
    setEditError(null);
    setEditingCard(card);
    setEditName(card.name);
    setEditBrand(card.brand);
    setEditCreditLimit(String(card.creditLimit));
    setEditClosingDay(String(card.closingDay));
    setEditDueDay(String(card.dueDay));
    setEditScope(card.scope);
    setEditColor(card.color);
  };

  const openAddItemModal = (card: CreditCard, monthKey: string) => {
    if (card.id.startsWith("__opt_card__")) return;
    setItemError(null);
    setItemDesc("");
    setItemAmount("");
    setItemCategory("Alimentação");
    setItemDate(todayKey);
    setItemMonthKey(monthKey);
    setItemInstallments("1");
    setItemInterestRate("0");
    setItemInterestMode("monthly");
    setAddingItemTarget({ card, monthKey });
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingItemTarget || savingItem) return;
    const principal = Number(itemAmount.replace(",", "."));
    if (!principal || principal <= 0 || !itemDesc.trim()) {
      setItemError("Informe descrição e valor maior que zero.");
      return;
    }

    setSavingItem(true);
    setItemError(null);
    try {
      const res = await fetch(`/api/cards/${addingItemTarget.card.id}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: itemDesc.trim(),
          category: itemCategory.trim() || "Outros",
          principalAmount: principal,
          installments: Math.min(24, Math.max(1, Number(itemInstallments) || 1)),
          interestRate: Number(itemInterestRate.replace(",", ".")) || 0,
          interestMode: itemInterestMode,
          firstMonthKey: itemMonthKey,
          purchasedAt: `${itemDate}T12:00:00-03:00`,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Não foi possível lançar na fatura.");
      }
      setActiveMonthByCard((prev) => ({
        ...prev,
        [addingItemTarget.card.id]: itemMonthKey,
      }));
      setAddingItemTarget(null);
      await doRefresh();
    } catch (err) {
      setItemError(
        err instanceof Error ? err.message : "Erro ao lançar na fatura."
      );
    } finally {
      setSavingItem(false);
    }
  };

  const startEditItem = (item: CardInvoiceItem) => {
    setEditItemError(null);
    setEditingItem(item);
    setEditItemDesc(item.description);
    setEditItemAmount(String(item.amount));
    setEditItemCategory(item.category);
    setEditItemDate(toDateKeyBR(item.purchasedAt));
    setEditItemMonthKey(item.monthKey);
  };

  const handleUpdateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || savingEditItem) return;
    const amt = Number(editItemAmount.replace(",", "."));
    if (!amt || amt <= 0 || !editItemDesc.trim()) {
      setEditItemError("Informe descrição e valor maior que zero.");
      return;
    }

    setSavingEditItem(true);
    setEditItemError(null);
    try {
      const res = await fetch(`/api/cards/items/${editingItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: editItemDesc.trim(),
          category: editItemCategory.trim() || "Outros",
          amount: amt,
          purchasedAt: `${editItemDate}T12:00:00-03:00`,
          monthKey: editItemMonthKey,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Não foi possível atualizar.");
      }
      setEditingItem(null);
      await doRefresh();
    } catch (err) {
      setEditItemError(
        err instanceof Error ? err.message : "Erro ao atualizar lançamento."
      );
    } finally {
      setSavingEditItem(false);
    }
  };

  const executeDeleteItem = async (
    item: CardInvoiceItem,
    deleteScope: "single" | "future" | "all"
  ) => {
    setDeletingItemBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/cards/items/${item.id}?scope=${deleteScope}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        throw new Error("Não foi possível excluir o lançamento.");
      }
      setDeletingInstallmentItem(null);
      setEditingItem(null);
      await doRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao excluir lançamento."
      );
    } finally {
      setDeletingItemBusy(false);
    }
  };

  const requestDeleteItem = (item: CardInvoiceItem) => {
    if (item.installmentTotal > 1 && item.installmentGroupId) {
      setEditingItem(null);
      setDeletingInstallmentItem(item);
      return;
    }
    void executeDeleteItem(item, "single");
  };

  const handleSaveManualAmount = async (cardId: string, monthKey: string) => {
    if (cardId.startsWith("__opt_card__")) return;
    setError(null);
    const val = Number(manualDraft.replace(",", ".")) || 0;
    setEditingManualKey(null);
    const result = await saveCardInvoiceOptimistic(cardId, monthKey, {
      manualAmount: val,
    });
    if (!result.ok) {
      setError(result.error || "Não foi possível salvar o ajuste manual.");
    }
  };

  const openPayModal = (
    card: CreditCard,
    monthKey: string,
    totalAmount: number,
    paidAmount: number
  ) => {
    if (card.id.startsWith("__opt_card__")) return;
    const remaining = Math.max(0, Number((totalAmount - paidAmount).toFixed(2)));
    setPayError(null);
    setPayAmountDraft(
      remaining > 0 ? String(remaining) : totalAmount > 0 ? String(totalAmount) : ""
    );
    setPayDateDraft(todayKey);
    setPayRecordTx(true);
    setPayingTarget({ card, monthKey, totalAmount, paidAmount });
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingTarget || savingPay) return;
    const payVal = Number(payAmountDraft.replace(",", "."));
    if (!payVal || payVal <= 0) {
      setPayError("Informe um valor pago maior que zero.");
      return;
    }

    setSavingPay(true);
    setPayError(null);
    try {
      const result = await saveCardInvoiceOptimistic(
        payingTarget.card.id,
        payingTarget.monthKey,
        {
          payAmount: payVal,
          paidAt: `${payDateDraft}T12:00:00-03:00`,
          recordTransaction: payRecordTx,
        }
      );
      if (!result.ok) {
        throw new Error(result.error || "Não foi possível registrar pagamento.");
      }
      setPayingTarget(null);
    } catch (err) {
      setPayError(
        err instanceof Error ? err.message : "Erro ao registrar pagamento."
      );
    } finally {
      setSavingPay(false);
    }
  };

  const handleReopenInvoice = async (cardId: string, monthKey: string) => {
    if (cardId.startsWith("__opt_card__")) return;
    setError(null);
    const result = await saveCardInvoiceOptimistic(cardId, monthKey, {
      paid: false,
    });
    if (!result.ok) {
      setError(result.error || "Não foi possível reabrir a fatura.");
    }
  };

  const payRemainingPreview = useMemo(() => {
    if (!payingTarget) return null;
    const val = Number(payAmountDraft.replace(",", ".")) || 0;
    const remaining = Math.max(
      0,
      Number((payingTarget.totalAmount - payingTarget.paidAmount).toFixed(2))
    );
    return {
      val,
      remaining,
      isPartial: val > 0 && remaining > 0 && val < remaining - 0.005,
    };
  }, [payingTarget, payAmountDraft]);

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-4 py-2.5 text-xs font-medium text-[var(--clay-ink)]"
        >
          {error}
        </div>
      )}

      {/* Botão + Formulário Expansível Novo Cartão */}
      <CollapsibleCreatePanel
        open={createCardOpen}
        onOpen={() => setCreateCardOpen(true)}
        onClose={() => setCreateCardOpen(false)}
        buttonLabel="Novo cartão"
        title="Adicionar Cartão de Crédito"
      >
        <form onSubmit={handleCreateCard} className="space-y-3">
          <div className="grid items-end gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="card-name"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Nome do cartão
              </label>
              <input
                id="card-name"
                type="text"
                required
                placeholder="Ex.: Nubank"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="card-brand"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Bandeira
              </label>
              <select
                id="card-brand"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
              >
                <option value="Mastercard">Mastercard</option>
                <option value="Visa">Visa</option>
                <option value="Elo">Elo</option>
                <option value="Amex">Amex</option>
              </select>
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="card-limit"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Limite (R$)
              </label>
              <input
                id="card-limit"
                type="number"
                step="0.01"
                placeholder="0,00"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="card-closing"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Dia fechamento
              </label>
              <input
                id="card-closing"
                type="number"
                min={1}
                max={31}
                placeholder="1 a 31"
                title="Dia de fechamento da fatura"
                value={closingDay}
                onChange={(e) => setClosingDay(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="card-due"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Dia vencimento
              </label>
              <input
                id="card-due"
                type="number"
                min={1}
                max={31}
                placeholder="1 a 31"
                title="Dia de vencimento da fatura"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="card-scope"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Escopo
              </label>
              <select
                id="card-scope"
                value={scope}
                onChange={(e) => setScope(e.target.value as FinanceScope)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
              >
                <option value="personal">Pessoal</option>
                <option value="business">Negócio</option>
              </select>
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="card-color"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Cor do cartão
              </label>
              <select
                id="card-color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
              >
                <option value="amber">Terracota</option>
                <option value="emerald">Sálvia</option>
                <option value="sky">Azul</option>
                <option value="violet">Ameixa</option>
                <option value="zinc">Carvão</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={savingCard}
              className="flex min-h-[40px] w-full items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <Plus aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Adicionar</span>
            </button>
          </div>
          <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
            Ex.: Cartão Nubank ou Itaú, informe limite e dias de fechamento e vencimento.
          </p>
        </form>
      </CollapsibleCreatePanel>

      {/* Lista de Cartões + Painel Integrado de Fatura */}
      {cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
          Nenhum cartão cadastrado ainda. Adicione um cartão acima para acompanhar limite, compras parceladas e pagamento das faturas.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {cards.map((card) => {
            const isSyncingCard = card.id.startsWith("__opt_card__");
            const activeMonthKey =
              activeMonthByCard[card.id] ?? selectedMonthKey;
            const monthOffset = monthOffsetByCard[card.id] ?? 0;
            const visibleMonths = buildFourMonths(selectedMonthKey, monthOffset);

            const activeInv = invoices.find(
              (inv) =>
                inv.cardId === card.id && inv.monthKey === activeMonthKey
            );
            const activeItems = items.filter(
              (it) => it.cardId === card.id && it.monthKey === activeMonthKey
            );
            const itemsSum = Number(
              activeItems
                .reduce((s, it) => s + Number(it.amount), 0)
                .toFixed(2)
            );
            const manualAmount = Number(
              activeInv?.manualAmount ??
                Math.max(0, (activeInv?.amount ?? 0) - itemsSum)
            );
            const activeTotal = Number(
              (activeInv?.amount ?? Math.max(0, itemsSum + manualAmount)).toFixed(2)
            );
            const activePaidAmount = Number(
              activeInv?.paidAmount ?? (activeInv?.paid ? activeTotal : 0)
            );
            const activeRemaining = Math.max(
              0,
              Number((activeTotal - activePaidAmount).toFixed(2))
            );
            const activeStatus = getInvoiceStatus(
              activeInv ?? {
                amount: activeTotal,
                paid: false,
                paidAmount: 0,
              },
              activeMonthKey,
              card.closingDay,
              todayKey
            );

            // Uso do limite considera a fatura selecionada no mês do cabeçalho
            const headerInv = invoices.find(
              (inv) =>
                inv.cardId === card.id && inv.monthKey === selectedMonthKey
            );
            const headerAmount = headerInv?.amount ?? 0;
            const usedPct =
              card.creditLimit > 0
                ? Math.min(
                    100,
                    Math.round((headerAmount / card.creditLimit) * 100)
                  )
                : 0;

            const manualKey = `${card.id}:${activeMonthKey}`;
            const isEditingManual = editingManualKey === manualKey;

            return (
              <div
                key={card.id}
                className="w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              >
                {/* Visual do Cartão */}
                <div
                  className={`bg-gradient-to-br ${CARD_SURFACES[card.color] ?? CARD_SURFACES.amber} p-5 text-[#FBF8F2]`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <CardIcon aria-hidden={true} className="h-5 w-5 shrink-0" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold">
                          {card.name}
                        </div>
                        <div className="text-xs text-[#FBF8F2]/80">
                          {card.brand} ·{" "}
                          {card.scope === "business" ? "Negócio" : "Pessoal"}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEditCard(card)}
                        aria-label={`Editar cartão ${card.name}`}
                        className="rounded-lg p-1.5 text-[#FBF8F2]/80 hover:bg-black/20 hover:text-white"
                      >
                        <Pencil aria-hidden={true} className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void deleteWithUndo({
                            type: "credit_card",
                            item: card,
                          })
                        }
                        aria-label={`Excluir cartão ${card.name}`}
                        className="rounded-lg p-1.5 text-[#FBF8F2]/80 hover:bg-black/20 hover:text-rose-200"
                      >
                        <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex items-end justify-between gap-2 text-xs">
                    <div>
                      <div className="text-[11px] text-[#FBF8F2]/75">
                        Fatura {formatMonthKeyShort(selectedMonthKey)}
                      </div>
                      <div className="font-editorial text-xl font-semibold tabular-nums">
                        {formatBRL(headerAmount)}
                      </div>
                    </div>
                    <div className="text-right text-[11px]">
                      <div>
                        Fecha dia {card.closingDay} · Vence dia {card.dueDay}
                      </div>
                      <div className="text-[#FBF8F2]/80 tabular-nums">
                        Limite: {formatBRL(card.creditLimit)} ({usedPct}%)
                      </div>
                    </div>
                  </div>

                  {card.creditLimit > 0 && (
                    <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-black/35">
                      <div
                        className={`h-full rounded-full ${
                          usedPct >= 85 ? "bg-rose-300" : "bg-[#FBF8F2]"
                        }`}
                        style={{ width: `${usedPct}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Seletor de Faturas (navegável) */}
                <div className="space-y-4 p-4">
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                        Faturas
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Meses anteriores de ${card.name}`}
                          onClick={() =>
                            setMonthOffsetByCard((prev) => ({
                              ...prev,
                              [card.id]: (prev[card.id] ?? 0) - 1,
                            }))
                          }
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                        >
                          <ChevronLeft aria-hidden={true} className="h-3.5 w-3.5" />
                        </button>
                        {monthOffset !== 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setMonthOffsetByCard((prev) => ({
                                ...prev,
                                [card.id]: 0,
                              }));
                              setActiveMonthByCard((prev) => ({
                                ...prev,
                                [card.id]: selectedMonthKey,
                              }));
                            }}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[10px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                          >
                            Atual
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Próximos meses de ${card.name}`}
                          onClick={() =>
                            setMonthOffsetByCard((prev) => ({
                              ...prev,
                              [card.id]: (prev[card.id] ?? 0) + 1,
                            }))
                          }
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                        >
                          <ChevronRight aria-hidden={true} className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {visibleMonths.map((m) => {
                        const inv = invoices.find(
                          (i) => i.cardId === card.id && i.monthKey === m.key
                        );
                        const amt = inv?.amount ?? 0;
                        const status = getInvoiceStatus(
                          inv,
                          m.key,
                          card.closingDay,
                          todayKey
                        );
                        const isSelected = activeMonthKey === m.key;

                        return (
                          <button
                            key={m.key}
                            type="button"
                            disabled={isSyncingCard}
                            onClick={() => {
                              setActiveMonthByCard((prev) => ({
                                ...prev,
                                [card.id]: m.key,
                              }));
                              setEditingManualKey(null);
                            }}
                            className={`min-w-0 rounded-xl border p-2.5 text-left text-xs transition ${
                              isSelected
                                ? "border-[var(--accent)] bg-[var(--accent-soft)]/30"
                                : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-[var(--ink-secondary)]">
                              <span className="truncate">{m.label}</span>
                              {status !== "empty" && (
                                <span
                                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_STYLES[status].className}`}
                                >
                                  {STATUS_STYLES[status].label}
                                </span>
                              )}
                            </div>
                            <div className="mt-1.5 truncate font-semibold tabular-nums text-[var(--ink-primary)]">
                              {isSyncingCard ? "Salvando..." : formatBRL(amt)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Painel Integrado da Fatura Selecionada */}
                  <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-[var(--ink-primary)]">
                            Fatura {formatMonthKeyShort(activeMonthKey)}
                          </span>
                          {activeStatus !== "empty" && (
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLES[activeStatus].className}`}
                            >
                              {STATUS_STYLES[activeStatus].label}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs tabular-nums">
                          <span className="font-semibold text-[var(--ink-primary)]">
                            {formatBRL(activeTotal)}
                          </span>
                          {activeStatus === "partial" && (
                            <span className="text-[11px] text-[var(--accent)]">
                              Pago {formatBRL(activePaidAmount)} · Falta{" "}
                              {formatBRL(activeRemaining)}
                            </span>
                          )}
                          {activeStatus === "paid" && activePaidAmount > 0 && (
                            <span className="text-[11px] text-[var(--sage-ink)]">
                              Pago {formatBRL(activePaidAmount)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isSyncingCard}
                          onClick={() => openAddItemModal(card, activeMonthKey)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-45"
                        >
                          <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                          <span>Lançar na fatura</span>
                        </button>

                        {activeStatus === "paid" ? (
                          <button
                            type="button"
                            disabled={isSyncingCard}
                            onClick={() =>
                              void handleReopenInvoice(card.id, activeMonthKey)
                            }
                            title="Reabre a fatura e remove o pagamento vinculado no extrato"
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-45"
                          >
                            <RotateCcw aria-hidden={true} className="h-3 w-3" />
                            <span>Reabrir</span>
                          </button>
                        ) : activeTotal > 0 ? (
                          <button
                            type="button"
                            disabled={isSyncingCard}
                            onClick={() =>
                              openPayModal(
                                card,
                                activeMonthKey,
                                activeTotal,
                                activePaidAmount
                              )
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--sage-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--sage-ink)] hover:opacity-85 disabled:opacity-45"
                          >
                            <Receipt aria-hidden={true} className="h-3.5 w-3.5" />
                            <span>
                              {activeStatus === "partial"
                                ? "Quitar restante"
                                : "Pagar fatura"}
                            </span>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          disabled={isSyncingCard}
                          onClick={() => {
                            if (isEditingManual) {
                              setEditingManualKey(null);
                            } else {
                              setEditingManualKey(manualKey);
                              setManualDraft(
                                manualAmount !== 0 ? String(manualAmount) : ""
                              );
                            }
                          }}
                          title="Editar saldo ou ajuste manual desta fatura"
                          aria-label={`Ajuste manual da fatura ${formatMonthKeyShort(activeMonthKey)}`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-45"
                        >
                          <SlidersHorizontal
                            aria-hidden={true}
                            className="h-3 w-3"
                          />
                          <span className="hidden sm:inline">Ajuste</span>
                        </button>
                      </div>
                    </div>

                    {/* Edição inline de ajuste manual */}
                    {isEditingManual && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5">
                        <label
                          htmlFor={`manual-${manualKey}`}
                          className="text-[11px] font-medium text-[var(--ink-secondary)]"
                        >
                          Saldo/ajuste manual (R$):
                        </label>
                        <input
                          id={`manual-${manualKey}`}
                          type="number"
                          step="0.01"
                          autoFocus
                          placeholder="0,00"
                          value={manualDraft}
                          onChange={(e) => setManualDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleSaveManualAmount(
                                card.id,
                                activeMonthKey
                              );
                            }
                          }}
                          className="min-h-[34px] w-28 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--ink-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void handleSaveManualAmount(card.id, activeMonthKey)
                          }
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-ink)]"
                        >
                          <Check aria-hidden={true} className="h-3 w-3" />
                          <span>Salvar</span>
                        </button>
                        {manualAmount !== 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setManualDraft("0");
                              setEditingManualKey(null);
                              void saveCardInvoiceOptimistic(
                                card.id,
                                activeMonthKey,
                                { manualAmount: 0 }
                              );
                            }}
                            className="text-[11px] font-medium text-[var(--clay-ink)] hover:underline"
                          >
                            Zerar
                          </button>
                        )}
                      </div>
                    )}

                    {/* Lista de lançamentos da fatura */}
                    {activeItems.length === 0 && manualAmount === 0 ? (
                      <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-4 text-center text-xs text-[var(--ink-muted)]">
                        Nenhum lançamento nesta fatura. Clique em &ldquo;Lançar na fatura&rdquo; para adicionar compras à vista ou parceladas.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {manualAmount !== 0 && (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
                            <div className="min-w-0">
                              <div className="truncate font-medium text-[var(--ink-secondary)]">
                                Saldo / ajuste manual
                              </div>
                              <div className="text-[10px] text-[var(--ink-muted)]">
                                Somado ao total das compras desta fatura
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="font-semibold tabular-nums text-[var(--ink-primary)]">
                                {formatBRL(manualAmount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingManualKey(manualKey);
                                  setManualDraft(String(manualAmount));
                                }}
                                aria-label="Editar saldo manual"
                                className="rounded-md p-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                              >
                                <Pencil aria-hidden={true} className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        )}

                        {activeItems.map((it) => (
                          <div
                            key={it.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="break-words font-medium text-[var(--ink-primary)] [overflow-wrap:anywhere]">
                                  {it.description}
                                </span>
                                {it.installmentTotal > 1 && (
                                  <span className="shrink-0 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                                    {it.installmentNumber}/{it.installmentTotal}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[var(--ink-muted)]">
                                {it.category} ·{" "}
                                {new Date(it.purchasedAt).toLocaleDateString(
                                  "pt-BR"
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <span className="mr-1 font-semibold tabular-nums text-[var(--ink-primary)]">
                                {formatBRL(it.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => startEditItem(it)}
                                aria-label={`Editar ${it.description}`}
                                className="rounded-md p-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                              >
                                <Pencil aria-hidden={true} className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeleteItem(it)}
                                aria-label={`Excluir ${it.description}`}
                                className="rounded-md p-1 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                              >
                                <Trash2 aria-hidden={true} className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Novo Lançamento na Fatura */}
      <EditorModal
        open={Boolean(addingItemTarget)}
        title="Novo Lançamento na Fatura"
        subtitle={
          addingItemTarget
            ? `${addingItemTarget.card.name} · Fatura ${formatMonthKeyShort(itemMonthKey)}`
            : undefined
        }
        onClose={() => setAddingItemTarget(null)}
        onSubmit={handleCreateItem}
        saving={savingItem}
        submitLabel="Lançar na fatura"
        error={itemError}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
            <label
              htmlFor="card-item-desc"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Descrição
            </label>
            <input
              id="card-item-desc"
              type="text"
              required
              placeholder="Ex.: Mercado ou Tênis"
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="card-item-amount"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Valor total da compra (R$)
            </label>
            <input
              id="card-item-amount"
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="0,00"
              value={itemAmount}
              onChange={(e) => setItemAmount(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="card-item-category"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Categoria
            </label>
            <input
              id="card-item-category"
              type="text"
              list="tx-category-suggestions"
              placeholder="Ex.: Alimentação"
              value={itemCategory}
              onChange={(e) => setItemCategory(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="card-item-date"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Data da compra
            </label>
            <input
              id="card-item-date"
              type="date"
              value={itemDate}
              onChange={(e) => setItemDate(e.target.value)}
              className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="card-item-month"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Fatura da 1ª parcela
            </label>
            <select
              id="card-item-month"
              value={itemMonthKey}
              onChange={(e) => setItemMonthKey(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              {buildMonthOptions(selectedMonthKey).map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
            <label
              htmlFor="card-item-installments"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Parcelas
            </label>
            <select
              id="card-item-installments"
              value={itemInstallments}
              onChange={(e) => {
                setItemInstallments(e.target.value);
                if (e.target.value === "1") setItemInterestRate("0");
              }}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              {Array.from({ length: 24 }, (_, idx) => idx + 1).map((n) => (
                <option key={n} value={String(n)}>
                  {n === 1 ? "À vista (1x)" : `${n}x`}
                </option>
              ))}
            </select>
          </div>

          {Number(itemInstallments) > 1 && (
            <>
              <div className="flex min-w-0 flex-col gap-1">
                <label
                  htmlFor="card-item-interest"
                  className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Juros (%)
                </label>
                <input
                  id="card-item-interest"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  value={itemInterestRate}
                  onChange={(e) => setItemInterestRate(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                />
              </div>

              <div className="flex min-w-0 flex-col gap-1">
                <label
                  htmlFor="card-item-interest-mode"
                  className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Tipo de juros
                </label>
                <select
                  id="card-item-interest-mode"
                  value={itemInterestMode}
                  onChange={(e) =>
                    setItemInterestMode(
                      e.target.value as InstallmentInterestMode
                    )
                  }
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
                >
                  <option value="monthly">% ao mês (Tabela Price)</option>
                  <option value="total">% total (acréscimo fixo)</option>
                </select>
              </div>
            </>
          )}
        </div>

        {installmentPreview && installmentPreview.installments > 1 && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs">
            <div className="font-semibold text-[var(--ink-primary)] tabular-nums">
              {installmentPreview.installments}x de{" "}
              {formatBRL(installmentPreview.regularInstallmentAmount)}
              {installmentPreview.installmentAmounts[0] !==
              installmentPreview.regularInstallmentAmount
                ? ` (1ª de ${formatBRL(installmentPreview.installmentAmounts[0])})`
                : ""}
            </div>
            <div className="mt-0.5 text-[11px] tabular-nums text-[var(--ink-secondary)]">
              Total final: {formatBRL(installmentPreview.totalAmount)}
              {installmentPreview.totalInterest > 0
                ? ` · Juros: +${formatBRL(installmentPreview.totalInterest)}`
                : " · Sem juros"}
            </div>
          </div>
        )}
      </EditorModal>

      {/* Modal: Editar Lançamento da Fatura */}
      <EditorModal
        open={Boolean(editingItem)}
        title="Editar Lançamento da Fatura"
        subtitle={
          editingItem
            ? editingItem.installmentTotal > 1
              ? `Parcela ${editingItem.installmentNumber}/${editingItem.installmentTotal} de "${editingItem.description}"`
              : `Ajuste os dados de "${editingItem.description}".`
            : undefined
        }
        onClose={() => setEditingItem(null)}
        onSubmit={handleUpdateItem}
        onDelete={
          editingItem
            ? async () => {
                requestDeleteItem(editingItem);
              }
            : undefined
        }
        saving={savingEditItem}
        error={editItemError}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
            <label
              htmlFor="edit-card-item-desc"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Descrição
            </label>
            <input
              id="edit-card-item-desc"
              type="text"
              required
              placeholder="Ex.: Mercado"
              value={editItemDesc}
              onChange={(e) => setEditItemDesc(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-card-item-amount"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Valor desta parcela (R$)
            </label>
            <input
              id="edit-card-item-amount"
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="0,00"
              value={editItemAmount}
              onChange={(e) => setEditItemAmount(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-card-item-category"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Categoria
            </label>
            <input
              id="edit-card-item-category"
              type="text"
              list="tx-category-suggestions"
              placeholder="Ex.: Alimentação"
              value={editItemCategory}
              onChange={(e) => setEditItemCategory(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-card-item-date"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Data da compra
            </label>
            <input
              id="edit-card-item-date"
              type="date"
              value={editItemDate}
              onChange={(e) => setEditItemDate(e.target.value)}
              className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-card-item-month"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Fatura de destino
            </label>
            <select
              id="edit-card-item-month"
              value={editItemMonthKey}
              onChange={(e) => setEditItemMonthKey(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              {buildMonthOptions(editItemMonthKey).map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </EditorModal>

      {/* Modal: Excluir compra parcelada */}
      <EditorModal
        open={Boolean(deletingInstallmentItem)}
        title="Excluir Compra Parcelada"
        subtitle={
          deletingInstallmentItem
            ? `"${deletingInstallmentItem.description}" (${deletingInstallmentItem.installmentNumber}/${deletingInstallmentItem.installmentTotal})`
            : undefined
        }
        onClose={() => setDeletingInstallmentItem(null)}
        onSubmit={(e) => {
          e.preventDefault();
          if (deletingInstallmentItem) {
            void executeDeleteItem(deletingInstallmentItem, "single");
          }
        }}
        saving={deletingItemBusy}
        submitLabel="Excluir só esta parcela"
      >
        {deletingInstallmentItem && (
          <div className="space-y-2.5 text-xs text-[var(--ink-secondary)]">
            <p>
              Esta compra faz parte de um parcelamento de{" "}
              <strong>{deletingInstallmentItem.installmentTotal}x</strong>. Como
              deseja remover?
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={deletingItemBusy}
                onClick={() =>
                  void executeDeleteItem(deletingInstallmentItem, "future")
                }
                className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-semibold text-[var(--ink-primary)] hover:border-[var(--clay-border)] hover:text-[var(--clay-ink)] disabled:opacity-45"
              >
                Esta e as próximas
              </button>
              <button
                type="button"
                disabled={deletingItemBusy}
                onClick={() =>
                  void executeDeleteItem(deletingInstallmentItem, "all")
                }
                className="min-h-[40px] rounded-xl bg-[var(--clay-bg)] px-3 py-2 font-semibold text-[var(--clay-ink)] hover:opacity-85 disabled:opacity-45"
              >
                Todas as {deletingInstallmentItem.installmentTotal} parcelas
              </button>
            </div>
          </div>
        )}
      </EditorModal>

      {/* Modal: Pagar Fatura */}
      <EditorModal
        open={Boolean(payingTarget)}
        title="Pagar Fatura"
        subtitle={
          payingTarget
            ? `${payingTarget.card.name} · ${formatMonthKeyShort(payingTarget.monthKey)}`
            : undefined
        }
        onClose={() => setPayingTarget(null)}
        onSubmit={handleConfirmPay}
        saving={savingPay}
        submitLabel="Confirmar pagamento"
        error={payError}
      >
        {payingTarget && (
          <div className="space-y-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-[var(--ink-secondary)]">
                  Total da fatura
                </span>
                <strong className="text-[var(--ink-primary)]">
                  {formatBRL(payingTarget.totalAmount)}
                </strong>
              </div>
              {payingTarget.paidAmount > 0 && (
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  <span className="text-[var(--ink-secondary)]">Já pago</span>
                  <span className="font-semibold text-[var(--sage-ink)]">
                    {formatBRL(payingTarget.paidAmount)}
                  </span>
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1">
                <label
                  htmlFor="pay-invoice-amount"
                  className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Valor pago (R$)
                </label>
                <input
                  id="pay-invoice-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0,00"
                  value={payAmountDraft}
                  onChange={(e) => setPayAmountDraft(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
                />
              </div>

              <div className="flex min-w-0 flex-col gap-1">
                <label
                  htmlFor="pay-invoice-date"
                  className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Data do pagamento
                </label>
                <input
                  id="pay-invoice-date"
                  type="date"
                  value={payDateDraft}
                  onChange={(e) => setPayDateDraft(e.target.value)}
                  className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs">
              <input
                type="checkbox"
                checked={payRecordTx}
                onChange={(e) => setPayRecordTx(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent)]"
              />
              <div>
                <div className="font-semibold text-[var(--ink-primary)]">
                  Registrar pagamento no extrato do mês
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Lança o valor pago no extrato sem somar em dobro na projeção mensal.
                </div>
              </div>
            </label>

            {payRemainingPreview?.isPartial && (
              <p className="rounded-lg bg-[var(--accent-soft)] px-3 py-2 text-[11px] font-medium text-[var(--accent)]">
                Como o valor é menor que o restante (
                {formatBRL(payRemainingPreview.remaining)}), a fatura ficará com
                status Parcial até quitar o saldo.
              </p>
            )}
          </div>
        )}
      </EditorModal>

      {/* Modal de Edição: Cartão de Crédito */}
      <EditorModal
        open={Boolean(editingCard)}
        title="Editar Cartão"
        subtitle={
          editingCard ? `Ajuste os dados de "${editingCard.name}".` : undefined
        }
        onClose={() => setEditingCard(null)}
        onSubmit={handleUpdateCard}
        onDelete={
          editingCard
            ? async () => {
                const target = editingCard;
                setEditingCard(null);
                await deleteWithUndo({ type: "credit_card", item: target });
              }
            : undefined
        }
        saving={savingEditCard}
        error={editError}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
            <label
              htmlFor="edit-card-name"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Nome do cartão
            </label>
            <input
              id="edit-card-name"
              type="text"
              required
              placeholder="Ex.: Nubank"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-card-brand"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Bandeira
            </label>
            <select
              id="edit-card-brand"
              value={editBrand}
              onChange={(e) => setEditBrand(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              <option value="Mastercard">Mastercard</option>
              <option value="Visa">Visa</option>
              <option value="Elo">Elo</option>
              <option value="Amex">Amex</option>
            </select>
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-card-limit"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Limite (R$)
            </label>
            <input
              id="edit-card-limit"
              type="number"
              step="0.01"
              placeholder="0,00"
              value={editCreditLimit}
              onChange={(e) => setEditCreditLimit(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-card-closing"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Dia fechamento
            </label>
            <input
              id="edit-card-closing"
              type="number"
              min={1}
              max={31}
              placeholder="1 a 31"
              value={editClosingDay}
              onChange={(e) => setEditClosingDay(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-card-due"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Dia vencimento
            </label>
            <input
              id="edit-card-due"
              type="number"
              min={1}
              max={31}
              placeholder="1 a 31"
              value={editDueDay}
              onChange={(e) => setEditDueDay(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-card-scope"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Escopo
            </label>
            <select
              id="edit-card-scope"
              value={editScope}
              onChange={(e) => setEditScope(e.target.value as FinanceScope)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              <option value="personal">Pessoal</option>
              <option value="business">Negócio</option>
            </select>
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor="edit-card-color"
              className="px-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              Cor do cartão
            </label>
            <select
              id="edit-card-color"
              value={editColor}
              onChange={(e) => setEditColor(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            >
              <option value="amber">Terracota</option>
              <option value="emerald">Sálvia</option>
              <option value="sky">Azul</option>
              <option value="violet">Ameixa</option>
              <option value="zinc">Carvão</option>
            </select>
          </div>
        </div>
      </EditorModal>
    </div>
  );
}
