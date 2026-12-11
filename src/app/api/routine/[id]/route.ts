import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import {
  deleteRoutineBlock,
  updateRoutineBlock,
  type UpdateRoutineBlockPatch,
} from "@/lib/data/repository";
import {
  isValidRoutineColor,
  isValidRoutineDay,
  isValidTimeHHMM,
  normalizeTimeHHMM,
} from "@/lib/routine/helpers";
import { sanitizeRecurrenceBody } from "@/lib/recurrence";
import type { RoutineColorVariant, RoutineDayOfWeek } from "@/types/domain";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const patch: UpdateRoutineBlockPatch = {};

    if (body.dayOfWeek !== undefined) {
      const day = Number(body.dayOfWeek);
      if (isValidRoutineDay(day)) {
        patch.dayOfWeek = day as RoutineDayOfWeek;
      }
    }
    if (typeof body.title === "string") {
      const clean = body.title.trim().slice(0, 160);
      if (!clean) {
        return NextResponse.json(
          { error: "O título não pode ficar vazio." },
          { status: 400 }
        );
      }
      patch.title = clean;
    }
    if (typeof body.startTime === "string") {
      if (!isValidTimeHHMM(body.startTime)) {
        return NextResponse.json(
          { error: "Horário de início inválido." },
          { status: 400 }
        );
      }
      patch.startTime = normalizeTimeHHMM(body.startTime);
    }
    if (typeof body.endTime === "string") {
      if (!isValidTimeHHMM(body.endTime)) {
        return NextResponse.json(
          { error: "Horário de término inválido." },
          { status: 400 }
        );
      }
      patch.endTime = normalizeTimeHHMM(body.endTime);
    }
    if (
      patch.startTime !== undefined &&
      patch.endTime !== undefined &&
      patch.endTime <= patch.startTime
    ) {
      return NextResponse.json(
        { error: "O horário de término precisa ser maior que o de início." },
        { status: 400 }
      );
    }
    if (isValidRoutineColor(body.colorVariant)) {
      patch.colorVariant = body.colorVariant as RoutineColorVariant;
    }
    if (body.notes === null || typeof body.notes === "string") {
      patch.notes =
        typeof body.notes === "string" ? body.notes.slice(0, 4000) : null;
    }
    if (body.linkedHabitId === null || typeof body.linkedHabitId === "string") {
      patch.linkedHabitId = body.linkedHabitId;
    }
    if (
      body.linkedResolutionId === null ||
      typeof body.linkedResolutionId === "string"
    ) {
      patch.linkedResolutionId = body.linkedResolutionId;
    }

    const recPatch = sanitizeRecurrenceBody(body);
    if (recPatch.recurrenceFrequency === "none") {
      delete recPatch.recurrenceFrequency;
    }
    Object.assign(patch, recPatch);

    const updated = await updateRoutineBlock(auth.session.userId, id, patch);
    if (!updated) {
      return NextResponse.json(
        { error: "Bloco não encontrado." },
        { status: 404 }
      );
    }
    return NextResponse.json(updated);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Não foi possível atualizar o bloco.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  await deleteRoutineBlock(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
