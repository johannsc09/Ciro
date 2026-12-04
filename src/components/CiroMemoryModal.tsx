"use client";

import React, { useEffect, useState } from "react";
import { Brain, Check, Loader2, Sparkles, X } from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { CiroMark } from "./CiroMark";
import type { AiTone } from "@/types/domain";

const TONE_OPTIONS: Array<{
  id: AiTone;
  label: string;
  desc: string;
}> = [
  {
    id: "direto",
    label: "Direto",
    desc: "Curto, objetivo e sem rodeios.",
  },
  {
    id: "equilibrado",
    label: "Equilibrado",
    desc: "Calmo, claro e natural no dia a dia.",
  },
  {
    id: "acolhedor",
    label: "Acolhedor",
    desc: "Mais parceiro, gentil e motivador.",
  },
];

const MEMORY_CHIPS = [
  {
    label: "+ Rotina",
    snippet: "Minha rotina: acordo às 7h, trabalho/estudo pela manhã e treino no fim do dia.",
  },
  {
    label: "+ Objetivo do ano",
    snippet: "Meu foco principal este ano é: ",
  },
  {
    label: "+ Alimentação",
    snippet: "Preferências alimentares / restrições: ",
  },
  {
    label: "+ Finanças",
    snippet: "Minha meta financeira atual é economizar para: ",
  },
];

export function CiroMemoryModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return <CiroMemoryModalContent onClose={onClose} />;
}

function CiroMemoryModalContent({ onClose }: { onClose: () => void }) {
  const { data, refresh } = useTony();
  const profile = data?.profile;

  const [displayName, setDisplayName] = useState(
    profile && profile.displayName !== "Você" ? profile.displayName : ""
  );
  const [aiTone, setAiTone] = useState<AiTone>(profile?.aiTone ?? "equilibrado");
  const [aiMemory, setAiMemory] = useState(profile?.aiMemory ?? "");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const appendSnippet = (snippet: string) => {
    setAiMemory((prev) => {
      const trimmed = prev.trimEnd();
      const next = trimmed ? `${trimmed}\n${snippet}` : snippet;
      return next.slice(0, 3000);
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSavedNotice(false);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim() || "Você",
          aiTone,
          aiMemory: aiMemory.trim(),
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Não foi possível salvar suas preferências.");
      }
      await refresh();
      setSavedNotice(true);
      setTimeout(() => {
        setSavedNotice(false);
        onClose();
      }, 650);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao salvar preferências."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--scrim)] p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ciro-memory-title"
        onClick={(e) => e.stopPropagation()}
        className="animate-msg-in flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="flex items-center gap-3">
            <CiroMark size={34} decorative={true} />
            <div>
              <h2
                id="ciro-memory-title"
                className="font-editorial text-xl font-medium text-[var(--ink-primary)]"
              >
                Memória Pessoal do Ciro
              </h2>
              <p className="text-xs text-[var(--ink-secondary)]">
                O Ciro lembra dessas preferências na conversa, na voz, no briefing e nas metas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar memória pessoal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
          >
            <X aria-hidden={true} className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSave}
          className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5"
        >
          {/* Nome */}
          <div>
            <label
              htmlFor="ciro-display-name"
              className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]"
            >
              Como o Ciro deve te chamar
            </label>
            <input
              id="ciro-display-name"
              type="text"
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ex.: Alex"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          {/* Tom de voz */}
          <div>
            <span className="mb-2 block text-xs font-semibold text-[var(--ink-primary)]">
              Tom de voz das respostas
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {TONE_OPTIONS.map((opt) => {
                const selected = aiTone === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAiTone(opt.id)}
                    aria-pressed={selected}
                    className={`rounded-2xl border p-3 text-left transition ${
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-primary)]">
                      <span>{opt.label}</span>
                      {selected && (
                        <Check
                          aria-hidden={true}
                          className="h-3.5 w-3.5 text-[var(--accent)]"
                        />
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[var(--ink-secondary)]">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Memória livre */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="ciro-ai-memory"
                className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]"
              >
                <Brain aria-hidden={true} className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>O que o Ciro deve sempre saber sobre você</span>
              </label>
              <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                {aiMemory.length}/3000
              </span>
            </div>

            <div className="mb-2 flex flex-wrap gap-1.5">
              {MEMORY_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => appendSnippet(chip.snippet)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <textarea
              id="ciro-ai-memory"
              rows={5}
              maxLength={3000}
              value={aiMemory}
              onChange={(e) => setAiMemory(e.target.value)}
              placeholder="Ex.: Trabalho em horário comercial, treino 3 vezes por semana e estou organizando minhas finanças para uma viagem. Prefiro respostas diretas com passos práticos."
              className="w-full resize-y rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-3 text-sm leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--clay-ink)]">
              {errorMsg}
            </div>
          )}

          {savedNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-[var(--sage-border)] bg-[var(--sage-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--sage-ink)]">
              <Sparkles aria-hidden={true} className="h-4 w-4" />
              <span>Memória salva! O Ciro já está usando essas preferências.</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {saving ? (
                <Loader2 aria-hidden={true} className="h-4 w-4 animate-spin" />
              ) : (
                <Check aria-hidden={true} className="h-4 w-4" />
              )}
              <span>{saving ? "Salvando..." : "Salvar memória"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
