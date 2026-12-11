import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import {
  setHabitExcuseForDate,
  setHabitProgressForDate,
  toggleHabitForDate,
} from "@/lib/data/repository";
import { isFutureDateKey } from "@/lib/rewards/engine";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const dateKey =
    typeof body.date === "string" && body.date.trim()
      ? body.date.trim().slice(0, 10)
      : undefined;

  if (dateKey && isFutureDateKey(dateKey)) {
    return NextResponse.json(
      { error: "Não é possível registrar hábitos em datas futuras." },
      { status: 400 }
    );
  }

  if (body.action === "excuse") {
    const desiredExcused =
      typeof body.excused === "boolean" ? body.excused : undefined;
    const result = await setHabitExcuseForDate(
      auth.session.userId,
      id,
      dateKey,
      desiredExcused
    );
    return NextResponse.json(result);
  }

  if (body.action === "progress") {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      return NextResponse.json(
        { error: "Informe um valor numérico válido." },
        { status: 400 }
      );
    }
    const mode = body.mode === "set" ? "set" : "add";
    const unit = typeof body.unit === "string" ? body.unit : undefined;
    const result = await setHabitProgressForDate(auth.session.userId, id, {
      dateKey,
      mode,
      amount,
      unit,
    });
    return NextResponse.json(result);
  }

  const completed =
    typeof body.completed === "boolean" ? body.completed : undefined;
  const result = await toggleHabitForDate(
    auth.session.userId,
    id,
    dateKey,
    completed
  );
  return NextResponse.json(result);
}
