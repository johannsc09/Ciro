"use client";

import { useCallback, useMemo } from "react";
import { useTony } from "@/context/TonyContext";
import {
  findRoutineConflicts,
  getSaoPauloNowInfo,
  normalizeTimeHHMM,
  type RoutineConflict,
} from "@/lib/routine/helpers";
import {
  countOccurrencesBeforeDate,
  getRoutineBlockRule,
  getWeekdayForDateKey,
  shiftDateKey,
} from "@/lib/recurrence";
import type {
  HabitWithStats,
  RecurrenceDeleteScope,
  RecurrenceEditScope,
  RecurrenceFields,
  ResolutionBoard,
  ResolutionNode,
  RoutineBlock,
  RoutineBlockLog,
  RoutineColorVariant,
  RoutineDayOfWeek,
} from "@/types/domain";

export interface CreateRoutineBlocksPayload extends Partial<RecurrenceFields> {
  daysOfWeek?: RoutineDayOfWeek[];
  title: string;
  startTime: string;
  endTime: string;
  colorVariant: RoutineColorVariant;
  notes?: string | null;
  linkedHabitId?: string | null;
  linkedResolutionId?: string | null;
}

export interface UpdateRoutineBlockPayload extends Partial<RecurrenceFields> {
  dayOfWeek?: RoutineDayOfWeek;
  title?: string;
  startTime?: string;
  endTime?: string;
  colorVariant?: RoutineColorVariant;
  notes?: string | null;
  linkedHabitId?: string | null;
  linkedResolutionId?: string | null;
}

export interface RoutineMutationResult {
  ok: boolean;
  error?: string;
}

interface ToggleRoutineApiResponse {
  log: RoutineBlockLog;
  pointsDelta: number;
  linkedPointsDelta: number;
  dailyBonusAwarded: number;
  linkedHabitSynced?: { habitId: string; completed: boolean } | null;
  linkedResolutionSynced?: { nodeId: string; completed: boolean } | null;
  error?: string;
}

function applyHabitToggleToStats(
  habit: HabitWithStats,
  dateKey: string,
  completed: boolean,
  todayKey: string
): HabitWithStats {
  const dateSet = new Set(habit.completedDates);
  if (completed) {
    dateSet.add(dateKey);
  } else {
    dateSet.delete(dateKey);
  }
  const sortedDates = Array.from(dateSet).sort();
  const completedToday = dateSet.has(todayKey);
  const yesterday = shiftDateKey(todayKey, -1);
  let streak = 0;
  let cursor = completedToday
    ? todayKey
    : dateSet.has(yesterday)
      ? yesterday
      : "";
  while (cursor && dateSet.has(cursor)) {
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return {
    ...habit,
    completedDates: sortedDates,
    completedToday,
    streak,
  };
}

function extractRecurrenceSnapshot(b: RoutineBlock): Partial<RecurrenceFields> {
  return {
    seriesId: b.seriesId ?? null,
    recurrenceFrequency: b.recurrenceFrequency ?? "weekly",
    recurrenceInterval: b.recurrenceInterval ?? 1,
    recurrenceWeekdays: b.recurrenceWeekdays ?? [b.dayOfWeek],
    recurrenceStartDate: b.recurrenceStartDate ?? null,
    recurrenceEndType: b.recurrenceEndType ?? "never",
    recurrenceEndDate: b.recurrenceEndDate ?? null,
    recurrenceCount: b.recurrenceCount ?? null,
    recurrenceDurationValue: b.recurrenceDurationValue ?? null,
    recurrenceDurationUnit: b.recurrenceDurationUnit ?? null,
    recurrenceExcludedDates: [...(b.recurrenceExcludedDates ?? [])],
  };
}

export function useRoutine() {
  const {
    data,
    patchData,
    deleteWithUndo,
    showUndoAction,
    refresh,
    refreshRewards,
    showRewardToast,
  } = useTony();

  const blocks = useMemo<RoutineBlock[]>(
    () => data?.routineBlocks ?? [],
    [data?.routineBlocks]
  );
  const logs = useMemo<RoutineBlockLog[]>(
    () => data?.routineBlockLogs ?? [],
    [data?.routineBlockLogs]
  );
  const habits = useMemo<HabitWithStats[]>(
    () => data?.habits ?? [],
    [data?.habits]
  );
  const resolutionNodes = useMemo<ResolutionNode[]>(
    () => data?.resolutionNodes ?? [],
    [data?.resolutionNodes]
  );
  const resolutionBoards = useMemo<ResolutionBoard[]>(
    () => data?.resolutionBoards ?? [],
    [data?.resolutionBoards]
  );

  const completedMap = useMemo(() => {
    const map = new Map<string, RoutineBlockLog>();
    for (const log of logs) {
      map.set(`${log.blockId}::${log.date}`, log);
    }
    return map;
  }, [logs]);

  const getBlocksForDay = useCallback(
    (dayOfWeek: RoutineDayOfWeek): RoutineBlock[] =>
      blocks.filter((b) => {
        if (b.recurrenceFrequency === "daily") return true;
        if (b.recurrenceWeekdays && b.recurrenceWeekdays.length > 0) {
          return b.recurrenceWeekdays.includes(dayOfWeek);
        }
        return b.dayOfWeek === dayOfWeek;
      }),
    [blocks]
  );

  const isCompletedOnDate = useCallback(
    (blockId: string, dateKey: string): boolean => {
      return Boolean(completedMap.get(`${blockId}::${dateKey}`)?.completed);
    },
    [completedMap]
  );

  const findConflicts = useCallback(
    (
      daysOfWeek: RoutineDayOfWeek[],
      startTime: string,
      endTime: string,
      excludeBlockId?: string | null
    ): RoutineConflict[] =>
      findRoutineConflicts(blocks, daysOfWeek, startTime, endTime, excludeBlockId),
    [blocks]
  );

  const createBlocks = useCallback(
    async (
      payload: CreateRoutineBlocksPayload
    ): Promise<RoutineMutationResult> => {
      const cleanTitle = payload.title.trim();
      const startTime = normalizeTimeHHMM(payload.startTime);
      const endTime = normalizeTimeHHMM(payload.endTime);
      const freq =
        payload.recurrenceFrequency && payload.recurrenceFrequency !== "none"
          ? payload.recurrenceFrequency
          : "weekly";
      const startDate =
        payload.recurrenceStartDate ?? getSaoPauloNowInfo().dateKey;
      const fallbackWd = getWeekdayForDateKey(startDate);
      const rawDays =
        payload.recurrenceWeekdays && payload.recurrenceWeekdays.length > 0
          ? payload.recurrenceWeekdays
          : payload.daysOfWeek && payload.daysOfWeek.length > 0
            ? payload.daysOfWeek
            : [fallbackWd];
      const uniqueDays = Array.from(new Set(rawDays)).sort((a, b) => a - b);

      if (!cleanTitle || endTime <= startTime) {
        return { ok: false, error: "Dados do bloco inválidos." };
      }

      const nowIso = new Date().toISOString();
      const userId = data?.profile.userId ?? "local";
      const tempId = `__tmp_routine_${Date.now()}`;
      const optimisticBlock: RoutineBlock = {
        id: tempId,
        userId,
        dayOfWeek: uniqueDays[0] ?? fallbackWd,
        title: cleanTitle,
        startTime,
        endTime,
        colorVariant: payload.colorVariant,
        notes: payload.notes?.trim() ? payload.notes : null,
        linkedHabitId: payload.linkedHabitId ?? null,
        linkedResolutionId: payload.linkedResolutionId ?? null,
        seriesId: payload.seriesId ?? null,
        recurrenceFrequency: freq,
        recurrenceInterval: payload.recurrenceInterval ?? 1,
        recurrenceWeekdays: freq === "weekly" ? uniqueDays : null,
        recurrenceStartDate: startDate,
        recurrenceEndType: payload.recurrenceEndType ?? "never",
        recurrenceEndDate: payload.recurrenceEndDate ?? null,
        recurrenceCount: payload.recurrenceCount ?? null,
        recurrenceDurationValue: payload.recurrenceDurationValue ?? null,
        recurrenceDurationUnit: payload.recurrenceDurationUnit ?? null,
        recurrenceExcludedDates: payload.recurrenceExcludedDates ?? [],
        createdAt: nowIso,
      };

      patchData((prev) => ({
        ...prev,
        routineBlocks: [...(prev.routineBlocks ?? []), optimisticBlock],
      }));

      try {
        const res = await fetch("/api/routine", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            daysOfWeek: uniqueDays,
            title: cleanTitle,
            startTime,
            endTime,
            recurrenceFrequency: freq,
            recurrenceWeekdays: freq === "weekly" ? uniqueDays : null,
            recurrenceStartDate: startDate,
          }),
        });
        const body = (await res.json()) as {
          blocks?: RoutineBlock[];
          error?: string;
        };
        if (!res.ok || !Array.isArray(body.blocks)) {
          throw new Error(body.error || "Não foi possível salvar o bloco.");
        }
        const createdBlocks = body.blocks;
        patchData((prev) => ({
          ...prev,
          routineBlocks: [
            ...(prev.routineBlocks ?? []).filter((b) => b.id !== tempId),
            ...createdBlocks,
          ],
        }));
        return { ok: true };
      } catch (err) {
        patchData((prev) => ({
          ...prev,
          routineBlocks: (prev.routineBlocks ?? []).filter(
            (b) => b.id !== tempId
          ),
        }));
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Não foi possível salvar o bloco.",
        };
      }
    },
    [data?.profile.userId, patchData]
  );

  const updateBlock = useCallback(
    async (
      blockId: string,
      patch: UpdateRoutineBlockPayload
    ): Promise<RoutineMutationResult> => {
      const snapshot = blocks.find((b) => b.id === blockId);
      if (!snapshot) return { ok: false, error: "Bloco não encontrado." };

      const optimisticNext: RoutineBlock = {
        ...snapshot,
        ...patch,
        ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
        ...(patch.startTime !== undefined
          ? { startTime: normalizeTimeHHMM(patch.startTime) }
          : {}),
        ...(patch.endTime !== undefined
          ? { endTime: normalizeTimeHHMM(patch.endTime) }
          : {}),
        ...(patch.notes !== undefined
          ? { notes: patch.notes?.trim() ? patch.notes : null }
          : {}),
      };

      patchData((prev) => ({
        ...prev,
        routineBlocks: (prev.routineBlocks ?? []).map((b) =>
          b.id === blockId ? optimisticNext : b
        ),
      }));

      try {
        const res = await fetch(`/api/routine/${blockId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const body = (await res.json()) as RoutineBlock & { error?: string };
        if (!res.ok) {
          throw new Error(body.error || "Não foi possível atualizar o bloco.");
        }
        patchData((prev) => ({
          ...prev,
          routineBlocks: (prev.routineBlocks ?? []).map((b) =>
            b.id === blockId ? body : b
          ),
        }));
        return { ok: true };
      } catch (err) {
        patchData((prev) => ({
          ...prev,
          routineBlocks: (prev.routineBlocks ?? []).map((b) =>
            b.id === blockId ? snapshot : b
          ),
        }));
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Não foi possível atualizar o bloco.",
        };
      }
    },
    [blocks, patchData]
  );

  const toggleBlockCompletion = useCallback(
    async (blockId: string, dateKey: string): Promise<void> => {
      if (blockId.startsWith("__tmp_")) return;
      const targetBlock = blocks.find((b) => b.id === blockId);
      const existing = completedMap.get(`${blockId}::${dateKey}`);
      const nextCompleted = !(existing?.completed ?? false);
      const userId = data?.profile.userId ?? "local";
      const todayKey = getSaoPauloNowInfo().dateKey;
      const tempLogId = existing?.id ?? `__tmp_rlog_${Date.now()}`;

      const prevHabitSnapshot = targetBlock?.linkedHabitId
        ? habits.find((h) => h.id === targetBlock.linkedHabitId) ?? null
        : null;
      const prevNodeSnapshot = targetBlock?.linkedResolutionId
        ? resolutionNodes.find((n) => n.id === targetBlock.linkedResolutionId) ??
          null
        : null;

      patchData((prev) => {
        const list = prev.routineBlockLogs ?? [];
        const hasMatch = list.some(
          (l) => l.blockId === blockId && l.date === dateKey
        );
        const nextLogs = hasMatch
          ? list.map((l) =>
              l.blockId === blockId && l.date === dateKey
                ? { ...l, completed: nextCompleted }
                : l
            )
          : [
              {
                id: tempLogId,
                userId,
                blockId,
                date: dateKey,
                completed: nextCompleted,
                pointsAwarded: 0,
                createdAt: new Date().toISOString(),
              },
              ...list,
            ];

        const nextHabits = targetBlock?.linkedHabitId
          ? prev.habits.map((h) =>
              h.id === targetBlock.linkedHabitId
                ? applyHabitToggleToStats(h, dateKey, nextCompleted, todayKey)
                : h
            )
          : prev.habits;

        const nextNodes = targetBlock?.linkedResolutionId
          ? prev.resolutionNodes.map((n) =>
              n.id === targetBlock.linkedResolutionId
                ? { ...n, completed: nextCompleted }
                : n
            )
          : prev.resolutionNodes;

        return {
          ...prev,
          routineBlockLogs: nextLogs,
          habits: nextHabits,
          resolutionNodes: nextNodes,
        };
      });

      try {
        const res = await fetch(`/api/routine/${blockId}/toggle`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date: dateKey, completed: nextCompleted }),
        });
        const payload = (await res.json()) as ToggleRoutineApiResponse;
        if (!res.ok || !payload.log) {
          throw new Error(payload.error || "Failed");
        }

        const totalDelta =
          (payload.pointsDelta ?? 0) +
          (payload.linkedPointsDelta ?? 0) +
          (payload.dailyBonusAwarded ?? 0);

        patchData((prev) => {
          const list = prev.routineBlockLogs ?? [];
          const hasMatch = list.some(
            (l) => l.blockId === blockId && l.date === dateKey
          );
          const nextLogs = hasMatch
            ? list.map((l) =>
                l.blockId === blockId && l.date === dateKey ? payload.log : l
              )
            : [payload.log, ...list];

          const nextRewards =
            totalDelta !== 0
              ? {
                  ...prev.rewards,
                  summary: {
                    ...prev.rewards.summary,
                    availablePoints: Math.max(
                      0,
                      prev.rewards.summary.availablePoints + totalDelta
                    ),
                  },
                }
              : prev.rewards;

          return {
            ...prev,
            routineBlockLogs: nextLogs,
            rewards: nextRewards,
          };
        });

        if ((payload.dailyBonusAwarded ?? 0) > 0) {
          const basePart =
            (payload.pointsDelta ?? 0) + (payload.linkedPointsDelta ?? 0);
          showRewardToast({
            kind: "milestone",
            pointsDelta: payload.dailyBonusAwarded + Math.max(0, basePart),
            title: "Dia 100% concluído!",
            subtitle:
              "Todos os blocos da rotina de hoje feitos (+25 pts de bônus).",
          });
        } else {
          const actionDelta =
            (payload.pointsDelta ?? 0) + (payload.linkedPointsDelta ?? 0);
          if (actionDelta > 0 && targetBlock) {
            showRewardToast({
              kind: "points",
              pointsDelta: actionDelta,
              title: targetBlock.title,
              subtitle:
                payload.linkedPointsDelta > 0
                  ? "Bloco e vínculo concluídos (sem duplicar pontos)."
                  : "Bloco de rotina concluído.",
            });
          }
        }

        if (totalDelta !== 0) {
          void refreshRewards();
        }
      } catch {
        patchData((prev) => {
          const list = prev.routineBlockLogs ?? [];
          const revertedLogs = existing
            ? list.map((l) =>
                l.blockId === blockId && l.date === dateKey ? existing : l
              )
            : list.filter(
                (l) => !(l.blockId === blockId && l.date === dateKey)
              );

          const revertedHabits = prevHabitSnapshot
            ? prev.habits.map((h) =>
                h.id === prevHabitSnapshot.id ? prevHabitSnapshot : h
              )
            : prev.habits;

          const revertedNodes = prevNodeSnapshot
            ? prev.resolutionNodes.map((n) =>
                n.id === prevNodeSnapshot.id ? prevNodeSnapshot : n
              )
            : prev.resolutionNodes;

          return {
            ...prev,
            routineBlockLogs: revertedLogs,
            habits: revertedHabits,
            resolutionNodes: revertedNodes,
          };
        });
      }
    },
    [
      blocks,
      completedMap,
      data?.profile.userId,
      habits,
      patchData,
      refreshRewards,
      resolutionNodes,
      showRewardToast,
    ]
  );

  const deleteBlock = useCallback(
    async (block: RoutineBlock) => {
      await deleteWithUndo({ type: "routine_block", item: block });
    },
    [deleteWithUndo]
  );

  const deleteBlockWithScope = useCallback(
    async (
      block: RoutineBlock,
      occurrenceDate: string,
      scope: RecurrenceDeleteScope
    ): Promise<void> => {
      if (scope === "all") {
        await deleteWithUndo({ type: "routine_block", item: block });
        return;
      }

      const prevRec = extractRecurrenceSnapshot(block);

      if (scope === "single") {
        const nextExcluded = Array.from(
          new Set([...(block.recurrenceExcludedDates ?? []), occurrenceDate])
        ).sort();
        await updateBlock(block.id, { recurrenceExcludedDates: nextExcluded });
        showUndoAction(`Ocorrência removida: ${block.title}`, async () => {
          await updateBlock(block.id, prevRec);
        });
        return;
      }

      if (scope === "this_and_future") {
        if (block.recurrenceStartDate && occurrenceDate <= block.recurrenceStartDate) {
          await deleteWithUndo({ type: "routine_block", item: block });
          return;
        }
        const newEndDate = shiftDateKey(occurrenceDate, -1);
        await updateBlock(block.id, {
          recurrenceEndType: "until",
          recurrenceEndDate: newEndDate,
          recurrenceCount: null,
          recurrenceDurationValue: null,
          recurrenceDurationUnit: null,
        });
        showUndoAction(
          `Série encerrada a partir desta data: ${block.title}`,
          async () => {
            await updateBlock(block.id, prevRec);
          }
        );
        return;
      }

      if (scope === "future_only") {
        await updateBlock(block.id, {
          recurrenceEndType: "until",
          recurrenceEndDate: occurrenceDate,
          recurrenceCount: null,
          recurrenceDurationValue: null,
          recurrenceDurationUnit: null,
        });
        showUndoAction(
          `Futuras removidas (hoje mantido): ${block.title}`,
          async () => {
            await updateBlock(block.id, prevRec);
          }
        );
        return;
      }

      // scope === "past_only"
      const rule = getRoutineBlockRule(block);
      const removedCount =
        rule.endType === "count" && rule.maxOccurrences
          ? countOccurrencesBeforeDate(rule, occurrenceDate)
          : 0;
      const nextCount =
        rule.endType === "count" && rule.maxOccurrences
          ? Math.max(1, rule.maxOccurrences - removedCount)
          : block.recurrenceCount ?? null;
      const nextExcluded = (block.recurrenceExcludedDates ?? []).filter(
        (d) => d >= occurrenceDate
      );

      await updateBlock(block.id, {
        recurrenceStartDate: occurrenceDate,
        recurrenceCount: nextCount,
        recurrenceExcludedDates: nextExcluded,
      });
      showUndoAction(
        `Histórico anterior removido: ${block.title}`,
        async () => {
          await updateBlock(block.id, prevRec);
        }
      );
    },
    [deleteWithUndo, showUndoAction, updateBlock]
  );

  const updateBlockWithScope = useCallback(
    async (
      block: RoutineBlock,
      occurrenceDate: string,
      scope: RecurrenceEditScope,
      patch: UpdateRoutineBlockPayload
    ): Promise<RoutineMutationResult> => {
      if (scope === "all") {
        return updateBlock(block.id, patch);
      }

      if (scope === "single") {
        // Exclui esta data da serie original e cria um evento pontual independente nessa data
        const nextExcluded = Array.from(
          new Set([...(block.recurrenceExcludedDates ?? []), occurrenceDate])
        ).sort();
        const exRes = await updateBlock(block.id, {
          recurrenceExcludedDates: nextExcluded,
        });
        if (!exRes.ok) return exRes;

        const createRes = await fetch("/api/calendar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "event",
            title: patch.title ?? block.title,
            eventDate: occurrenceDate,
            startTime: patch.startTime ?? block.startTime,
            endTime: patch.endTime ?? block.endTime,
            allDay: false,
            colorVariant: patch.colorVariant ?? block.colorVariant,
            notes: patch.notes !== undefined ? patch.notes : block.notes ?? null,
            recurrenceFrequency: "none",
          }),
        });
        if (!createRes.ok) {
          return { ok: false, error: "Não foi possível salvar a exceção." };
        }
        await refresh();
        return { ok: true };
      }

      // scope === "this_and_future"
      if (block.recurrenceStartDate && occurrenceDate <= block.recurrenceStartDate) {
        return updateBlock(block.id, patch);
      }

      const prevEndDate = shiftDateKey(occurrenceDate, -1);
      const cutRes = await updateBlock(block.id, {
        recurrenceEndType: "until",
        recurrenceEndDate: prevEndDate,
        recurrenceCount: null,
        recurrenceDurationValue: null,
        recurrenceDurationUnit: null,
      });
      if (!cutRes.ok) return cutRes;

      const nextWeekdays =
        patch.recurrenceWeekdays !== undefined
          ? patch.recurrenceWeekdays
          : block.recurrenceWeekdays ?? [block.dayOfWeek];

      return createBlocks({
        daysOfWeek: nextWeekdays ?? [getWeekdayForDateKey(occurrenceDate)],
        title: patch.title ?? block.title,
        startTime: patch.startTime ?? block.startTime,
        endTime: patch.endTime ?? block.endTime,
        colorVariant: patch.colorVariant ?? block.colorVariant,
        notes: patch.notes !== undefined ? patch.notes : block.notes ?? null,
        linkedHabitId:
          patch.linkedHabitId !== undefined
            ? patch.linkedHabitId
            : block.linkedHabitId ?? null,
        linkedResolutionId:
          patch.linkedResolutionId !== undefined
            ? patch.linkedResolutionId
            : block.linkedResolutionId ?? null,
        recurrenceFrequency:
          patch.recurrenceFrequency ?? block.recurrenceFrequency ?? "weekly",
        recurrenceInterval:
          patch.recurrenceInterval ?? block.recurrenceInterval ?? 1,
        recurrenceWeekdays: nextWeekdays,
        recurrenceStartDate: occurrenceDate,
        recurrenceEndType:
          patch.recurrenceEndType ?? block.recurrenceEndType ?? "never",
        recurrenceEndDate:
          patch.recurrenceEndDate !== undefined
            ? patch.recurrenceEndDate
            : block.recurrenceEndDate ?? null,
        recurrenceCount:
          patch.recurrenceCount !== undefined
            ? patch.recurrenceCount
            : block.recurrenceCount ?? null,
        recurrenceDurationValue:
          patch.recurrenceDurationValue !== undefined
            ? patch.recurrenceDurationValue
            : block.recurrenceDurationValue ?? null,
        recurrenceDurationUnit:
          patch.recurrenceDurationUnit !== undefined
            ? patch.recurrenceDurationUnit
            : block.recurrenceDurationUnit ?? null,
      });
    },
    [createBlocks, refresh, updateBlock]
  );

  return {
    blocks,
    logs,
    habits,
    resolutionNodes,
    resolutionBoards,
    getBlocksForDay,
    isCompletedOnDate,
    findConflicts,
    createBlocks,
    updateBlock,
    updateBlockWithScope,
    toggleBlockCompletion,
    deleteBlock,
    deleteBlockWithScope,
  };
}
