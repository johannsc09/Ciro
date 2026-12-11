"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Check, Loader2, Trash2, X } from "lucide-react";
import { useFormatters } from "@/hooks/useFormatters";
import type { RecurrenceDeleteScope, RecurrenceEditScope } from "@/types/domain";

interface DeleteModeProps {
  open: boolean;
  mode: "delete";
  itemTitle: string;
  occurrenceDate: string;
  onConfirm: (scope: RecurrenceDeleteScope) => Promise<void> | void;
  onClose: () => void;
}

interface EditModeProps {
  open: boolean;
  mode: "edit";
  itemTitle: string;
  occurrenceDate: string;
  onConfirm: (scope: RecurrenceEditScope) => Promise<void> | void;
  onClose: () => void;
}

export type RecurrenceScopeModalProps = DeleteModeProps | EditModeProps;

export function RecurrenceScopeModal(props: RecurrenceScopeModalProps) {
  if (!props.open || typeof document === "undefined") return null;
  return <RecurrenceScopeModalInner {...props} />;
}

function RecurrenceScopeModalInner(props: RecurrenceScopeModalProps) {
  const { formatDate } = useFormatters();
  const [selectedDelete, setSelectedDelete] =
    useState<RecurrenceDeleteScope>("single");
  const [selectedEdit, setSelectedEdit] =
    useState<RecurrenceEditScope>("this_and_future");
  const [busy, setBusy] = useState(false);

  const { mode, itemTitle, occurrenceDate, onClose } = props;
  const formattedDate = formatDate(occurrenceDate);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  const deleteOptions: Array<{
    value: RecurrenceDeleteScope;
    title: string;
    description: string;
  }> = [
    {
      value: "single",
      title: `Somente esta ocorrência (${formattedDate})`,
      description: "Remove apenas nesta data e mantém o resto da série.",
    },
    {
      value: "this_and_future",
      title: "Esta e as próximas",
      description:
        "Encerra a repetição a partir desta data, mantendo histórico e pontos já concluídos antes.",
    },
    {
      value: "future_only",
      title: `Somente as futuras (manter ${formattedDate})`,
      description:
        "Deixa esta data ativa para concluir e cancela as ocorrências seguintes.",
    },
    {
      value: "past_only",
      title: "Somente as anteriores (limpar passado)",
      description:
        "Remove as datas anteriores e mantém a série ativa desta data em diante.",
    },
    {
      value: "all",
      title: "Todas as ocorrências",
      description: "Exclui a série inteira do calendário.",
    },
  ];

  const editOptions: Array<{
    value: RecurrenceEditScope;
    title: string;
    description: string;
  }> = [
    {
      value: "single",
      title: `Somente esta ocorrência (${formattedDate})`,
      description: "Aplica as mudanças apenas nesta data sem alterar as demais.",
    },
    {
      value: "this_and_future",
      title: "Esta e as próximas",
      description:
        "Preserva o passado como estava e aplica as alterações desta data em diante.",
    },
    {
      value: "all",
      title: "Todas as ocorrências",
      description: "Atualiza toda a série com os novos dados.",
    },
  ];

  const handleConfirm = async () => {
    setBusy(true);
    try {
      if (props.mode === "delete") {
        await props.onConfirm(selectedDelete);
      } else {
        await props.onConfirm(selectedEdit);
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[var(--scrim)] p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          mode === "delete"
            ? "Excluir item recorrente"
            : "Salvar edição em item recorrente"
        }
        onClick={(e) => e.stopPropagation()}
        className="animate-msg-in flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-popover)] sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="min-w-0 flex-1">
            <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
              {mode === "delete"
                ? "Excluir item recorrente"
                : "Aplicar alterações em"}
            </h3>
            <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
              {itemTitle}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
          >
            <X aria-hidden={true} className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {mode === "delete"
            ? deleteOptions.map((opt) => {
                const active = selectedDelete === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={busy}
                    onClick={() => setSelectedDelete(opt.value)}
                    aria-pressed={active}
                    className={`flex w-full min-w-0 items-start gap-3 rounded-2xl border p-3 text-left transition ${
                      active
                        ? "border-[var(--clay-border)] bg-[var(--clay-bg)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        active
                          ? "border-[var(--clay-ink)] bg-[var(--clay-ink)]"
                          : "border-[var(--border-strong)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      {active && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--bg-surface)]" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-xs font-semibold ${
                          active
                            ? "text-[var(--clay-ink)]"
                            : "text-[var(--ink-primary)]"
                        }`}
                      >
                        {opt.title}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })
            : editOptions.map((opt) => {
                const active = selectedEdit === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={busy}
                    onClick={() => setSelectedEdit(opt.value)}
                    aria-pressed={active}
                    className={`flex w-full min-w-0 items-start gap-3 rounded-2xl border p-3 text-left transition ${
                      active
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent)]"
                          : "border-[var(--border-strong)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      {active && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-ink)]" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-xs font-semibold ${
                          active
                            ? "text-[var(--accent)]"
                            : "text-[var(--ink-primary)]"
                        }`}
                      >
                        {opt.title}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}

          {mode === "delete" && (
            <p className="flex items-center gap-1.5 pt-1 text-[11px] text-[var(--ink-muted)]">
              <CalendarDays aria-hidden={true} className="h-3.5 w-3.5 shrink-0" />
              <span>Você poderá desfazer em 1 clique pelo aviso após excluir.</span>
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[38px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--ink-secondary)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConfirm()}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition disabled:opacity-55 ${
              mode === "delete"
                ? "bg-[var(--clay-ink)] text-[var(--bg-canvas)] hover:opacity-90"
                : "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            }`}
          >
            {busy ? (
              <Loader2 aria-hidden={true} className="h-3.5 w-3.5 animate-spin" />
            ) : mode === "delete" ? (
              <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
            ) : (
              <Check aria-hidden={true} className="h-3.5 w-3.5" />
            )}
            <span>
              {busy
                ? "Aplicando..."
                : mode === "delete"
                  ? "Excluir"
                  : "Confirmar"}
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
