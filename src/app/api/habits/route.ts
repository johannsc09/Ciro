import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createHabit } from "@/lib/data/repository";
import type { HabitFrequencyType, HabitGoalType } from "@/types/domain";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();

  const name = String(body.name ?? "").trim();
  if (!name) {
    return NextResponse.json(
      { error: "Informe o nome do hábito." },
      { status: 400 }
    );
  }

  const frequencyType: HabitFrequencyType =
    body.frequencyType === "days" ||
    body.frequencyType === "weekly" ||
    body.frequencyType === "daily"
      ? body.frequencyType
      : body.frequency === "weekly"
        ? "weekly"
        : "daily";

  const goalType: HabitGoalType = body.goalType === "quant" ? "quant" : "check";

  const habit = await createHabit(auth.session.userId, {
    name,
    icon: typeof body.icon === "string" ? body.icon : "sparkles",
    color: typeof body.color === "string" ? body.color : "#E2A068",
    frequency: frequencyType === "daily" ? "daily" : "weekly",
    frequencyType,
    frequencyDays: Array.isArray(body.frequencyDays)
      ? body.frequencyDays.map(Number)
      : undefined,
    weeklyTarget:
      body.weeklyTarget !== undefined ? Number(body.weeklyTarget) : undefined,
    goalType,
    targetValue:
      body.targetValue !== undefined ? Number(body.targetValue) : undefined,
    stepValue:
      body.stepValue !== undefined ? Number(body.stepValue) : undefined,
    unit: typeof body.unit === "string" ? body.unit : undefined,
    showOnNow:
      typeof body.showOnNow === "boolean" ? body.showOnNow : true,
  });

  return NextResponse.json(habit, { status: 201 });
}
