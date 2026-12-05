"use client";

import React from "react";
import { Plus, X } from "lucide-react";

interface CollapsibleCreatePanelProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  buttonLabel: string;
  title: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export function CollapsibleCreatePanel({
  open,
  onOpen,
  onClose,
  buttonLabel,
  title,
  headerRight,
  children,
}: CollapsibleCreatePanelProps) {
  return (
    <div className="w-full min-w-0 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => (open ? onClose() : onOpen())}
          aria-expanded={open}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            open
              ? "border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              : "bg-[var(--accent)] text-[var(--accent-ink)] shadow-xs hover:bg-[var(--accent-hover)]"
          }`}
        >
          {open ? (
            <>
              <X aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Fechar formulário</span>
            </>
          ) : (
            <>
              <Plus aria-hidden={true} className="h-3.5 w-3.5" />
              <span>{buttonLabel}</span>
            </>
          )}
        </button>
      </div>

      <div
        className={`grid transition-[grid-template-rows,opacity,transform] duration-200 ease-out ${
          open
            ? "grid-rows-[1fr] translate-y-0 opacity-100"
            : "pointer-events-none invisible grid-rows-[0fr] -translate-y-1 opacity-0"
        }`}
        aria-hidden={!open}
      >
        <div className="overflow-hidden">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--ink-primary)]">
                {title}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {headerRight}
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                >
                  <X aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Cancelar</span>
                </button>
              </div>
            </div>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
