"use client";

import React, { useEffect, useState } from "react";
import {
  Brain,
  Check,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { CiroMark } from "./CiroMark";
import {
  formatCurrencyByPref,
  formatDateByPref,
  formatTimeByPref,
  resolveFormatPrefs,
} from "@/lib/formatters";
import type {
  AiTone,
  CurrencyCodePref,
  DateFormatPref,
  TimeFormatPref,
} from "@/types/domain";

export type CiroPrefsModalTab = "memory" | "settings";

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
    snippet:
      "Minha rotina: acordo às 7h, trabalho/estudo pela manhã e treino no fim do dia.",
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

const DATE_FORMAT_OPTIONS: Array<{
  id: DateFormatPref;
  label: string;
  example: string;
}> = [
  { id: "DD-MM-YYYY", label: "DD-MM-AAAA (Padrão)", example: "11-12-2026" },
  { id: "DD/MM/YYYY", label: "DD/MM/AAAA", example: "11/12/2026" },
  { id: "MM/DD/YYYY", label: "MM/DD/AAAA (EUA)", example: "12/11/2026" },
  { id: "YYYY-MM-DD", label: "AAAA-MM-DD (ISO)", example: "2026-12-11" },
];

const TIME_FORMAT_OPTIONS: Array<{
  id: TimeFormatPref;
  label: string;
  example: string;
}> = [
  { id: "24h", label: "24 horas", example: "14:30" },
  { id: "12h", label: "12 horas (AM/PM)", example: "02:30 PM" },
];

const CURRENCY_OPTIONS: Array<{
  id: CurrencyCodePref;
  label: string;
  example: string;
}> = [
  { id: "BRL", label: "Real (BRL)", example: "R$ 1.250,00" },
  { id: "USD", label: "Dólar (USD)", example: "$1,250.00" },
  { id: "EUR", label: "Euro (EUR)", example: "1.250,00 €" },
  { id: "GBP", label: "Libra (GBP)", example: "£1,250.00" },
];

export function CiroMemoryModal({
  open,
  initialTab = "memory",
  onClose,
}: {
  open: boolean;
  initialTab?: CiroPrefsModalTab;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <CiroMemoryModalContent
      key={initialTab}
      initialTab={initialTab}
      onClose={onClose}
    />
  );
}

function CiroMemoryModalContent({
  initialTab,
  onClose,
}: {
  initialTab: CiroPrefsModalTab;
  onClose: () => void;
}) {
  const { data, updateProfileOptimistic } = useTony();
  const profile = data?.profile;
  const resolved = resolveFormatPrefs(profile);

  const [tab, setTab] = useState<CiroPrefsModalTab>(initialTab);
  const [displayName, setDisplayName] = useState(
    profile && profile.displayName !== "Você" ? profile.displayName : ""
  );
  const [aiTone, setAiTone] = useState<AiTone>(profile?.aiTone ?? "equilibrado");
  const [aiMemory, setAiMemory] = useState(profile?.aiMemory ?? "");

  const [dateFormat, setDateFormat] = useState<DateFormatPref>(
    resolved.dateFormat
  );
  const [timeFormat, setTimeFormat] = useState<TimeFormatPref>(
    resolved.timeFormat
  );
  const [currencyCode, setCurrencyCode] = useState<CurrencyCodePref>(
    resolved.currencyCode
  );
  const [hideZeroCents, setHideZeroCents] = useState<boolean>(
    resolved.hideZeroCents
  );
  const [autoArchiveTasks, setAutoArchiveTasks] = useState<boolean>(
    profile?.autoArchiveTasks ?? true
  );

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
      const result = await updateProfileOptimistic({
        displayName: displayName.trim() || "Você",
        aiTone,
        aiMemory: aiMemory.trim(),
        dateFormat,
        timeFormat,
        currencyCode,
        hideZeroCents,
        autoArchiveTasks,
      });
      if (!result.ok) {
        throw new Error(
          result.error || "Não foi possível salvar suas preferências."
        );
      }
      setSavedNotice(true);
      setTimeout(() => {
        setSavedNotice(false);
        onClose();
      }, 450);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--scrim)] p-3 backdrop-blur-[2px] sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ciro-memory-title"
        onClick={(e) => e.stopPropagation()}
        className="animate-msg-in flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)]"
      >
        <div className="border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <CiroMark size={34} decorative={true} />
              <div className="min-w-0">
                <h2
                  id="ciro-memory-title"
                  className="truncate font-editorial text-xl font-medium text-[var(--ink-primary)]"
                >
                  {tab === "memory"
                    ? "Memória Pessoal do Ciro"
                    : "Configurações do App"}
                </h2>
                <p className="text-xs text-[var(--ink-secondary)]">
                  {tab === "memory"
                    ? "O Ciro lembra dessas preferências na conversa, na voz, no briefing e nas metas."
                    : "Personalize formatos de data, horário, moeda e organização automática."}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar preferências"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
            >
              <X aria-hidden={true} className="h-5 w-5" />
            </button>
          </div>

          {/* Abas: Memoria do Ciro | Configuracoes */}
          <div
            role="tablist"
            className="mt-3.5 grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1 text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "memory"}
              onClick={() => setTab("memory")}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                tab === "memory"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Brain aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Memória do Ciro</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "settings"}
              onClick={() => setTab("settings")}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                tab === "settings"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <SlidersHorizontal aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Configurações</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSave}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-5 overflow-x-hidden overflow-y-auto px-5 py-5 sm:px-6">
            {tab === "memory" ? (
              <>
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
                    Tom das respostas do Ciro
                  </span>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {TONE_OPTIONS.map((opt) => {
                      const active = aiTone === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAiTone(opt.id)}
                          className={`rounded-2xl border p-3 text-left transition ${
                            active
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          <div
                            className={`text-xs font-semibold ${
                              active
                                ? "text-[var(--accent)]"
                                : "text-[var(--ink-primary)]"
                            }`}
                          >
                            {opt.label}
                          </div>
                          <div className="mt-1 text-[11px] leading-snug text-[var(--ink-secondary)]">
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Memória pessoal */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="ciro-memory-text"
                      className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]"
                    >
                      <Brain
                        aria-hidden={true}
                        className="h-3.5 w-3.5 text-[var(--accent)]"
                      />
                      <span>Sobre você e sua rotina</span>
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
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    id="ciro-memory-text"
                    rows={5}
                    maxLength={3000}
                    value={aiMemory}
                    onChange={(e) => setAiMemory(e.target.value)}
                    placeholder="Ex.: Sou designer freelancer, treino às 18h, gosto de resumos curtos..."
                    className="w-full resize-y rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3.5 text-sm leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />

                  <p className="mt-2 flex items-start gap-1.5 text-[11px] text-[var(--ink-muted)]">
                    <Sparkles
                      aria-hidden={true}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                    />
                    <span>
                      Dica: você também pode falar direto no chat ou por voz
                      &ldquo;Ciro, lembre que eu não como carne&rdquo; que ele
                      salva aqui automaticamente.
                    </span>
                  </p>
                </div>
              </>
            ) : (
              <>
                {/* Previa ao vivo */}
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                    Prévia dos formatos
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-medium tabular-nums text-[var(--ink-primary)]">
                    <span>
                      Data: <strong>{formatDateByPref("2026-12-11", dateFormat)}</strong>
                    </span>
                    <span>
                      Hora: <strong>{formatTimeByPref("14:30", timeFormat)}</strong>
                    </span>
                    <span>
                      Valor:{" "}
                      <strong>
                        {formatCurrencyByPref(1250, currencyCode, hideZeroCents)}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Formato de Data */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Formato de datas
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {DATE_FORMAT_OPTIONS.map((opt) => {
                      const active = dateFormat === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDateFormat(opt.id)}
                          className={`rounded-xl border px-3 py-2.5 text-left transition ${
                            active
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          <div
                            className={`text-xs font-semibold ${
                              active
                                ? "text-[var(--accent)]"
                                : "text-[var(--ink-primary)]"
                            }`}
                          >
                            {opt.label}
                          </div>
                          <div className="mt-0.5 text-[11px] tabular-nums text-[var(--ink-secondary)]">
                            Ex.: {opt.example}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Formato de Horario */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Formato de horários
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {TIME_FORMAT_OPTIONS.map((opt) => {
                      const active = timeFormat === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTimeFormat(opt.id)}
                          className={`rounded-xl border px-3 py-2.5 text-left transition ${
                            active
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          <div
                            className={`text-xs font-semibold ${
                              active
                                ? "text-[var(--accent)]"
                                : "text-[var(--ink-primary)]"
                            }`}
                          >
                            {opt.label}
                          </div>
                          <div className="mt-0.5 text-[11px] tabular-nums text-[var(--ink-secondary)]">
                            Ex.: {opt.example}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Formato Financeiro */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Formato financeiro (exibição visual)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {CURRENCY_OPTIONS.map((opt) => {
                      const active = currencyCode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCurrencyCode(opt.id)}
                          className={`rounded-xl border px-3 py-2.5 text-left transition ${
                            active
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          <div
                            className={`text-xs font-semibold ${
                              active
                                ? "text-[var(--accent)]"
                                : "text-[var(--ink-primary)]"
                            }`}
                          >
                            {opt.label}
                          </div>
                          <div className="mt-0.5 text-[11px] tabular-nums text-[var(--ink-secondary)]">
                            Ex.: {opt.example}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <label className="mt-2 flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs text-[var(--ink-primary)]">
                    <input
                      type="checkbox"
                      checked={hideZeroCents}
                      onChange={(e) => setHideZeroCents(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--accent)]"
                    />
                    <span>
                      Ocultar centavos inteiros (,00) quando o valor for redondo
                    </span>
                  </label>
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Altera apenas o símbolo e os separadores exibidos, sem converter câmbio nos seus lançamentos.
                  </p>
                </div>

                {/* Organizacao Automatica de Tarefas */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Organização de Tarefas
                  </span>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3 text-xs text-[var(--ink-primary)]">
                    <input
                      type="checkbox"
                      checked={autoArchiveTasks}
                      onChange={(e) => setAutoArchiveTasks(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                    />
                    <span className="leading-snug">
                      <strong>
                        Arquivar automaticamente tarefas finalizadas de dias anteriores
                      </strong>
                      <span className="mt-0.5 block text-[11px] text-[var(--ink-secondary)]">
                        Move tarefas concluídas ou não concluídas de datas passadas para a gaveta Arquivo na Agenda. Itens arquivados são removidos automaticamente após 30 dias.
                      </span>
                    </span>
                  </label>
                </div>
              </>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--clay-ink)]"
              >
                {errorMsg}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-5 py-4 sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--bg-surface-hover)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-55"
            >
              {saving ? (
                <Loader2 aria-hidden={true} className="h-4 w-4 animate-spin" />
              ) : savedNotice ? (
                <Check aria-hidden={true} className="h-4 w-4" />
              ) : null}
              <span>
                {saving
                  ? "Salvando..."
                  : savedNotice
                    ? "Salvo!"
                    : "Salvar preferências"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
