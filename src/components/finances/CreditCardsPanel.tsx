"use client";

import React, { useState } from "react";
import {
  Check,
  CreditCard as CardIcon,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { CardInvoice, CreditCard, FinanceScope } from "@/types/domain";
import { useTony } from "@/context/TonyContext";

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
  onRefresh,
}: {
  cards: CreditCard[];
  invoices: CardInvoice[];
  selectedMonthKey: string;
  onRefresh: () => Promise<void>;
}) {
  const { deleteWithUndo } = useTony();
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("Mastercard");
  const [creditLimit, setCreditLimit] = useState("");
  const [closingDay, setClosingDay] = useState("25");
  const [dueDay, setDueDay] = useState("5");
  const [scope, setScope] = useState<FinanceScope>("personal");
  const [color, setColor] = useState("amber");
  const [error, setError] = useState<string | null>(null);

  const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
  const [editingInvKey, setEditingInvKey] = useState<string | null>(null);
  const [invDraft, setInvDraft] = useState("");

  const upcomingMonths = nextFourMonths(selectedMonthKey);

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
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

    const res = editingCard
      ? await fetch(`/api/cards/${editingCard.id}`, {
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
      setError(errJson.error || "Não foi possível salvar o cartão agora.");
      return;
    }

    setName("");
    setCreditLimit("");
    setEditingCard(null);
    await onRefresh();
  };

  const startEditCard = (card: CreditCard) => {
    setEditingCard(card);
    setName(card.name);
    setBrand(card.brand);
    setCreditLimit(String(card.creditLimit));
    setClosingDay(String(card.closingDay));
    setDueDay(String(card.dueDay));
    setScope(card.scope);
    setColor(card.color);
  };

  const saveInvoice = async (
    cardId: string,
    monthKey: string,
    payload: { amount?: number; paid?: boolean }
  ) => {
    setError(null);
    const res = await fetch(`/api/cards/${cardId}/invoice`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ monthKey, ...payload }),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      setError(errJson.error || "Não foi possível salvar a fatura agora.");
      return;
    }
    setEditingInvKey(null);
    await onRefresh();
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

      {/* Formulário Novo / Editar Cartão */}
      <form
        onSubmit={handleSaveCard}
        className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--ink-primary)]">
            {editingCard
              ? `Editando cartão: ${editingCard.name}`
              : "Adicionar Cartão de Crédito"}
          </span>
          {editingCard && (
            <button
              type="button"
              onClick={() => {
                setEditingCard(null);
                setName("");
                setCreditLimit("");
              }}
              className="inline-flex items-center gap-1 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <X aria-hidden={true} className="h-3.5 w-3.5" />
              Cancelar
            </button>
          )}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          <input
            type="text"
            required
            aria-label="Nome do cartão"
            placeholder="Ex.: Nubank"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
          />
          <select
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
          >
            <option value="Mastercard">Mastercard</option>
            <option value="Visa">Visa</option>
            <option value="Elo">Elo</option>
            <option value="Amex">Amex</option>
          </select>
          <input
            type="number"
            step="0.01"
            placeholder="Limite (R$)"
            value={creditLimit}
            onChange={(e) => setCreditLimit(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="number"
            min={1}
            max={31}
            placeholder="Dia fecha"
            title="Dia de fechamento da fatura"
            value={closingDay}
            onChange={(e) => setClosingDay(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="number"
            min={1}
            max={31}
            placeholder="Dia vence"
            title="Dia de vencimento da fatura"
            value={dueDay}
            onChange={(e) => setDueDay(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <select
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
          >
            <option value="amber">Terracota</option>
            <option value="emerald">Sálvia</option>
            <option value="sky">Azul</option>
            <option value="violet">Ameixa</option>
            <option value="zinc">Carvão</option>
          </select>
          <button
            type="submit"
            className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            <Plus aria-hidden={true} className="h-3.5 w-3.5" />
            <span>{editingCard ? "Salvar" : "Adicionar"}</span>
          </button>
        </div>
        <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
          Ex.: Cartão Nubank ou Itaú, informe limite e dias de fechamento e vencimento.
        </p>
      </form>

      {/* Lista de Cartões + Próximas Faturas */}
      {cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
          Nenhum cartão cadastrado ainda. Adicione um cartão acima para
          acompanhar limite e próximas faturas mês a mês.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {cards.map((card) => {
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
                              onClick={() => {
                                setEditingInvKey(cellKey);
                                setInvDraft(amt > 0 ? String(amt) : "");
                              }}
                              className="mt-1.5 w-full text-left font-semibold tabular-nums text-[var(--ink-primary)] hover:text-[var(--accent)]"
                            >
                              {formatBRL(amt)}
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
    </div>
  );
}
