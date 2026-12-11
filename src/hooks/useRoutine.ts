"use client";

import { useCallback, useMemo } from "react";
import { useTony } from "@/context/TonyContext";
import {
  findRoutineConflicts,
  getSaoPauloNowInfo,
  normalizeTimeHHMM,
  type RoutineConflict,
} from "@/lib/routine/helpers";
import type {
  HabitWithStats,
  ResolutionBoard,
  ResolutionNode,
  RoutineBlock,
  RoutineBlockLog,
  RoutineColorVariant,
  RoutineDayOfWeek,
  TaskItem,
} from "@/types/domain";

export interface CreateRoutineBlocksPayload {
  daysOfWeek: RoutineDayOfWeek[];
  title: string;
  startTime: string;
  endTime: string;
  colorVariant: RoutineColorVariant;
  notes?: string | null;
  linkedHabitId?: string | null;
  linkedResolutionId?: string | null;
}

export interface UpdateRoutineBlockPayload {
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

export interface SendRoutineToListResult {
  ok: boolean;
  createdCount: number;
  skippedCount: number;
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

function shiftDateKeyLocal(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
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
  const yesterday = shiftDateKeyLocal(todayKey, -1);
  let streak = 0;
  let cursor = completedToday
    ? todayKey
    : dateSet.has(yesterday)
      ? yesterday
      : "";
  while (cursor && dateSet.has(cursor)) {
    streak += 1;
    cursor = shiftDateKeyLocal(cursor, -1);
  }
  return {
    ...habit,
    completedDates: sortedDates,
    completedToday,
    streak,
  };
}

export function useRoutine() {
  const {
    data,
    patchData,
    deleteWithUndo,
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
      blocks.filter((b) => b.dayOfWeek === dayOfWeek),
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
      const uniqueDays = Array.from(new Set(payload.daysOfWeek)).sort(
        (a, b) => a - b
      );
      if (!cleanTitle || uniqueDays.length === 0 || endTime <= startTime) {
        return { ok: false, error: "Dados do bloco inválidos." };
      }

      const nowIso = new Date().toISOString();
      const userId = data?.profile.userId ?? "local";
      const tempPrefix = `__tmp_routine_${Date.now()}_`;
      const optimisticBlocks: RoutineBlock[] = uniqueDays.map((day, idx) => ({
        id: `${tempPrefix}${idx}`,
        userId,
        dayOfWeek: day,
        title: cleanTitle,
        startTime,
        endTime,
        colorVariant: payload.colorVariant,
        notes: payload.notes?.trim() ? payload.notes : null,
        linkedHabitId: payload.linkedHabitId ?? null,
        linkedResolutionId: payload.linkedResolutionId ?? null,
        createdAt: nowIso,
      }));
      const tempIds = new Set(optimisticBlocks.map((b) => b.id));

      patchData((prev) => ({
        ...prev,
        routineBlocks: [...(prev.routineBlocks ?? []), ...optimisticBlocks],
      }));

      try {
        const res = await fetch("/api/routine", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            daysOfWeek: uniqueDays,
            title: cleanTitle,
            startTime,
            endTime,
            colorVariant: payload.colorVariant,
            notes: payload.notes ?? null,
            linkedHabitId: payload.linkedHabitId ?? null,
            linkedResolutionId: payload.linkedResolutionId ?? null,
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
            ...(prev.routineBlocks ?? []).filter((b) => !tempIds.has(b.id)),
            ...createdBlocks,
          ],
        }));
        return { ok: true };
      } catch (err) {
        patchData((prev) => ({
          ...prev,
          routineBlocks: (prev.routineBlocks ?? []).filter(
            (b) => !tempIds.has(b.id)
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
        ...(patch.dayOfWeek !== undefined ? { dayOfWeek: patch.dayOfWeek } : {}),
        ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
        ...(patch.startTime !== undefined
          ? { startTime: normalizeTimeHHMM(patch.startTime) }
          : {}),
        ...(patch.endTime !== undefined
          ? { endTime: normalizeTimeHHMM(patch.endTime) }
          : {}),
        ...(patch.colorVariant !== undefined
          ? { colorVariant: patch.colorVariant }
          : {}),
        ...(patch.notes !== undefined
          ? { notes: patch.notes?.trim() ? patch.notes : null }
          : {}),
        ...(patch.linkedHabitId !== undefined
          ? { linkedHabitId: patch.linkedHabitId }
          : {}),
        ...(patch.linkedResolutionId !== undefined
          ? { linkedResolutionId: patch.linkedResolutionId }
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

      // Snapshot de habito/resolucao vinculados para rollback se necessario
      const prevHabitSnapshot = targetBlock?.linkedHabitId
        ? habits.find((h) => h.id === targetBlock.linkedHabitId) ?? null
        : null;
      const prevNodeSnapshot = targetBlock?.linkedResolutionId
        ? resolutionNodes.find((n) => n.id === targetBlock.linkedResolutionId) ??
          null
        : null;

      // 1. Atualizacao otimista imediata do bloco e de eventuais vinculos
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

        // Feedback visual (bonus 100% do dia tem prioridade)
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
        // Rollback completo em caso de erro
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

  const sendDayToTaskList = useCallback(
    async (
      dayOfWeek: RoutineDayOfWeek,
      dateKey: string
    ): Promise<SendRoutineToListResult> => {
      try {
        const res = await fetch("/api/routine/sync-tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dayOfWeek, date: dateKey }),
        });
        const body = (await res.json()) as {
          createdTasks?: TaskItem[];
          skippedCount?: number;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(
            body.error || "Não foi possível enviar os blocos para a Lista."
          );
        }
        const created = body.createdTasks ?? [];
        if (created.length > 0) {
          patchData((prev) => ({
            ...prev,
            tasks: [...created, ...prev.tasks],
          }));
        }
        return {
          ok: true,
          createdCount: created.length,
          skippedCount: body.skippedCount ?? 0,
        };
      } catch (err) {
        return {
          ok: false,
          createdCount: 0,
          skippedCount: 0,
          error:
            err instanceof Error
              ? err.message
              : "Não foi possível enviar os blocos para a Lista.",
        };
      }
    },
    [patchData]
  );

  const deleteBlock = useCallback(
    async (block: RoutineBlock) => {
      await deleteWithUndo({ type: "routine_block", item: block });
    },
    [deleteWithUndo]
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
    toggleBlockCompletion,
    sendDayToTaskList,
    deleteBlock,
  };
}
