import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createCalendarEvent } from "@/lib/data/repository";
import {
  isValidRoutineColor,
  isValidTimeHHMM,
  normalizeTimeHHMM,
} from "@/lib/routine/helpers";
import { sanitizeRecurrenceBody } from "@/lib/recurrence";
import type { CalendarEventKind, RoutineColorVariant } from "@/types/domain";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) {
      return NextResponse.json(
        { error: "Informe um título." },
        { status: 400 }
      );
    }

    const eventDate =
      typeof body.eventDate === "string" ? body.eventDate.trim() : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
      return NextResponse.json({ error: "Data inválida." }, { status: 400 });
    }

    const kind: CalendarEventKind =
      body.kind === "birthday" ? "birthday" : "event";
    const allDay =
      kind === "birthday" ? true : Boolean(body.allDay ?? !body.startTime);

    let startTime: string | null = null;
    let endTime: string | null = null;
    if (!allDay) {
      const rawStart =
        typeof body.startTime === "string" ? body.startTime.trim() : "";
      const rawEnd =
        typeof body.endTime === "string" ? body.endTime.trim() : "";
      if (!isValidTimeHHMM(rawStart) || !isValidTimeHHMM(rawEnd)) {
        return NextResponse.json(
          { error: "Horário de início ou término inválido." },
          { status: 400 }
        );
      }
      startTime = normalizeTimeHHMM(rawStart);
      endTime = normalizeTimeHHMM(rawEnd);
      if (endTime <= startTime) {
        return NextResponse.json(
          { error: "O horário de término precisa ser maior que o de início." },
          { status: 400 }
        );
      }
    }

    const colorVariant: RoutineColorVariant = isValidRoutineColor(
      body.colorVariant
    )
      ? body.colorVariant
      : kind === "birthday"
        ? "lavender"
        : "peach";

    const notes =
      typeof body.notes === "string" ? body.notes.slice(0, 4000) : null;

    const recFields = sanitizeRecurrenceBody(body, eventDate);

    const created = await createCalendarEvent(auth.session.userId, {
      kind,
      title,
      eventDate,
      startTime,
      endTime,
      allDay,
      colorVariant,
      notes,
      ...recFields,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Não foi possível salvar no calendário.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
