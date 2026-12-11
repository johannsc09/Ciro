import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createTask } from "@/lib/data/repository";
import { isValidTimeHHMM, normalizeTimeHHMM } from "@/lib/routine/helpers";
import { sanitizeRecurrenceBody } from "@/lib/recurrence";
import type { TaskPriority, TaskStatus } from "@/types/domain";

const VALID_STATUSES: TaskStatus[] = ["todo", "in_progress", "done", "not_done"];
const VALID_PRIORITIES: TaskPriority[] = ["low", "medium", "high"];

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = (await req.json()) as Record<string, unknown>;

  const title = String(body.title ?? "").trim().slice(0, 200);
  if (!title) {
    return NextResponse.json(
      { error: "Título da tarefa é obrigatório." },
      { status: 400 }
    );
  }

  const startTime =
    typeof body.startTime === "string" && isValidTimeHHMM(body.startTime)
      ? normalizeTimeHHMM(body.startTime)
      : null;
  const endTime =
    typeof body.endTime === "string" && isValidTimeHHMM(body.endTime)
      ? normalizeTimeHHMM(body.endTime)
      : null;

  if (startTime && endTime && endTime <= startTime) {
    return NextResponse.json(
      { error: "O horário de término precisa ser maior que o de início." },
      { status: 400 }
    );
  }

  const status: TaskStatus =
    typeof body.status === "string" &&
    VALID_STATUSES.includes(body.status as TaskStatus)
      ? (body.status as TaskStatus)
      : "todo";
  const priority: TaskPriority =
    typeof body.priority === "string" &&
    VALID_PRIORITIES.includes(body.priority as TaskPriority)
      ? (body.priority as TaskPriority)
      : "medium";

  const dueDate =
    typeof body.dueDate === "string" && body.dueDate.trim()
      ? body.dueDate.trim()
      : null;
  const recFields = sanitizeRecurrenceBody(body, dueDate);

  const task = await createTask(auth.session.userId, {
    title,
    description: String(body.description ?? "").slice(0, 2000),
    priority,
    status,
    dueDate,
    startTime,
    endTime,
    statusNote:
      typeof body.statusNote === "string"
        ? body.statusNote.slice(0, 1000)
        : null,
    archived: Boolean(body.archived ?? false),
    isRoutineBreaker: Boolean(body.isRoutineBreaker ?? false),
    ...recFields,
  });
  return NextResponse.json(task, { status: 201 });
}
