"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Clock,
  ListPlus,
  Loader2,
  Plus,
  Wallet,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { useRoutine } from "@/hooks/useRoutine";
import {
  buildDayTimelineSegments,
  formatDurationLabel,
  formatShortDateBR,
  getDateKeyForDayInCurrentWeek,
  getPassiveFinanceAlertsForDate,
  getSaoPauloNowInfo,
  minutesToTime,
  ROUTINE_DAYS,
  timeToMinutes,
} from "@/lib/routine/helpers";
import type { RoutineBlock, RoutineDayOfWeek } from "@/types/domain";
import { RoutineBlockCard } from "./RoutineBlockCard";
import {
  RoutineBlockModal,
  type RoutineModalDefaults,
} from "./RoutineBlockModal";

function formatBRL(v: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(v);
}

function NowIndicatorLine({ timeLabel }: { timeLabel: string }) {
  return (
    <div
      aria-label={`Horário atual: ${timeLabel}`}
      className="flex w-full min-w-0 items-center gap-2 py-1"
    >
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[var(--accent-ink)]">
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
        <span>Agora {timeLabel}</span>
      </span>
      <div className="h-[1.5px] flex-1 rounded-full bg-[var(--accent)]/75" />
    </div>
  );
}

export function WeeklyRoutinePanel() {
  const { data, openFinancesTab, setTasksSubTab } = useTony();
  const {
    blocks,
    habits,
    resolutionNodes,
    resolutionBoards,
    getBlocksForDay,
    isCompletedOnDate,
    findConflicts,
    createBlocks,
    updateBlock,
    toggleBlockCompletion,
    sendDayToTaskList,
    deleteBlock,
  } = useRoutine();

  const [nowInfo, setNowInfo] = useState(() => getSaoPauloNowInfo());
  const [selectedDay, setSelectedDay] = useState<RoutineDayOfWeek>(
    () => getSaoPauloNowInfo().dayOfWeek
  );
  const [sendingToList, setSendingToList] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    kind: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<RoutineBlock | null>(null);
  const [modalDefaults, setModalDefaults] = useState<RoutineModalDefaults>(() => ({
    dayOfWeek: getSaoPauloNowInfo().dayOfWeek,
    startTime: "09:00",
    endTime: "10:00",
  }));

  // Atualiza a linha de horario "Agora" a cada 30s
  useEffect(() => {
    const id = setInterval(() => {
      setNowInfo(getSaoPauloNowInfo());
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  const isToday = selectedDay === nowInfo.dayOfWeek;
  const selectedDateKey = useMemo(
    () => getDateKeyForDayInCurrentWeek(selectedDay),
    [selectedDay]
  );

  const dayMeta = ROUTINE_DAYS[selectedDay];
  const dayBlocks = useMemo(
    () => getBlocksForDay(selectedDay),
    [getBlocksForDay, selectedDay]
  );
  const segments = useMemo(
    () => buildDayTimelineSegments(dayBlocks),
    [dayBlocks]
  );

  const dayCountByWeekday = useMemo(() => {
    const counts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    for (const b of blocks) {
      counts[b.dayOfWeek] = (counts[b.dayOfWeek] ?? 0) + 1;
    }
    return counts;
  }, [blocks]);

  const completedCount = useMemo(
    () =>
      dayBlocks.filter((b) => isCompletedOnDate(b.id, selectedDateKey)).length,
    [dayBlocks, isCompletedOnDate, selectedDateKey]
  );

  const habitNameById = useMemo(
    () => new Map(habits.map((h) => [h.id, h.name])),
    [habits]
  );
  const resolutionTitleById = useMemo(
    () => new Map(resolutionNodes.map((n) => [n.id, n.title])),
    [resolutionNodes]
  );

  // Alertas passivos do financeiro vencendo na data selecionada
  const financeAlerts = useMemo(
    () =>
      getPassiveFinanceAlertsForDate({
        dateKey: selectedDateKey,
        subscriptions: data?.subscriptions ?? [],
        billPayments: data?.billPayments ?? [],
        creditCards: data?.creditCards ?? [],
        cardInvoices: data?.cardInvoices ?? [],
        tasks: data?.tasks ?? [],
      }),
    [
      data?.billPayments,
      data?.cardInvoices,
      data?.creditCards,
      data?.subscriptions,
      data?.tasks,
      selectedDateKey,
    ]
  );

  const handleSendToList = async () => {
    if (dayBlocks.length === 0 || sendingToList) return;
    setSendingToList(true);
    setSyncFeedback(null);
    const res = await sendDayToTaskList(selectedDay, selectedDateKey);
    setSendingToList(false);
    if (!res.ok) {
      setSyncFeedback({
        kind: "error",
        text: res.error || "Não foi possível enviar para a Lista.",
      });
      return;
    }
    if (res.createdCount === 0) {
      setSyncFeedback({
        kind: "info",
        text: "Os blocos deste dia já estão na aba Lista.",
      });
      return;
    }
    setSyncFeedback({
      kind: "success",
      text:
        res.createdCount === 1
          ? "1 bloco enviado para a aba Lista."
          : `${res.createdCount} blocos enviados para a aba Lista.`,
    });
  };

  const progressPercent =
    dayBlocks.length > 0
      ? Math.round((completedCount / dayBlocks.length) * 100)
      : 0;

  // Sugere o proximo horario livre para o botao principal "+ Bloco"
  const suggestNextSlot = (): { startTime: string; endTime: string } => {
    if (dayBlocks.length === 0) {
      return { startTime: "09:00", endTime: "10:00" };
    }
    const lastEnd = Math.max(...dayBlocks.map((b) => timeToMinutes(b.endTime)));
    const startMin = Math.min(22 * 60 + 30, lastEnd);
    const endMin = Math.min(23 * 60 + 30, startMin + 60);
    return {
      startTime: minutesToTime(startMin),
      endTime: minutesToTime(Math.max(startMin + 30, endMin)),
    };
  };

  const openCreateModal = (slot?: { startTime: string; endTime: string }) => {
    const picked = slot ?? suggestNextSlot();
    setEditingBlock(null);
    setModalDefaults({
      dayOfWeek: selectedDay,
      startTime: picked.startTime,
      endTime: picked.endTime,
    });
    setModalOpen(true);
  };

  const openEditModal = (block: RoutineBlock) => {
    setEditingBlock(block);
    setModalDefaults({
      dayOfWeek: block.dayOfWeek,
      startTime: block.startTime,
      endTime: block.endTime,
    });
    setModalOpen(true);
  };

  const handleSaveNotes = async (blockId: string, notes: string) => {
    return updateBlock(blockId, { notes });
  };

  // Posicao exata da linha "Agora" na timeline quando visualizando hoje
  let nowPosition:
    | { kind: "before-all" }
    | { kind: "after-all" }
    | { kind: "inside"; segmentId: string }
    | null = null;
  if (isToday && segments.length > 0) {
    const nowMin = nowInfo.currentMinutes;
    const first = segments[0];
    const last = segments[segments.length - 1];
    if (nowMin < first.startMin) {
      nowPosition = { kind: "before-all" };
    } else if (nowMin >= last.endMin) {
      nowPosition = { kind: "after-all" };
    } else {
      for (const seg of segments) {
        if (nowMin >= seg.startMin && nowMin < seg.endMin) {
          nowPosition = { kind: "inside", segmentId: seg.id };
          break;
        }
      }
    }
  }

  const firstCluster = segments[0];
  const lastCluster = segments[segments.length - 1];

  return (
    <div className="w-full min-w-0 space-y-4 overflow-x-hidden">
      {/* Seletor de Dias da Semana (Dom a Sab) com indicador no dia atual */}
      <div className="ciro-reveal ciro-reveal-2 w-full min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 sm:p-2.5">
        <div
          role="tablist"
          aria-label="Dias da semana"
          className="grid w-full min-w-0 grid-cols-7 gap-1 sm:gap-1.5"
        >
          {ROUTINE_DAYS.map((d) => {
            const isSelected = selectedDay === d.day;
            const isDayToday = nowInfo.dayOfWeek === d.day;
            const count = dayCountByWeekday[d.day] ?? 0;

            return (
              <button
                key={d.day}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`${d.full}${isDayToday ? " (hoje)" : ""}`}
                onClick={() => {
                  setSelectedDay(d.day);
                  setSyncFeedback(null);
                }}
                className={`relative flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-center transition ${
                  isSelected
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] shadow-xs"
                    : "border-transparent bg-transparent text-[var(--ink-secondary)] hover:border-[var(--border-subtle)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span className="text-xs font-semibold leading-none">
                  {d.short}
                </span>
                <div className="flex items-center gap-1">
                  {isDayToday && (
                    <span
                      title="Hoje"
                      className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                    />
                  )}
                  {count > 0 && (
                    <span
                      className={`text-[10px] font-medium tabular-nums leading-none ${
                        isSelected
                          ? "text-[var(--accent)]"
                          : "text-[var(--ink-muted)]"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                  {!isDayToday && count === 0 && (
                    <span className="h-1.5 w-1.5 opacity-0" aria-hidden={true} />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Cabecalho do dia selecionado + progresso + botao + Bloco */}
      <div className="ciro-reveal ciro-reveal-2 flex w-full min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)] sm:text-xl">
              {dayMeta.full}
            </h2>
            <span className="text-xs tabular-nums text-[var(--ink-muted)]">
              {formatShortDateBR(selectedDateKey)}
            </span>
            {isToday && (
              <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                Hoje
              </span>
            )}
          </div>

          {dayBlocks.length > 0 ? (
            <div className="mt-1.5 flex items-center gap-2.5">
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--bg-subtle)] sm:w-32">
                <div
                  style={{ width: `${progressPercent}%` }}
                  className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
                />
              </div>
              <span className="text-[11px] font-medium tabular-nums text-[var(--ink-secondary)]">
                {completedCount} de {dayBlocks.length}{" "}
                {dayBlocks.length === 1 ? "bloco concluído" : "blocos concluídos"}
              </span>
            </div>
          ) : (
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Monte os blocos de horário recorrentes para este dia.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dayBlocks.length > 0 && (
            <button
              type="button"
              disabled={sendingToList}
              onClick={() => void handleSendToList()}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-55"
            >
              {sendingToList ? (
                <Loader2
                  aria-hidden={true}
                  className="h-3.5 w-3.5 animate-spin"
                />
              ) : (
                <ListPlus aria-hidden={true} className="h-3.5 w-3.5" />
              )}
              <span>Enviar para Lista</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] shadow-xs transition hover:bg-[var(--accent-hover)]"
          >
            <Plus aria-hidden={true} className="h-3.5 w-3.5" />
            <span>Bloco</span>
          </button>
        </div>
      </div>

      {/* Feedback de envio para a aba Lista */}
      {syncFeedback && (
        <div
          role="status"
          className={`flex w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            syncFeedback.kind === "error"
              ? "border-[var(--clay-border)] bg-[var(--clay-bg)] text-[var(--clay-ink)]"
              : syncFeedback.kind === "success"
                ? "border-[var(--sage-border)] bg-[var(--sage-bg)] text-[var(--sage-ink)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
          }`}
        >
          <span className="font-medium">{syncFeedback.text}</span>
          {syncFeedback.kind !== "error" && (
            <button
              type="button"
              onClick={() => setTasksSubTab("list")}
              className="inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline"
            >
              <span>Ver na Lista</span>
              <ArrowRight aria-hidden={true} className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {/* Timeline Vertical */}
      <div className="ciro-reveal ciro-reveal-3 w-full min-w-0 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-5">
        {/* Alertas passivos do financeiro vencendo na data selecionada */}
        {financeAlerts.length > 0 && (
          <div
            aria-label="Lembretes financeiros do dia"
            className="flex w-full min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[var(--honey-border)] bg-[var(--honey-bg)] px-3 py-2 text-xs text-[var(--honey-ink)]"
          >
            <Wallet aria-hidden={true} className="h-3.5 w-3.5 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
              {financeAlerts.map((alert) => {
                const whenText = isToday
                  ? "vence hoje"
                  : `vence em ${formatShortDateBR(selectedDateKey)}`;
                const amountText =
                  typeof alert.amount === "number" && alert.amount > 0
                    ? ` (${formatBRL(alert.amount)})`
                    : "";
                return (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => {
                      if (alert.kind === "bill") {
                        openFinancesTab("bills");
                      } else if (alert.kind === "card") {
                        openFinancesTab("cards");
                      } else {
                        setTasksSubTab("list");
                      }
                    }}
                    className="inline-flex max-w-full items-center gap-1 rounded-lg bg-[var(--bg-surface)]/75 px-2 py-0.5 text-left text-[11px] font-semibold text-[var(--honey-ink)] transition hover:bg-[var(--bg-surface)]"
                  >
                    <span className="truncate">
                      Lembrete financeiro: {alert.title}
                      {amountText} {whenText}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {dayBlocks.length === 0 ? (
          <div className="space-y-4 py-6 text-center">
            {isToday && <NowIndicatorLine timeLabel={nowInfo.currentTimeLabel} />}

            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--accent)]">
              <Clock aria-hidden={true} className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="font-editorial text-base font-medium text-[var(--ink-primary)]">
                Dia livre por enquanto
              </p>
              <p className="mx-auto max-w-sm text-xs leading-relaxed text-[var(--ink-secondary)]">
                Adicione blocos de rotina para {dayMeta.full.toLowerCase()} e
                acompanhe seu ritmo ao longo da semana.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateModal({ startTime: "09:00", endTime: "10:00" })}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Plus aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Criar primeiro bloco</span>
            </button>
          </div>
        ) : (
          <div className="w-full min-w-0 space-y-2.5">
            {/* Linha "Agora" antes do primeiro bloco */}
            {nowPosition?.kind === "before-all" && (
              <NowIndicatorLine timeLabel={nowInfo.currentTimeLabel} />
            )}

            {/* Slot clicavel antes do primeiro bloco, se houver espaco util pela manha */}
            {firstCluster && firstCluster.startMin >= 7 * 60 && (
              <button
                type="button"
                onClick={() =>
                  openCreateModal({
                    startTime: minutesToTime(
                      Math.max(6 * 60, firstCluster.startMin - 60)
                    ),
                    endTime: firstCluster.startTime,
                  })
                }
                className="group flex min-h-[34px] w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)]/45 px-3 py-1.5 text-[11px] text-[var(--ink-muted)] transition hover:border-[var(--accent)]/60 hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)]"
              >
                <span className="truncate tabular-nums">
                  Livre antes das {firstCluster.startTime}
                </span>
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition group-hover:bg-[var(--accent-soft)] group-hover:text-[var(--accent)]">
                  <Plus aria-hidden={true} className="h-3 w-3" />
                </span>
              </button>
            )}

            {/* Segmentos da timeline: clusters de blocos + intervalos livres */}
            {segments.map((segment) => {
              if (segment.type === "gap") {
                const nowInsideGap =
                  nowPosition?.kind === "inside" &&
                  nowPosition.segmentId === segment.id;

                return (
                  <div key={segment.id} className="w-full min-w-0 space-y-1.5">
                    {nowInsideGap && (
                      <NowIndicatorLine timeLabel={nowInfo.currentTimeLabel} />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        openCreateModal({
                          startTime: segment.startTime,
                          endTime: segment.endTime,
                        })
                      }
                      aria-label={`Adicionar bloco no intervalo livre de ${segment.startTime} até ${segment.endTime}`}
                      className="group flex min-h-[38px] w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 px-3 py-2 text-[11px] text-[var(--ink-muted)] transition hover:border-[var(--accent)]/70 hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 font-semibold tabular-nums text-[var(--ink-secondary)]">
                          {segment.startTime} - {segment.endTime}
                        </span>
                        <span className="truncate">
                          {formatDurationLabel(segment.startTime, segment.endTime)}{" "}
                          livre
                        </span>
                      </div>
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition group-hover:border-[var(--accent)] group-hover:bg-[var(--accent-soft)] group-hover:text-[var(--accent)]">
                        <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  </div>
                );
              }

              // Cluster de 1 bloco (100% largura) ou 2+ blocos simultaneos (split columns)
              const colCount = segment.columns.length;
              const isSplit = colCount > 1;
              const nowInsideCluster =
                nowPosition?.kind === "inside" &&
                nowPosition.segmentId === segment.id;

              const gridColsClass =
                colCount === 1
                  ? "grid-cols-1"
                  : colCount === 2
                    ? "grid-cols-2"
                    : colCount === 3
                      ? "grid-cols-3"
                      : "grid-cols-2 sm:grid-cols-4";

              return (
                <div key={segment.id} className="w-full min-w-0 space-y-1.5">
                  {nowInsideCluster && (
                    <NowIndicatorLine timeLabel={nowInfo.currentTimeLabel} />
                  )}

                  <div className="flex w-full min-w-0 items-stretch gap-2.5 sm:gap-3">
                    {/* Marcador de horario lateral */}
                    <div className="hidden w-12 shrink-0 flex-col items-end pt-2.5 text-right sm:flex">
                      <span className="text-[11px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                        {segment.startTime}
                      </span>
                      <span className="mt-auto pb-2 text-[10px] tabular-nums text-[var(--ink-muted)]">
                        {segment.endTime}
                      </span>
                    </div>

                    {/* Colunas de blocos (100% ou lado a lado com largura igual) */}
                    <div
                      className={`grid min-w-0 flex-1 gap-1.5 ${gridColsClass}`}
                    >
                      {segment.columns.map((colBlocks, colIdx) => (
                        <div
                          key={`${segment.id}-col-${colIdx}`}
                          className="flex min-w-0 flex-col gap-1.5"
                        >
                          {colBlocks.map((block) => {
                            const bStart = timeToMinutes(block.startTime);
                            const bEnd = timeToMinutes(block.endTime);
                            const isBlockActiveNow =
                              isToday &&
                              nowInfo.currentMinutes >= bStart &&
                              nowInfo.currentMinutes < bEnd;

                            return (
                              <RoutineBlockCard
                                key={block.id}
                                block={block}
                                completed={isCompletedOnDate(
                                  block.id,
                                  selectedDateKey
                                )}
                                isSplitColumn={isSplit}
                                isCurrentNow={isBlockActiveNow}
                                linkedHabitName={
                                  block.linkedHabitId
                                    ? habitNameById.get(block.linkedHabitId) ??
                                      null
                                    : null
                                }
                                linkedResolutionTitle={
                                  block.linkedResolutionId
                                    ? resolutionTitleById.get(
                                        block.linkedResolutionId
                                      ) ?? null
                                    : null
                                }
                                onToggleComplete={(blockId) =>
                                  void toggleBlockCompletion(
                                    blockId,
                                    selectedDateKey
                                  )
                                }
                                onEdit={openEditModal}
                                onSaveNotes={handleSaveNotes}
                              />
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Slot clicavel apos o ultimo bloco */}
            {lastCluster && lastCluster.endMin <= 22 * 60 + 30 && (
              <button
                type="button"
                onClick={() =>
                  openCreateModal({
                    startTime: lastCluster.endTime,
                    endTime: minutesToTime(
                      Math.min(23 * 60 + 30, lastCluster.endMin + 60)
                    ),
                  })
                }
                className="group flex min-h-[34px] w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)]/45 px-3 py-1.5 text-[11px] text-[var(--ink-muted)] transition hover:border-[var(--accent)]/60 hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)]"
              >
                <span className="truncate tabular-nums">
                  Livre após {lastCluster.endTime}
                </span>
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition group-hover:bg-[var(--accent-soft)] group-hover:text-[var(--accent)]">
                  <Plus aria-hidden={true} className="h-3 w-3" />
                </span>
              </button>
            )}

            {/* Linha "Agora" apos o ultimo bloco */}
            {nowPosition?.kind === "after-all" && (
              <NowIndicatorLine timeLabel={nowInfo.currentTimeLabel} />
            )}
          </div>
        )}
      </div>

      {/* Modal / Bottom Sheet via Portal (fora de .ciro-reveal) */}
      <RoutineBlockModal
        open={modalOpen}
        editingBlock={editingBlock}
        defaults={modalDefaults}
        habits={habits}
        resolutionNodes={resolutionNodes}
        resolutionBoards={resolutionBoards}
        findConflicts={findConflicts}
        onClose={() => setModalOpen(false)}
        onCreate={createBlocks}
        onUpdate={updateBlock}
        onDelete={deleteBlock}
      />
    </div>
  );
}
