import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { syncRoutineDayToTasks } from "@/lib/data/repository";
import { isValidRoutineDay } from "@/lib/routine/helpers";
import type { RoutineDayOfWeek } from "@/types/domain";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const dayOfWeek = Number(body.dayOfWeek);
    if (!isValidRoutineDay(dayOfWeek)) {
      return NextResponse.json(
        { error: "Dia da semana inválido." },
        { status: 400 }
      );
    }
    const dateKey =
      typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
        ? body.date
        : "";
    if (!dateKey) {
      return NextResponse.json(
        { error: "Data inválida." },
        { status: 400 }
      );
    }

    const result = await syncRoutineDayToTasks(
      auth.session.userId,
      dayOfWeek as RoutineDayOfWeek,
      dateKey
    );
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Não foi possível enviar os blocos para a Lista.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
