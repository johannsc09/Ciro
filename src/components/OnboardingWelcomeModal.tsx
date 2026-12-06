"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Check,
  CheckSquare,
  Flame,
  GitBranch,
  Utensils,
  Wallet,
} from "lucide-react";
import { DEFAULT_FOCUS_MODULES, useTony } from "@/context/TonyContext";
import { FOCUS_MODULES_META } from "@/lib/focus-modules";
import { CiroCharacter } from "@/components/ciro/CiroCharacter";
import type { FocusModule } from "@/types/domain";

const MODULE_ICONS: Record<
  FocusModule,
  React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>
> = {
  finances: Wallet,
  tasks: CheckSquare,
  reminders: Bell,
  habits: Flame,
  resolutions: GitBranch,
  diet: Utensils,
  journal: BookOpen,
  rewards: Award,
};

export function OnboardingWelcomeModal() {
  const { data, needsOnboarding, saveOnboardingAndFocus } = useTony();
  const [selected, setSelected] = useState<FocusModule[]>([
    ...DEFAULT_FOCUS_MODULES,
  ]);
  const [nameDraft, setNameDraft] = useState(() => {
    const existing = data?.profile.displayName?.trim() ?? "";
    return existing && existing !== "Você" ? existing : "";
  });
  const [saving, setSaving] = useState(false);

  if (!needsOnboarding || typeof document === "undefined") return null;

  const toggleModule = (mod: FocusModule) => {
    setSelected((prev) =>
      prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod]
    );
  };

  const handleConfirm = async () => {
    setSaving(true);
    try {
      await saveOnboardingAndFocus({
        displayName: nameDraft.trim() || undefined,
        focusModules: selected.length > 0 ? selected : DEFAULT_FOCUS_MODULES,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    setSaving(true);
    try {
      await saveOnboardingAndFocus({
        focusModules: DEFAULT_FOCUS_MODULES,
      });
    } finally {
      setSaving(false);
    }
  };

  const showNameField =
    !data?.profile.displayName || data.profile.displayName === "Você";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="animate-msg-in flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)] sm:rounded-3xl">
        <div className="overflow-y-auto px-5 py-6 sm:px-7 sm:py-7">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <CiroCharacter variant="bust" size={40} expression="happy" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                Boas-vindas ao Ciro
              </p>
              <h2
                id="onboarding-title"
                className="font-editorial text-xl font-medium text-[var(--ink-primary)] sm:text-2xl"
              >
                O que você quer organizar primeiro?
              </h2>
            </div>
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-secondary)] sm:text-[13px]">
            Escolha de 2 a 4 focos para deixar sua aba Agora limpa e sob medida.
            Você pode mudar isso ou acessar qualquer outro módulo quando quiser.
          </p>

          {showNameField && (
            <div className="mt-4">
              <label
                htmlFor="onboarding-name"
                className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Como o Ciro pode te chamar? (opcional)
              </label>
              <input
                id="onboarding-name"
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="Seu primeiro nome"
                maxLength={60}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {FOCUS_MODULES_META.map((item) => {
              const Icon = MODULE_ICONS[item.id];
              const isSelected = selected.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleModule(item.id)}
                  aria-pressed={isSelected}
                  className={`flex min-h-[58px] w-full min-w-0 items-start gap-3 rounded-2xl border p-3 text-left transition ${
                    isSelected
                      ? "border-[var(--accent)] bg-[var(--accent-soft)]/70"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      isSelected
                        ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                        : "bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    <Icon aria-hidden={true} className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                        {item.label}
                      </span>
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          isSelected
                            ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                            : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent"
                        }`}
                      >
                        <Check aria-hidden={true} className="h-2.5 w-2.5" />
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-[var(--ink-secondary)]">
                      {item.shortDesc}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-7">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSkip()}
            className="min-h-[44px] rounded-xl px-3 text-xs font-semibold text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] disabled:opacity-50"
          >
            Pular por enquanto
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleConfirm()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <span>
              {saving
                ? "Preparando..."
                : selected.length > 0
                  ? `Começar com ${selected.length} ${selected.length === 1 ? "foco" : "focos"}`
                  : "Começar"}
            </span>
            <ArrowRight aria-hidden={true} className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
