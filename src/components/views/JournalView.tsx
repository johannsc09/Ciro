"use client";

import React, { useMemo, useState } from "react";
import { BookOpen, Plus, Search, StickyNote, Trash2 } from "lucide-react";
import { useTony } from "@/context/TonyContext";
import type { JournalEntry, JournalEntryType } from "@/types/domain";

export function JournalView() {
  const { data, patchData, deleteWithUndo } = useTony();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [entryType, setEntryType] = useState<JournalEntryType>("note");
  const [mood, setMood] = useState("focado");
  const [query, setQuery] = useState("");

  const entries = useMemo(() => {
    const all = data?.journalEntries ?? [];
    if (!query.trim()) return all;
    const q = query.toLowerCase();
    return all.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.content.toLowerCase().includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [data?.journalEntries, query]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanContent = content.trim();
    const cleanTitle = title.trim();
    if (!cleanContent) return;

    const tempId = `__tmp_journal_${Date.now()}`;
    const optimistic: JournalEntry = {
      id: tempId,
      userId: data?.profile.userId ?? "local",
      title: cleanTitle,
      content: cleanContent,
      entryType,
      mood,
      tags: [],
      createdAt: new Date().toISOString(),
    };
    setTitle("");
    setContent("");
    patchData((prev) => ({
      ...prev,
      journalEntries: [optimistic, ...prev.journalEntries],
    }));

    try {
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cleanTitle,
          content: cleanContent,
          entryType,
          mood,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const created = (await res.json()) as JournalEntry;
      patchData((prev) => ({
        ...prev,
        journalEntries: prev.journalEntries.map((j) =>
          j.id === tempId ? created : j
        ),
      }));
    } catch {
      patchData((prev) => ({
        ...prev,
        journalEntries: prev.journalEntries.filter((j) => j.id !== tempId),
      }));
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="ciro-reveal ciro-reveal-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              Diário e Anotações
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Registre reflexões do dia, aprendizados e ideias rápidas.
            </p>
          </div>
          <div className="relative">
            <Search
              aria-hidden={true}
              className="absolute left-3 top-3 h-3.5 w-3.5 text-[var(--ink-secondary)]"
            />
            <label htmlFor="journal-search" className="sr-only">
              Buscar notas
            </label>
            <input
              id="journal-search"
              type="text"
              placeholder="Buscar notas..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pl-8 pr-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>
        </div>

        <form
          onSubmit={handleAdd}
          className="ciro-reveal ciro-reveal-2 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="journal-title"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Título (opcional)
              </label>
              <input
                id="journal-title"
                type="text"
                placeholder="Ex.: Ideia nova"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="journal-type"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Tipo de registro
              </label>
              <select
                id="journal-type"
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as JournalEntryType)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
              >
                <option value="note">Anotação Rápida</option>
                <option value="journal">Diário Pessoal</option>
              </select>
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="journal-mood"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Humor
              </label>
              <select
                id="journal-mood"
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
              >
                <option value="motivado">Motivado</option>
                <option value="focado">Focado</option>
                <option value="grato">Grato</option>
                <option value="criativo">Criativo</option>
                <option value="cansado">Cansado</option>
                <option value="neutro">Neutro</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="journal-content"
              className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
            >
              Anotação ou reflexão
            </label>
            <textarea
              id="journal-content"
              rows={3}
              required
              placeholder="Ex.: O que funcionou bem hoje, uma ideia nova ou um aprendizado..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>
          <button
            type="submit"
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            <Plus aria-hidden={true} className="h-3.5 w-3.5" />
            <span>Salvar Registro</span>
          </button>
        </form>

        <div className="ciro-reveal ciro-reveal-3 space-y-3">
          {entries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
              {query.trim()
                ? "Nenhuma anotação encontrada para essa busca."
                : "Nenhuma anotação registrada ainda. Escreva seu primeiro registro acima."}
            </div>
          ) : (
            entries.map((entry) => (
              <article
                key={entry.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {entry.entryType === "journal" ? (
                      <BookOpen
                        aria-hidden={true}
                        className="h-4 w-4 text-[var(--mist-ink)]"
                      />
                    ) : (
                      <StickyNote
                        aria-hidden={true}
                        className="h-4 w-4 text-[var(--sage-ink)]"
                      />
                    )}
                    <span className="font-editorial text-base font-medium text-[var(--ink-primary)]">
                      {entry.title ||
                        (entry.entryType === "journal"
                          ? "Diário"
                          : "Anotação Rápida")}
                    </span>
                    <span className="rounded-md bg-[var(--honey-bg)] px-2 py-0.5 text-[11px] font-semibold capitalize text-[var(--honey-ink)]">
                      {entry.mood}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void deleteWithUndo({ type: "journal", item: entry })
                    }
                    aria-label="Excluir registro"
                    className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                  >
                    <Trash2 aria-hidden={true} className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink-primary)]">
                  {entry.content}
                </p>
                <div className="mt-3 text-xs tabular-nums text-[var(--ink-secondary)]">
                  {new Date(entry.createdAt).toLocaleString("pt-BR")}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
