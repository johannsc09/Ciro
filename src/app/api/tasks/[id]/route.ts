import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteTask, updateTask } from "@/lib/data/repository";
import { isValidTimeHHMM, normalizeTimeHHMM } from "@/lib/routine/helpers";
import { sanitizeRecurrenceBody } from "@/lib/recurrence";
import type { RecurrenceFields, TaskPriority, TaskStatus } from "@/types/domain";

const VALID_STATUSES: TaskStatus[] = ["todo", "in_progress", "done", "not_done"];
const VALID_PRIORITIES: TaskPriority[] = ["low", "medium", "high"];

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = (await req.json()) as Record<string, unknown>;

  const patch: {
    status?: TaskStatus;
    title?: string;
    description?: string;
    priority?: TaskPriority;
    dueDate?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    statusNote?: string | null;
    archived?: boolean;
    isRoutineBreaker?: boolean;
  } & Partial<RecurrenceFields> = {};

  if (
    typeof body.status === "string" &&
    VALID_STATUSES.includes(body.status as TaskStatus)
  ) {
    patch.status = body.status as TaskStatus;
  }
  if (typeof body.title === "string") {
    const clean = body.title.trim().slice(0, 200);
    if (clean) patch.title = clean;
  }
  if (typeof body.description === "string") {
    patch.description = body.description.slice(0, 2000);
  }
  if (
    typeof body.priority === "string" &&
    VALID_PRIORITIES.includes(body.priority as TaskPriority)
  ) {
    patch.priority = body.priority as TaskPriority;
  }
  if (body.dueDate === null || typeof body.dueDate === "string") {
    patch.dueDate = body.dueDate ? body.dueDate.trim() : null;
  }
  if (body.startTime === null) {
    patch.startTime = null;
  } else if (typeof body.startTime === "string") {
    patch.startTime = isValidTimeHHMM(body.startTime)
      ? normalizeTimeHHMM(body.startTime)
      : null;
  }
  if (body.endTime === null) {
    patch.endTime = null;
  } else if (typeof body.endTime === "string") {
    patch.endTime = isValidTimeHHMM(body.endTime)
      ? normalizeTimeHHMM(body.endTime)
      : null;
  }
  if (patch.startTime && patch.endTime && patch.endTime <= patch.startTime) {
    return NextResponse.json(
      { error: "O horário de término precisa ser maior que o de início." },
      { status: 400 }
    );
  }
  if (body.statusNote === null || typeof body.statusNote === "string") {
    patch.statusNote =
      typeof body.statusNote === "string"
        ? body.statusNote.slice(0, 1000)
        : null;
  }
  if (typeof body.archived === "boolean") {
    patch.archived = body.archived;
  }
  if (typeof body.isRoutineBreaker === "boolean") {
    patch.isRoutineBreaker = body.isRoutineBreaker;
  }

  Object.assign(patch, sanitizeRecurrenceBody(body, patch.dueDate));

  const updated = await updateTask(auth.session.userId, id, patch);
  if (!updated) {
    return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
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
  await deleteTask(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
