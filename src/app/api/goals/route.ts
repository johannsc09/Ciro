import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createSavingsGoal } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();
  const goal = await createSavingsGoal(auth.session.userId, {
    scope: body.scope === "business" ? "business" : "personal",
    name: String(body.name ?? ""),
    targetAmount: Number(body.targetAmount ?? 0),
    currentAmount: Number(body.currentAmount ?? 0),
    deadline: body.deadline ?? null,
  });
  return NextResponse.json(goal, { status: 201 });
}
