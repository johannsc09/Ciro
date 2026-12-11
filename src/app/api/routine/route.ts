import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createRoutineBlocks } from "@/lib/data/repository";
import {
  isValidRoutineColor,
  isValidRoutineDay,
  isValidTimeHHMM,
  normalizeTimeHHMM,
} from "@/lib/routine/helpers";
import { sanitizeRecurrenceBody } from "@/lib/recurrence";
import type { RoutineColorVariant, RoutineDayOfWeek } from "@/types/domain";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) {
      return NextResponse.json(
        { error: "Informe um título para o bloco." },
        { status: 400 }
      );
    }

    const rawStart = typeof body.startTime === "string" ? body.startTime : "";
    const rawEnd = typeof body.endTime === "string" ? body.endTime : "";
    if (!isValidTimeHHMM(rawStart) || !isValidTimeHHMM(rawEnd)) {
      return NextResponse.json(
        { error: "Horário de início ou término inválido." },
        { status: 400 }
      );
    }
    const startTime = normalizeTimeHHMM(rawStart);
    const endTime = normalizeTimeHHMM(rawEnd);
    if (endTime <= startTime) {
      return NextResponse.json(
        { error: "O horário de término precisa ser maior que o de início." },
        { status: 400 }
      );
    }

    const recFields = sanitizeRecurrenceBody(body);
    const freq =
      recFields.recurrenceFrequency && recFields.recurrenceFrequency !== "none"
        ? recFields.recurrenceFrequency
        : "weekly";

    let daysOfWeek: RoutineDayOfWeek[] = [];
    if (Array.isArray(body.daysOfWeek)) {
      daysOfWeek = body.daysOfWeek
        .map((d) => Number(d))
        .filter((d): d is RoutineDayOfWeek => isValidRoutineDay(d));
    } else if (Array.isArray(recFields.recurrenceWeekdays)) {
      daysOfWeek = recFields.recurrenceWeekdays;
    } else if (body.dayOfWeek !== undefined) {
      const single = Number(body.dayOfWeek);
      if (isValidRoutineDay(single)) {
        daysOfWeek = [single];
      }
    }

    if (freq === "weekly" && daysOfWeek.length === 0) {
      return NextResponse.json(
        { error: "Selecione pelo menos um dia da semana." },
        { status: 400 }
      );
    }

    const colorVariant: RoutineColorVariant = isValidRoutineColor(
      body.colorVariant
    )
      ? body.colorVariant
      : "peach";

    const notes =
      typeof body.notes === "string" ? body.notes.slice(0, 4000) : null;
    const linkedHabitId =
      typeof body.linkedHabitId === "string" && body.linkedHabitId.trim()
        ? body.linkedHabitId.trim()
        : null;
    const linkedResolutionId =
      typeof body.linkedResolutionId === "string" &&
      body.linkedResolutionId.trim()
        ? body.linkedResolutionId.trim()
        : null;

    const created = await createRoutineBlocks(auth.session.userId, {
      daysOfWeek,
      title,
      startTime,
      endTime,
      colorVariant,
      notes,
      linkedHabitId,
      linkedResolutionId,
      ...recFields,
      recurrenceFrequency: freq,
      ...(freq === "weekly" ? { recurrenceWeekdays: daysOfWeek } : {}),
    });

    return NextResponse.json({ blocks: created }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Não foi possível criar o bloco.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
