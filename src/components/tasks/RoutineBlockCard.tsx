"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  FileText,
  Flame,
  GitBranch,
  Loader2,
  Pencil,
} from "lucide-react";
import {
  formatDurationLabel,
  ROUTINE_COLOR_META,
} from "@/lib/routine/helpers";
import { useFormatters } from "@/hooks/useFormatters";
import type { RoutineBlock } from "@/types/domain";

interface RoutineBlockCardProps {
  block: RoutineBlock;
  completed: boolean;
  isSplitColumn: boolean;
  isCurrentNow: boolean;
  linkedHabitName?: string | null;
  linkedResolutionTitle?: string | null;
  onToggleComplete: (blockId: string) => void;
  onEdit?: (block: RoutineBlock) => void;
  onSaveNotes: (blockId: string, notes: string) => Promise<{ ok: boolean }>;
}

export function RoutineBlockCard({
  block,
  completed,
  isSplitColumn,
  isCurrentNow,
  linkedHabitName,
  linkedResolutionTitle,
  onToggleComplete,
  onEdit,
  onSaveNotes,
}: RoutineBlockCardProps) {
  const { formatTimeRange } = useFormatters();
  const [expanded, setExpanded] = useState(false);
  const [notesDraft, setNotesDraft] = useState(block.notes ?? "");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">(
    "idle"
  );

  const lastSavedRef = useRef<string>(block.notes ?? "");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sincroniza quando o bloco e atualizado externamente (ex.: pelo modal de edicao)
  useEffect(() => {
    const incoming = block.notes ?? "";
    if (incoming !== lastSavedRef.current) {
      lastSavedRef.current = incoming;
      setNotesDraft(incoming);
    }
  }, [block.notes]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
    };
  }, []);

  const persistNotes = async (nextValue: string) => {
    if (nextValue === lastSavedRef.current) return;
    if (block.id.startsWith("__tmp_")) return;
    setSaveState("saving");
    const result = await onSaveNotes(block.id, nextValue);
    if (result.ok) {
      lastSavedRef.current = nextValue;
      setSaveState("saved");
      if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
      savedBadgeTimerRef.current = setTimeout(() => {
        setSaveState("idle");
      }, 1800);
    } else {
      setSaveState("error");
    }
  };

  const handleNotesChange = (nextValue: string) => {
    setNotesDraft(nextValue);
    setSaveState("idle");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void persistNotes(nextValue);
    }, 650);
  };

  const handleNotesBlur = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (notesDraft !== lastSavedRef.current) {
      void persistNotes(notesDraft);
    }
  };

  const colorMeta = ROUTINE_COLOR_META[block.colorVariant] ?? ROUTINE_COLOR_META.peach;
  const trimmedNote = notesDraft.trim();
  const durationLabel = formatDurationLabel(block.startTime, block.endTime);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={expanded}
      onClick={() => setExpanded((prev) => !prev)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setExpanded((prev) => !prev);
        }
      }}
      style={{
        backgroundColor: colorMeta.bgVar,
        borderColor: isCurrentNow ? colorMeta.barVar : colorMeta.borderVar,
        borderLeftColor: colorMeta.barVar,
      }}
      className={`group relative w-full min-w-0 overflow-hidden rounded-xl border border-l-[3px] text-left transition-colors ${
        isSplitColumn ? "px-2.5 py-2.5 sm:px-3 sm:py-3" : "px-3.5 py-3"
      } ${completed ? "opacity-75" : ""}`}
    >
      {/* Cabecalho do bloco */}
      <div className="flex min-w-0 items-start gap-2.5">
        {/* Checkbox de conclusao do dia */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleComplete(block.id);
          }}
          aria-pressed={completed}
          aria-label={
            completed
              ? `Desmarcar bloco ${block.title}`
              : `Concluir bloco ${block.title}`
          }
          style={{
            borderColor: completed ? colorMeta.barVar : "var(--border-strong)",
            backgroundColor: completed ? colorMeta.barVar : "var(--bg-surface)",
          }}
          className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition hover:scale-[1.04]"
        >
          {completed && (
            <Check
              aria-hidden={true}
              className="h-3.5 w-3.5 text-[var(--accent-ink)]"
              strokeWidth={3}
            />
          )}
        </button>

        {/* Conteudo principal */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span
              style={{ color: colorMeta.inkVar }}
              className="text-[11px] font-semibold tabular-nums"
            >
              {formatTimeRange(block.startTime, block.endTime)}
            </span>
            {!isSplitColumn && (
              <span className="text-[10px] font-medium tabular-nums text-[var(--ink-muted)]">
                {durationLabel}
              </span>
            )}
            {isCurrentNow && (
              <span
                style={{
                  backgroundColor: colorMeta.barVar,
                }}
                className="rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[var(--accent-ink)]"
              >
                Agora
              </span>
            )}
          </div>

          <h3
            className={`mt-0.5 break-words text-sm font-semibold leading-snug [overflow-wrap:anywhere] ${
              completed
                ? "text-[var(--ink-muted)] line-through"
                : "text-[var(--ink-primary)]"
            } ${isSplitColumn ? "text-[13px]" : "text-sm"}`}
          >
            {block.title}
          </h3>

          {/* Chips discretos de vinculo com Habito / Resolucao */}
          {(linkedHabitName || linkedResolutionTitle) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {linkedHabitName && (
                <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
                  <Flame
                    aria-hidden={true}
                    className="h-2.5 w-2.5 shrink-0 text-[var(--accent)]"
                  />
                  <span className="truncate">{linkedHabitName}</span>
                </span>
              )}
              {linkedResolutionTitle && (
                <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
                  <GitBranch
                    aria-hidden={true}
                    className="h-2.5 w-2.5 shrink-0 text-[var(--sage-ink)]"
                  />
                  <span className="truncate">{linkedResolutionTitle}</span>
                </span>
              )}
            </div>
          )}

          {/* Previa discreta de 1 linha quando recolhido e ha observacoes */}
          {!expanded && trimmedNote.length > 0 && (
            <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
              <FileText
                aria-hidden={true}
                className="h-3 w-3 shrink-0 opacity-75"
              />
              <span className="truncate">{trimmedNote}</span>
            </div>
          )}
        </div>

        {/* Acoes rapidas (editar + chevron) */}
        <div className="flex shrink-0 items-center gap-0.5">
          {onEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(block);
              }}
              aria-label={`Editar bloco ${block.title}`}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition hover:bg-[var(--bg-surface)]/80 hover:text-[var(--ink-primary)]"
            >
              <Pencil aria-hidden={true} className="h-3.5 w-3.5" />
            </button>
          )}
          <span
            aria-hidden={true}
            className={`flex h-6 w-5 items-center justify-center text-[var(--ink-muted)] transition-transform duration-200 ${
              expanded ? "rotate-180" : ""
            }`}
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>

      {/* Area expansivel de observacoes com auto-save (debounce) */}
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          expanded
            ? "mt-3 grid-rows-[1fr] opacity-100"
            : "pointer-events-none grid-rows-[0fr] opacity-0"
        }`}
        aria-hidden={!expanded}
      >
        <div className="overflow-hidden">
          <div
            onClick={(e) => e.stopPropagation()}
            className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`routine-note-${block.id}`}
                className="flex items-center gap-1 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                <FileText aria-hidden={true} className="h-3 w-3" />
                <span>Observações</span>
              </label>

              <span className="flex items-center gap-1 text-[10px] font-medium text-[var(--ink-muted)]">
                {saveState === "saving" && (
                  <>
                    <Loader2
                      aria-hidden={true}
                      className="h-2.5 w-2.5 animate-spin"
                    />
                    <span>Salvando...</span>
                  </>
                )}
                {saveState === "saved" && (
                  <span className="text-[var(--sage-ink)]">Salvo</span>
                )}
                {saveState === "error" && (
                  <span className="text-[var(--clay-ink)]">Erro ao salvar</span>
                )}
              </span>
            </div>

            <textarea
              id={`routine-note-${block.id}`}
              rows={3}
              value={notesDraft}
              onChange={(e) => handleNotesChange(e.target.value)}
              onBlur={handleNotesBlur}
              placeholder="Anotações deste bloco..."
              className="w-full min-w-0 resize-y rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-3 py-2 text-xs leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
