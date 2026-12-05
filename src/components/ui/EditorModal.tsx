"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { Check, Loader2, Trash2, X } from "lucide-react";

interface EditorModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void | Promise<void>;
  onDelete?: () => void | Promise<void>;
  deleteLabel?: string;
  submitLabel?: string;
  saving?: boolean;
  error?: string | null;
  maxWidthClass?: string;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}

export function EditorModal({
  open,
  title,
  subtitle,
  onClose,
  onSubmit,
  onDelete,
  deleteLabel = "Excluir",
  submitLabel = "Salvar alterações",
  saving = false,
  error,
  maxWidthClass = "max-w-lg",
  headerExtra,
  children,
}: EditorModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, saving, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--scrim)] p-3 backdrop-blur-[2px] sm:p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`animate-msg-in flex max-h-[90dvh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-popover)]`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-editorial text-lg font-medium text-[var(--ink-primary)] sm:text-xl">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label={`Fechar ${title}`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] disabled:opacity-40"
          >
            <X aria-hidden={true} className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={onSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
            {headerExtra}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--clay-ink)]"
              >
                {error}
              </div>
            )}

            {children}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 sm:px-6">
            <div>
              {onDelete && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void onDelete()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--clay-ink)] transition hover:bg-[var(--clay-bg)] disabled:opacity-40"
                >
                  <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>{deleteLabel}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-40"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 aria-hidden={true} className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check aria-hidden={true} className="h-3.5 w-3.5" />
                )}
                <span>{saving ? "Salvando..." : submitLabel}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
