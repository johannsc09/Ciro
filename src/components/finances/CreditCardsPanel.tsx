"use client";

import React, { useState } from "react";
import {
  Check,
  CreditCard as CardIcon,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { CardInvoice, CreditCard, FinanceScope } from "@/types/domain";
import { useTony } from "@/context/TonyContext";
import { CollapsibleCreatePanel } from "@/components/ui/CollapsibleCreatePanel";
import { EditorModal } from "@/components/ui/EditorModal";

function formatBRL(v: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(v);
}

const CARD_SURFACES: Record<string, string> = {
  violet: "from-[#4F3B78] to-[#2F2347]",
  emerald: "from-[#21593C] to-[#133824]",
  sky: "from-[#24537A] to-[#173650]",
  amber: "from-[#9A4A24] to-[#632D14]",
  zinc: "from-[#3B352E] to-[#1F1B16]",
};

const MONTH_SHORT = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

function nextFourMonths(
  baseMonthKey: string
): Array<{ key: string; label: string }> {
  const [yStr, mStr] = baseMonthKey.split("-");
  const baseY = Number(yStr);
  const baseM = Number(mStr) - 1;
  return Array.from({ length: 4 }, (_, offset) => {
    const dt = new Date(Date.UTC(baseY, baseM + offset, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const key = `${y}-${String(m + 1).padStart(2, "0")}`;
    return { key, label: `${MONTH_SHORT[m]}/${String(y).slice(2)}` };
  });
}

export function CreditCardsPanel({
  cards,
  invoices,
  selectedMonthKey,
}: {
  cards: CreditCard[];
  invoices: CardInvoice[];
  selectedMonthKey: string;
  onRefresh?: () => Promise<void>;
}) {
  const {
    deleteWithUndo,
    saveCreditCardOptimistic,
    saveCardInvoiceOptimistic,
  } = useTony();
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

  const [editingInvKey, setEditingInvKey] = useState<string | null>(null);
  const [invDraft, setInvDraft] = useState("");

  const upcomingMonths = nextFourMonths(selectedMonthKey);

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

  const saveInvoice = async (
    cardId: string,
    monthKey: string,
    payload: { amount?: number; paid?: boolean }
  ) => {
    if (cardId.startsWith("__opt_card__")) return;
    setError(null);
    setEditingInvKey(null);
    const result = await saveCardInvoiceOptimistic(cardId, monthKey, payload);
    if (!result.ok) {
      setError(result.error || "Não foi possível salvar a fatura agora.");
    }
  };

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

      {/* Lista de Cartões + Próximas Faturas */}
      {cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
          Nenhum cartão cadastrado ainda. Adicione um cartão acima para
          acompanhar limite e próximas faturas mês a mês.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {cards.map((card) => {
            const isSyncingCard = card.id.startsWith("__opt_card__");
            const currentInv = invoices.find(
              (inv) =>
                inv.cardId === card.id && inv.monthKey === selectedMonthKey
            );
            const currentAmount = currentInv?.amount ?? 0;
            const usedPct =
              card.creditLimit > 0
                ? Math.min(
                    100,
                    Math.round((currentAmount / card.creditLimit) * 100)
                  )
                : 0;

            return (
              <div
                key={card.id}
                className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              >
                {/* Visual do Cartão (superfície escura física do cartão com texto creme AA) */}
                <div
                  className={`bg-gradient-to-br ${CARD_SURFACES[card.color] ?? CARD_SURFACES.amber} p-5 text-[#FBF8F2]`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2.5">
                      <CardIcon aria-hidden={true} className="h-5 w-5" />
                      <div>
                        <div className="text-sm font-bold">{card.name}</div>
                        <div className="text-xs text-[#FBF8F2]/80">
                          {card.brand} ·{" "}
                          {card.scope === "business" ? "Negócio" : "Pessoal"}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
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

                  <div className="mt-4 flex items-end justify-between text-xs">
                    <div>
                      <div className="text-[11px] text-[#FBF8F2]/75">
                        Fatura do mês
                      </div>
                      <div className="font-editorial text-xl font-semibold tabular-nums">
                        {formatBRL(currentAmount)}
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

                {/* Próximas Faturas (4 meses) */}
                <div className="p-4">
                  <div className="mb-2.5 text-xs font-semibold text-[var(--ink-secondary)]">
                    Faturas (mês atual e próximas)
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {upcomingMonths.map((m) => {
                      const inv = invoices.find(
                        (i) => i.cardId === card.id && i.monthKey === m.key
                      );
                      const cellKey = `${card.id}:${m.key}`;
                      const isEditing = editingInvKey === cellKey;
                      const amt = inv?.amount ?? 0;
                      const isPaid = Boolean(inv?.paid);

                      return (
                        <div
                          key={m.key}
                          className={`rounded-xl border p-2.5 text-xs ${
                            m.key === selectedMonthKey
                              ? "border-[var(--accent)] bg-[var(--bg-canvas)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] font-medium text-[var(--ink-secondary)]">
                            <span>{m.label}</span>
                            {amt > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  void saveInvoice(card.id, m.key, {
                                    paid: !isPaid,
                                  })
                                }
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  isPaid
                                    ? "bg-[var(--sage-bg)] text-[var(--sage-ink)]"
                                    : "bg-[var(--honey-bg)] text-[var(--honey-ink)]"
                                }`}
                              >
                                {isPaid ? "Paga" : "Aberta"}
                              </button>
                            )}
                          </div>

                          {isEditing ? (
                            <div className="mt-1.5 flex items-center gap-1">
                              <input
                                type="number"
                                step="0.01"
                                autoFocus
                                value={invDraft}
                                onChange={(e) => setInvDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    void saveInvoice(card.id, m.key, {
                                      amount:
                                        Number(invDraft.replace(",", ".")) || 0,
                                    });
                                  }
                                }}
                                className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-1 text-[11px] text-[var(--ink-primary)]"
                              />
                              <button
                                type="button"
                                aria-label="Salvar valor da fatura"
                                onClick={() =>
                                  void saveInvoice(card.id, m.key, {
                                    amount:
                                      Number(invDraft.replace(",", ".")) || 0,
                                  })
                                }
                                className="rounded bg-[var(--accent)] p-1 text-[var(--accent-ink)]"
                              >
                                <Check aria-hidden={true} className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isSyncingCard}
                              onClick={() => {
                                setEditingInvKey(cellKey);
                                setInvDraft(amt > 0 ? String(amt) : "");
                              }}
                              className="mt-1.5 w-full text-left font-semibold tabular-nums text-[var(--ink-primary)] hover:text-[var(--accent)] disabled:opacity-50"
                            >
                              {isSyncingCard ? "Salvando..." : formatBRL(amt)}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Edição: Cartão de Crédito */}
      <EditorModal
        open={Boolean(editingCard)}
        title="Editar Cartão"
        subtitle={editingCard ? `Ajuste os dados de "${editingCard.name}".` : undefined}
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
