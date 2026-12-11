"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Cake, Clock } from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { useRoutine } from "@/hooks/useRoutine";
import { useCalendar } from "@/hooks/useCalendar";
import { useFormatters } from "@/hooks/useFormatters";
import {
  formatCountdownMinutes,
  getNowAndNextRoutineBlocks,
  getSaoPauloNowInfo,
  ROUTINE_COLOR_META,
} from "@/lib/routine/helpers";
import { RoutineBlockCard } from "@/components/tasks/RoutineBlockCard";

export function NowRoutineCard() {
  const { openTasksTab } = useTony();
  const {
    blocks,
    habits,
    resolutionNodes,
    isCompletedOnDate,
    toggleBlockCompletion,
    updateBlock,
  } = useRoutine();
  const { events } = useCalendar();
  const { formatTime } = useFormatters();

  const [nowInfo, setNowInfo] = useState(() => getSaoPauloNowInfo());

  useEffect(() => {
    const id = setInterval(() => {
      setNowInfo(getSaoPauloNowInfo());
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  const habitNameById = useMemo(
    () => new Map(habits.map((h) => [h.id, h.name])),
    [habits]
  );
  const resolutionTitleById = useMemo(
    () => new Map(resolutionNodes.map((n) => [n.id, n.title])),
    [resolutionNodes]
  );

  const todayKey = nowInfo.dateKey;
  const [, todayMM, todayDD] = todayKey.split("-");

  const todayBirthdays = useMemo(
    () =>
      events.filter((e) => {
        if (e.kind !== "birthday") return false;
        const [, em, ed] = e.eventDate.split("-");
        return em === todayMM && ed === todayDD;
      }),
    [events, todayDD, todayMM]
  );

  const todaySpecialEvents = useMemo(
    () => events.filter((e) => e.kind === "event" && e.eventDate === todayKey),
    [events, todayKey]
  );

  const { currentBlocks, nextBlocks, minutesUntilNext, todayBlocks } = useMemo(
    () => getNowAndNextRoutineBlocks(blocks, nowInfo),
    [blocks, nowInfo]
  );

  if (
    blocks.length === 0 &&
    todayBirthdays.length === 0 &&
    todaySpecialEvents.length === 0
  ) {
    return null;
  }

  const completedTodayCount = todayBlocks.filter((b) =>
    isCompletedOnDate(b.id, todayKey)
  ).length;
  const allTodayDone =
    todayBlocks.length > 0 && completedTodayCount === todayBlocks.length;

  const handleSaveNotes = async (blockId: string, notes: string) => {
    return updateBlock(blockId, { notes });
  };

  const currentColCount = currentBlocks.length;
  const currentGridClass =
    currentColCount <= 1
      ? "grid-cols-1"
      : currentColCount === 2
        ? "grid-cols-2"
        : currentColCount === 3
          ? "grid-cols-3"
          : "grid-cols-2 sm:grid-cols-4";

  const firstNext = nextBlocks[0] ?? null;
  const firstNextColor = firstNext
    ? ROUTINE_COLOR_META[firstNext.colorVariant] ?? ROUTINE_COLOR_META.peach
    : null;

  return (
    <section
      aria-label="Agenda e rotina em andamento"
      className="ciro-reveal ciro-reveal-4 w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
            <Clock aria-hidden={true} className="h-3.5 w-3.5" />
            <span>Agenda de hoje</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)] sm:text-xl">
              {currentBlocks.length > 0
                ? currentBlocks.length === 1
                  ? "Agora na sua rotina"
                  : `${currentBlocks.length} blocos simultâneos agora`
                : allTodayDone
                  ? "Rotina de hoje concluída"
                  : todayBlocks.length === 0
                    ? "Dia livre na rotina"
                    : "Intervalo livre agora"}
            </h2>
            {todayBlocks.length > 0 && (
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                {completedTodayCount}/{todayBlocks.length} hoje
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => openTasksTab("calendar")}
          className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
        >
          <span>Abrir Calendário</span>
          <ArrowRight aria-hidden={true} className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Aniversarios de hoje */}
      {todayBirthdays.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {todayBirthdays.map((b) => (
            <span
              key={b.id}
              style={{
                backgroundColor: "var(--routine-lavender-bg)",
                borderColor: "var(--routine-lavender-border)",
                color: "var(--routine-lavender-ink)",
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
            >
              <Cake aria-hidden={true} className="h-3.5 w-3.5 shrink-0" />
              <span>{b.title}</span>
            </span>
          ))}
        </div>
      )}

      {/* Bloco(s) atual(is) respeitando layout lado a lado se simultaneos */}
      {currentBlocks.length > 0 && (
        <div className={`mt-3 grid w-full min-w-0 gap-1.5 ${currentGridClass}`}>
          {currentBlocks.map((block) => (
            <RoutineBlockCard
              key={block.id}
              block={block}
              completed={isCompletedOnDate(block.id, todayKey)}
              isSplitColumn={currentBlocks.length > 1}
              isCurrentNow={true}
              linkedHabitName={
                block.linkedHabitId
                  ? habitNameById.get(block.linkedHabitId) ?? null
                  : null
              }
              linkedResolutionTitle={
                block.linkedResolutionId
                  ? resolutionTitleById.get(block.linkedResolutionId) ?? null
                  : null
              }
              onToggleComplete={(blockId) =>
                void toggleBlockCompletion(blockId, todayKey)
              }
              onSaveNotes={handleSaveNotes}
            />
          ))}
        </div>
      )}

      {/* Eventos pontuais de hoje */}
      {todaySpecialEvents.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {todaySpecialEvents.map((ev) => (
            <span
              key={ev.id}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)]"
            >
              {ev.startTime ? `${formatTime(ev.startTime)} · ` : ""}
              {ev.title}
            </span>
          ))}
        </div>
      )}

      {/* Linha discreta com o Proximo Bloco do dia */}
      <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
        {firstNext && firstNextColor && minutesUntilNext !== null ? (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span
                aria-hidden={true}
                style={{ backgroundColor: firstNextColor.barVar }}
                className="h-2 w-2 shrink-0 rounded-full"
              />
              <span className="shrink-0 font-medium text-[var(--ink-muted)]">
                Próximo:
              </span>
              <span className="truncate font-semibold text-[var(--ink-primary)]">
                {firstNext.title}
              </span>
              {nextBlocks.length > 1 && (
                <span className="shrink-0 rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                  +{nextBlocks.length - 1}
                </span>
              )}
              <span className="shrink-0 tabular-nums text-[var(--ink-secondary)]">
                ({formatTime(firstNext.startTime)})
              </span>
            </div>
            <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--accent)]">
              {formatCountdownMinutes(minutesUntilNext)}
            </span>
          </>
        ) : (
          <span className="text-[11px] text-[var(--ink-muted)]">
            {todayBlocks.length === 0
              ? "Nenhum bloco recorrente para hoje. Abra o Calendário para planejar."
              : allTodayDone
                ? "Todos os blocos previstos para hoje já foram concluídos."
                : "Sem mais blocos agendados para o restante de hoje."}
          </span>
        )}
      </div>
    </section>
  );
}
