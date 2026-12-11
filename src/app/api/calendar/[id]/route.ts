import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import {
  deleteCalendarEvent,
  updateCalendarEvent,
  type UpdateCalendarEventPatch,
} from "@/lib/data/repository";
import {
  isValidRoutineColor,
  isValidTimeHHMM,
  normalizeTimeHHMM,
} from "@/lib/routine/helpers";
import { sanitizeRecurrenceBody } from "@/lib/recurrence";
import type { CalendarEventKind, RoutineColorVariant } from "@/types/domain";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const patch: UpdateCalendarEventPatch = {};

    if (body.kind === "event" || body.kind === "birthday") {
      patch.kind = body.kind as CalendarEventKind;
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
    if (
      typeof body.eventDate === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.eventDate)
    ) {
      patch.eventDate = body.eventDate;
    }
    if (typeof body.allDay === "boolean") {
      patch.allDay = body.allDay;
    }
    if (body.startTime === null) {
      patch.startTime = null;
    } else if (typeof body.startTime === "string" && body.startTime.trim()) {
      if (!isValidTimeHHMM(body.startTime)) {
        return NextResponse.json(
          { error: "Horário de início inválido." },
          { status: 400 }
        );
      }
      patch.startTime = normalizeTimeHHMM(body.startTime);
    }
    if (body.endTime === null) {
      patch.endTime = null;
    } else if (typeof body.endTime === "string" && body.endTime.trim()) {
      if (!isValidTimeHHMM(body.endTime)) {
        return NextResponse.json(
          { error: "Horário de término inválido." },
          { status: 400 }
        );
      }
      patch.endTime = normalizeTimeHHMM(body.endTime);
    }
    if (
      patch.startTime &&
      patch.endTime &&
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
    if (typeof body.completed === "boolean") {
      patch.completed = body.completed;
    }

    Object.assign(patch, sanitizeRecurrenceBody(body, patch.eventDate));

    const result = await updateCalendarEvent(auth.session.userId, id, patch);
    if (!result.event) {
      return NextResponse.json(
        { error: "Evento não encontrado." },
        { status: 404 }
      );
    }
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Não foi possível atualizar.";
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
  await deleteCalendarEvent(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
