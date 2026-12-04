import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createHabit } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();
  const habit = await createHabit(auth.session.userId, {
    name: String(body.name ?? ""),
    icon: body.icon ?? "sparkles",
    color: body.color ?? "emerald",
    frequency: body.frequency === "weekly" ? "weekly" : "daily",
  });
  return NextResponse.json(habit, { status: 201 });
}
