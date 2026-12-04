import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createReminder } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();
  const reminder = await createReminder(auth.session.userId, {
    title: String(body.title ?? ""),
    remindAt: String(body.remindAt ?? new Date().toISOString()),
    recurrence: body.recurrence ?? "once",
  });
  return NextResponse.json(reminder, { status: 201 });
}
