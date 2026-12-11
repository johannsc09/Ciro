"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Loader2, RefreshCw, Sparkles, X } from "lucide-react";
import { useFormatters } from "@/hooks/useFormatters";
import type { RoutineBreakerSuggestion } from "@/app/api/ai/routine-breaker/route";

const MOOD_CHIPS = [
  "Ar livre / Movimento",
  "Criatividade / Arte",
  "Gastronomia",
  "Social / Companhia",
  "Aprender algo novo",
  "Relaxar offline",
];

const DURATION_OPTIONS = ["30 min", "1h", "2h+"];

interface RoutineBreakerModalProps {
  open: boolean;
  dateKey: string;
  hasRoutine: boolean;
  onClose: () => void;
  onAcceptSuggestion: (suggestion: RoutineBreakerSuggestion) => Promise<boolean>;
}

export function RoutineBreakerModal(props: RoutineBreakerModalProps) {
  if (!props.open || typeof document === "undefined") return null;
  return (
    <RoutineBreakerModalContent
      key={`${props.dateKey}-${props.hasRoutine ? "r" : "q"}`}
      {...props}
    />
  );
}

function RoutineBreakerModalContent({
  dateKey,
  hasRoutine,
  onClose,
  onAcceptSuggestion,
}: RoutineBreakerModalProps) {
  const { formatDate, formatTimeRange } = useFormatters();
  const [step, setStep] = useState<"quiz" | "suggestions">(
    hasRoutine ? "suggestions" : "quiz"
  );
  const [selectedMoods, setSelectedMoods] = useState<string[]>([
    "Ar livre / Movimento",
  ]);
  const [duration, setDuration] = useState<string>("1h");
  const [extraNote, setExtraNote] = useState("");
  const [saveToMemory, setSaveToMemory] = useState(true);

  const [loading, setLoading] = useState(hasRoutine);
  const [savingIdx, setSavingIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<RoutineBreakerSuggestion[]>([]);

  const fetchSuggestions = useCallback(
    async (opts?: {
      preferences?: string[];
      duration?: string;
      extraNote?: string;
      saveToMemory?: boolean;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/ai/routine-breaker", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date: dateKey,
            preferences: opts?.preferences ?? [],
            duration: opts?.duration ?? "1h",
            extraNote: opts?.extraNote ?? "",
            saveToMemory: opts?.saveToMemory ?? false,
          }),
        });
        const body = (await res.json()) as {
          suggestions?: RoutineBreakerSuggestion[];
          error?: string;
        };
        if (!res.ok || !Array.isArray(body.suggestions)) {
          throw new Error(
            body.error || "Não foi possível gerar ideias agora."
          );
        }
        setSuggestions(body.suggestions);
        setStep("suggestions");
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível gerar ideias agora."
        );
      } finally {
        setLoading(false);
      }
    },
    [dateKey]
  );

  useEffect(() => {
    if (!hasRoutine) return;
    let cancelled = false;
    async function loadInitial() {
      try {
        const res = await fetch("/api/ai/routine-breaker", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date: dateKey,
            preferences: [],
            duration: "1h",
            extraNote: "",
            saveToMemory: false,
          }),
        });
        const body = (await res.json()) as {
          suggestions?: RoutineBreakerSuggestion[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !Array.isArray(body.suggestions)) {
          throw new Error(
            body.error || "Não foi possível gerar ideias agora."
          );
        }
        setSuggestions(body.suggestions);
        setStep("suggestions");
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível gerar ideias agora."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [hasRoutine, dateKey]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && savingIdx === null) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [savingIdx, onClose]);

  const toggleMood = (mood: string) => {
    setSelectedMoods((prev) =>
      prev.includes(mood) ? prev.filter((m) => m !== mood) : [...prev, mood]
    );
  };

  const handleChoose = async (idx: number) => {
    const s = suggestions[idx];
    if (!s || savingIdx !== null) return;
    setSavingIdx(idx);
    const ok = await onAcceptSuggestion(s);
    setSavingIdx(null);
    if (ok) onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={() => {
        if (savingIdx === null) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quebrar a rotina com o Ciro"
        onClick={(e) => e.stopPropagation()}
        className="animate-msg-in flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-popover)] sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)] sm:text-xl">
                Quebrar a Rotina
              </h2>
              <span className="rounded-full border border-[var(--honey-border)] bg-[var(--honey-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--honey-ink)]">
                2x pontos
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Para {formatDate(dateKey)} · conclua e ganhe pontos em dobro (até 1 por dia).
            </p>
          </div>
          <button
            type="button"
            disabled={savingIdx !== null}
            onClick={onClose}
            aria-label="Fechar sugestões de quebra de rotina"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
          >
            <X aria-hidden={true} className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--clay-ink)]"
            >
              {error}
            </div>
          )}

          {step === "quiz" ? (
            <div className="space-y-4 text-xs">
              <p className="leading-relaxed text-[var(--ink-secondary)]">
                Você ainda não tem blocos cadastrados na rotina. Me conta rapidinho o que você curte para o Ciro montar 3 ideias sob medida:
              </p>

              <div className="space-y-2">
                <span className="block font-semibold text-[var(--ink-primary)]">
                  1. O que te recarrega mais?
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {MOOD_CHIPS.map((mood) => {
                    const active = selectedMoods.includes(mood);
                    return (
                      <button
                        key={mood}
                        type="button"
                        onClick={() => toggleMood(mood)}
                        aria-pressed={active}
                        className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        {mood}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block font-semibold text-[var(--ink-primary)]">
                  2. Quanto tempo livre você quer dedicar?
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {DURATION_OPTIONS.map((opt) => {
                    const active = duration === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setDuration(opt)}
                        aria-pressed={active}
                        className={`min-h-[36px] rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="rb-extra-note"
                  className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                >
                  Algum gosto específico? (opcional)
                </label>
                <input
                  id="rb-extra-note"
                  type="text"
                  maxLength={180}
                  value={extraNote}
                  onChange={(e) => setExtraNote(e.target.value)}
                  placeholder="Ex.: café, música, fotografia"
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--ink-secondary)]">
                <input
                  type="checkbox"
                  checked={saveToMemory}
                  onChange={(e) => setSaveToMemory(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>Salvar esses gostos na Memória Pessoal do Ciro</span>
              </label>

              <button
                type="button"
                disabled={loading}
                onClick={() =>
                  void fetchSuggestions({
                    preferences: selectedMoods,
                    duration,
                    extraNote,
                    saveToMemory,
                  })
                }
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-55"
              >
                {loading ? (
                  <Loader2 aria-hidden={true} className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles aria-hidden={true} className="h-4 w-4" />
                )}
                <span>
                  {loading
                    ? "Pensando em 3 ideias..."
                    : "Gerar 3 sugestões · 2x pts"}
                </span>
              </button>
            </div>
          ) : loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <Loader2
                aria-hidden={true}
                className="h-6 w-6 animate-spin text-[var(--accent)]"
              />
              <div className="space-y-1">
                <p className="font-editorial text-base font-medium text-[var(--ink-primary)]">
                  Analisando sua rotina...
                </p>
                <p className="text-xs text-[var(--ink-secondary)]">
                  O Ciro está procurando suas janelas livres reais para sugerir algo fora do padrão.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {suggestions.map((s, idx) => (
                <div
                  key={`${s.title}-${idx}`}
                  className="w-full min-w-0 space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-[var(--honey-border)] bg-[var(--honey-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--honey-ink)]">
                          +40 pts (2x)
                        </span>
                        <span className="text-[11px] font-semibold tabular-nums text-[var(--accent)]">
                          {formatTimeRange(
                            s.suggestedStartTime,
                            s.suggestedEndTime
                          )}
                        </span>
                      </div>
                      <h3 className="mt-1 break-words text-sm font-semibold text-[var(--ink-primary)] [overflow-wrap:anywhere]">
                        {s.title}
                      </h3>
                    </div>

                    <button
                      type="button"
                      disabled={savingIdx !== null}
                      onClick={() => void handleChoose(idx)}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-55"
                    >
                      {savingIdx === idx ? (
                        <Loader2
                          aria-hidden={true}
                          className="h-3.5 w-3.5 animate-spin"
                        />
                      ) : (
                        <Check aria-hidden={true} className="h-3.5 w-3.5" />
                      )}
                      <span>Escolher</span>
                    </button>
                  </div>
                  <p className="break-words text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {s.reason}
                  </p>
                </div>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {!hasRoutine && (
                  <button
                    type="button"
                    onClick={() => setStep("quiz")}
                    className="text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    Ajustar gostos
                  </button>
                )}
                <button
                  type="button"
                  disabled={loading || savingIdx !== null}
                  onClick={() =>
                    void fetchSuggestions({
                      preferences: selectedMoods,
                      duration,
                      extraNote,
                    })
                  }
                  className="ml-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <RefreshCw aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Gerar outras ideias</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
