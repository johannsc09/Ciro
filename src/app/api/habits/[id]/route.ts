import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteHabit, updateHabit } from "@/lib/data/repository";
import type { HabitFrequencyType, HabitGoalType } from "@/types/domain";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = await req.json();

  const patch: Parameters<typeof updateHabit>[2] = {};
  if (typeof body.name === "string" && body.name.trim()) {
    patch.name = body.name.trim();
  }
  if (typeof body.icon === "string") {
    patch.icon = body.icon;
  }
  if (typeof body.color === "string") {
    patch.color = body.color;
  }
  if (
    body.frequencyType === "daily" ||
    body.frequencyType === "days" ||
    body.frequencyType === "weekly"
  ) {
    patch.frequencyType = body.frequencyType as HabitFrequencyType;
  } else if (body.frequency === "daily" || body.frequency === "weekly") {
    patch.frequency = body.frequency;
  }
  if (Array.isArray(body.frequencyDays)) {
    patch.frequencyDays = body.frequencyDays.map(Number);
  }
  if (body.weeklyTarget !== undefined) {
    patch.weeklyTarget = Number(body.weeklyTarget);
  }
  if (body.goalType === "check" || body.goalType === "quant") {
    patch.goalType = body.goalType as HabitGoalType;
  }
  if (body.targetValue !== undefined) {
    patch.targetValue = Number(body.targetValue);
  }
  if (body.stepValue !== undefined) {
    patch.stepValue = Number(body.stepValue);
  }
  if (typeof body.unit === "string") {
    patch.unit = body.unit;
  }
  if (typeof body.showOnNow === "boolean") {
    patch.showOnNow = body.showOnNow;
  }

  const updated = await updateHabit(auth.session.userId, id, patch);
  if (!updated) {
    return NextResponse.json(
      { error: "Hábito não encontrado." },
      { status: 404 }
    );
  }
  return NextResponse.json(updated);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  await deleteHabit(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
