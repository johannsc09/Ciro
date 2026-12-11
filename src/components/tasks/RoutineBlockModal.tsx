"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Check,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import {
  ROUTINE_COLOR_META,
  ROUTINE_COLOR_VARIANTS,
  ROUTINE_DAYS,
  type RoutineConflict,
} from "@/lib/routine/helpers";
import type {
  HabitWithStats,
  ResolutionBoard,
  ResolutionNode,
  RoutineBlock,
  RoutineColorVariant,
  RoutineDayOfWeek,
} from "@/types/domain";

export interface RoutineModalDefaults {
  dayOfWeek: RoutineDayOfWeek;
  startTime: string;
  endTime: string;
}

interface RoutineBlockModalProps {
  open: boolean;
  editingBlock: RoutineBlock | null;
  defaults: RoutineModalDefaults;
  habits: HabitWithStats[];
  resolutionNodes: ResolutionNode[];
  resolutionBoards: ResolutionBoard[];
  findConflicts: (
    daysOfWeek: RoutineDayOfWeek[],
    startTime: string,
    endTime: string,
    excludeBlockId?: string | null
  ) => RoutineConflict[];
  onClose: () => void;
  onCreate: (payload: {
    daysOfWeek: RoutineDayOfWeek[];
    title: string;
    startTime: string;
    endTime: string;
    colorVariant: RoutineColorVariant;
    notes: string | null;
    linkedHabitId: string | null;
    linkedResolutionId: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdate: (
    blockId: string,
    patch: {
      dayOfWeek: RoutineDayOfWeek;
      title: string;
      startTime: string;
      endTime: string;
      colorVariant: RoutineColorVariant;
      notes: string | null;
      linkedHabitId: string | null;
      linkedResolutionId: string | null;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onDelete?: (block: RoutineBlock) => Promise<void>;
}

export function RoutineBlockModal(props: RoutineBlockModalProps) {
  if (!props.open || typeof document === "undefined") return null;

  const formKey = props.editingBlock
    ? `edit-${props.editingBlock.id}-${props.editingBlock.startTime}-${props.editingBlock.endTime}`
    : `new-${props.defaults.dayOfWeek}-${props.defaults.startTime}-${props.defaults.endTime}`;

  return <RoutineBlockModalContent key={formKey} {...props} />;
}

function RoutineBlockModalContent({
  editingBlock,
  defaults,
  habits,
  resolutionNodes,
  resolutionBoards,
  findConflicts,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: RoutineBlockModalProps) {
  const [title, setTitle] = useState(() => editingBlock?.title ?? "");
  const [startTime, setStartTime] = useState(
    () => editingBlock?.startTime ?? defaults.startTime
  );
  const [endTime, setEndTime] = useState(
    () => editingBlock?.endTime ?? defaults.endTime
  );
  const [colorVariant, setColorVariant] = useState<RoutineColorVariant>(
    () => editingBlock?.colorVariant ?? "peach"
  );
  const [selectedDays, setSelectedDays] = useState<RoutineDayOfWeek[]>(() =>
    editingBlock ? [editingBlock.dayOfWeek] : [defaults.dayOfWeek]
  );
  const [notes, setNotes] = useState(() => editingBlock?.notes ?? "");
  const [linkedHabitId, setLinkedHabitId] = useState<string>(
    () => editingBlock?.linkedHabitId ?? ""
  );
  const [linkedResolutionId, setLinkedResolutionId] = useState<string>(
    () => editingBlock?.linkedResolutionId ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<RoutineConflict[]>([]);

  const boardTitleById = new Map(
    resolutionBoards.map((b) => [b.id, b.title])
  );

  const startTimeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saving, onClose]);

  const isEditing = Boolean(editingBlock);

  const toggleDay = (day: RoutineDayOfWeek) => {
    setConflicts([]);
    setError(null);
    if (isEditing) {
      setSelectedDays([day]);
      return;
    }
    setSelectedDays((prev) => {
      if (prev.includes(day)) {
        return prev.length > 1 ? prev.filter((d) => d !== day) : prev;
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  const applyDayPreset = (days: RoutineDayOfWeek[]) => {
    setConflicts([]);
    setError(null);
    setSelectedDays(days);
  };

  const executeSave = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Informe um título para o bloco.");
      return;
    }
    if (!startTime || !endTime || endTime <= startTime) {
      setError("O horário de término precisa ser maior que o de início.");
      return;
    }
    if (selectedDays.length === 0) {
      setError("Selecione pelo menos um dia da semana.");
      return;
    }

    setSaving(true);
    setError(null);

    const res = editingBlock
      ? await onUpdate(editingBlock.id, {
          dayOfWeek: selectedDays[0],
          title: cleanTitle,
          startTime,
          endTime,
          colorVariant,
          notes: notes.trim() ? notes : null,
          linkedHabitId: linkedHabitId || null,
          linkedResolutionId: linkedResolutionId || null,
        })
      : await onCreate({
          daysOfWeek: selectedDays,
          title: cleanTitle,
          startTime,
          endTime,
          colorVariant,
          notes: notes.trim() ? notes : null,
          linkedHabitId: linkedHabitId || null,
          linkedResolutionId: linkedResolutionId || null,
        });

    setSaving(false);
    if (!res.ok) {
      setError(res.error || "Não foi possível salvar o bloco.");
      return;
    }
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Informe um título para o bloco.");
      return;
    }
    if (!startTime || !endTime || endTime <= startTime) {
      setError("O horário de término precisa ser maior que o de início.");
      return;
    }
    if (selectedDays.length === 0) {
      setError("Selecione pelo menos um dia da semana.");
      return;
    }

    const foundConflicts = findConflicts(
      selectedDays,
      startTime,
      endTime,
      editingBlock?.id ?? null
    );

    if (foundConflicts.length > 0) {
      setConflicts(foundConflicts);
      return;
    }

    await executeSave();
  };

  const handleAdjustTime = () => {
    setConflicts([]);
    startTimeInputRef.current?.focus();
  };

  const handleDeleteClick = async () => {
    if (!editingBlock || !onDelete) return;
    setSaving(true);
    await onDelete(editingBlock);
    setSaving(false);
    onClose();
  };

  const modalTitle = isEditing ? "Editar bloco" : "Novo bloco de rotina";

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={modalTitle}
        onClick={(e) => e.stopPropagation()}
        className="animate-msg-in flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-popover)] sm:rounded-3xl"
      >
        {/* Cabecalho */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-editorial text-lg font-medium text-[var(--ink-primary)] sm:text-xl">
              {modalTitle}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              {isEditing
                ? "Ajuste apenas este dia da semana sem alterar os outros."
                : "Escolha horários, cor e dias em que este bloco se repete."}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label={`Fechar ${modalTitle}`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] disabled:opacity-40"
          >
            <X aria-hidden={true} className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--clay-ink)]"
              >
                {error}
              </div>
            )}

            {/* Alerta de conflito de horario com duas opcoes claras */}
            {conflicts.length > 0 && (
              <div
                role="alert"
                className="space-y-3 rounded-2xl border border-[var(--honey-border)] bg-[var(--honey-bg)] p-3.5 text-xs text-[var(--honey-ink)]"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    aria-hidden={true}
                    className="mt-0.5 h-4 w-4 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-semibold">
                      Conflito de horário encontrado
                    </p>
                    <p className="leading-relaxed">
                      Este horário colide com{" "}
                      {conflicts.length === 1 ? (
                        <strong>
                          {conflicts[0].block.title} ({conflicts[0].dayShort},{" "}
                          {conflicts[0].block.startTime} -{" "}
                          {conflicts[0].block.endTime})
                        </strong>
                      ) : (
                        <>
                          {conflicts.length} blocos existentes:
                        </>
                      )}
                    </p>
                    {conflicts.length > 1 && (
                      <ul className="space-y-0.5 pt-0.5 text-[11px]">
                        {conflicts.slice(0, 4).map((c) => (
                          <li key={c.block.id} className="truncate">
                            - <strong>{c.block.title}</strong> ({c.dayShort},{" "}
                            {c.block.startTime} - {c.block.endTime})
                          </li>
                        ))}
                        {conflicts.length > 4 && (
                          <li>- e mais {conflicts.length - 4}...</li>
                        )}
                      </ul>
                    )}
                    <p className="pt-0.5 text-[11px] opacity-90">
                      Se preferir, você pode sobrepor e exibir os blocos lado a
                      lado na linha do tempo.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleAdjustTime}
                    className="min-h-[36px] flex-1 rounded-xl border border-[var(--honey-border)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--border-strong)]"
                  >
                    Ajustar horário
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void executeSave()}
                    className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    {saving && (
                      <Loader2
                        aria-hidden={true}
                        className="h-3.5 w-3.5 animate-spin"
                      />
                    )}
                    <span>Sobrepor mesmo assim</span>
                  </button>
                </div>
              </div>
            )}

            {/* Titulo */}
            <div className="space-y-1">
              <label
                htmlFor="routine-block-title"
                className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Título do bloco
              </label>
              <input
                id="routine-block-title"
                type="text"
                required
                maxLength={160}
                placeholder="Ex.: Trabalho focado"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
            </div>

            {/* Horario de Inicio e Fim */}
            <div className="grid min-w-0 grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1">
                <label
                  htmlFor="routine-start-time"
                  className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                >
                  Início
                </label>
                <input
                  ref={startTimeInputRef}
                  id="routine-start-time"
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => {
                    setStartTime(e.target.value);
                    setConflicts([]);
                    setError(null);
                  }}
                  className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs tabular-nums text-[var(--ink-primary)]"
                />
              </div>

              <div className="min-w-0 space-y-1">
                <label
                  htmlFor="routine-end-time"
                  className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                >
                  Término
                </label>
                <input
                  id="routine-end-time"
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => {
                    setEndTime(e.target.value);
                    setConflicts([]);
                    setError(null);
                  }}
                  className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs tabular-nums text-[var(--ink-primary)]"
                />
              </div>
            </div>

            {/* Dias da semana */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                  {isEditing ? "Dia da semana" : "Dias da semana"}
                </span>
                {!isEditing && (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => applyDayPreset([1, 2, 3, 4, 5])}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                    >
                      Seg a Sex
                    </button>
                    <button
                      type="button"
                      onClick={() => applyDayPreset([0, 1, 2, 3, 4, 5, 6])}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      onClick={() => applyDayPreset([0, 6])}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                    >
                      Fim de sem.
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {ROUTINE_DAYS.map((d) => {
                  const active = selectedDays.includes(d.day);
                  return (
                    <button
                      key={d.day}
                      type="button"
                      onClick={() => toggleDay(d.day)}
                      aria-pressed={active}
                      className={`flex min-h-[38px] items-center justify-center rounded-xl border text-[11px] font-semibold transition ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
              {!isEditing && selectedDays.length > 1 && (
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Serão criados {selectedDays.length} blocos independentes (um
                  por dia marcado).
                </p>
              )}
            </div>

            {/* Seletor das 6 cores translucidas */}
            <div className="space-y-1.5">
              <span className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                Cor do bloco
              </span>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {ROUTINE_COLOR_VARIANTS.map((variant) => {
                  const meta = ROUTINE_COLOR_META[variant];
                  const active = colorVariant === variant;
                  return (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => setColorVariant(variant)}
                      aria-pressed={active}
                      style={{
                        backgroundColor: meta.bgVar,
                        borderColor: active ? meta.barVar : meta.borderVar,
                        color: meta.inkVar,
                      }}
                      className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                        active ? "ring-1 ring-[var(--accent)]" : "opacity-85 hover:opacity-100"
                      }`}
                    >
                      <span
                        aria-hidden={true}
                        style={{ backgroundColor: meta.barVar }}
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                      />
                      <span className="truncate">{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Vinculos opcionais com Habitos e Resolucoes */}
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <label
                  htmlFor="routine-linked-habit"
                  className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                >
                  Vincular a um Hábito
                </label>
                <select
                  id="routine-linked-habit"
                  value={linkedHabitId}
                  onChange={(e) => setLinkedHabitId(e.target.value)}
                  className="min-h-[42px] w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                >
                  <option value="">Nenhum</option>
                  {habits.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0 space-y-1">
                <label
                  htmlFor="routine-linked-resolution"
                  className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                >
                  Vincular a uma Resolução
                </label>
                <select
                  id="routine-linked-resolution"
                  value={linkedResolutionId}
                  onChange={(e) => setLinkedResolutionId(e.target.value)}
                  className="min-h-[42px] w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                >
                  <option value="">Nenhuma</option>
                  {resolutionNodes.map((node) => {
                    const boardName = boardTitleById.get(node.boardId);
                    return (
                      <option key={node.id} value={node.id}>
                        {node.title}
                        {boardName ? ` (${boardName})` : ""}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {/* Observacoes iniciais */}
            <div className="space-y-1">
              <label
                htmlFor="routine-block-notes"
                className="block px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Observações (opcional)
              </label>
              <textarea
                id="routine-block-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Detalhes ou checklist..."
                className="w-full min-w-0 resize-y rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
            </div>
          </div>

          {/* Rodape */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 sm:px-6">
            <div>
              {isEditing && onDelete && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeleteClick()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--clay-ink)] transition hover:bg-[var(--clay-bg)] disabled:opacity-40"
                >
                  <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Excluir</span>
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
                  <Loader2
                    aria-hidden={true}
                    className="h-3.5 w-3.5 animate-spin"
                  />
                ) : (
                  <Check aria-hidden={true} className="h-3.5 w-3.5" />
                )}
                <span>
                  {saving
                    ? "Salvando..."
                    : isEditing
                      ? "Salvar alterações"
                      : "Salvar bloco"}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
