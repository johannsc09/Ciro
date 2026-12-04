import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteReminder, updateReminder } from "@/lib/data/repository";
import type { ReminderRecurrence } from "@/types/domain";

const VALID_RECURRENCES: ReminderRecurrence[] = [
  "once",
  "daily",
  "weekly",
  "monthly",
];

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = (await req.json()) as Record<string, unknown>;

  const patch: {
    completed?: boolean;
    title?: string;
    remindAt?: string;
    recurrence?: ReminderRecurrence;
  } = {};
  if (typeof body.completed === "boolean") patch.completed = body.completed;
  if (typeof body.title === "string") patch.title = body.title.trim().slice(0, 200);
  if (typeof body.remindAt === "string") patch.remindAt = body.remindAt;
  if (
    typeof body.recurrence === "string" &&
    VALID_RECURRENCES.includes(body.recurrence as ReminderRecurrence)
  ) {
    patch.recurrence = body.recurrence as ReminderRecurrence;
  }

  const updated = await updateReminder(auth.session.userId, id, patch);
  if (!updated) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  return NextResponse.json(updated);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  await deleteReminder(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
