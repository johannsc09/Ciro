import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteTask, updateTask } from "@/lib/data/repository";
import type { TaskPriority, TaskStatus } from "@/types/domain";

const VALID_STATUSES: TaskStatus[] = ["todo", "in_progress", "done"];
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
  } = {};
  if (
    typeof body.status === "string" &&
    VALID_STATUSES.includes(body.status as TaskStatus)
  ) {
    patch.status = body.status as TaskStatus;
  }
  if (typeof body.title === "string") patch.title = body.title.trim().slice(0, 200);
  if (typeof body.description === "string")
    patch.description = body.description.slice(0, 2000);
  if (
    typeof body.priority === "string" &&
    VALID_PRIORITIES.includes(body.priority as TaskPriority)
  ) {
    patch.priority = body.priority as TaskPriority;
  }
  if (body.dueDate === null || typeof body.dueDate === "string") {
    patch.dueDate = body.dueDate;
  }

  const updated = await updateTask(auth.session.userId, id, patch);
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
  await deleteTask(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
