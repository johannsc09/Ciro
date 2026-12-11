import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { upsertTaskOccurrenceLog } from "@/lib/data/repository";
import { isValidIsoDateKey } from "@/lib/recurrence";
import type { TaskStatus } from "@/types/domain";

const VALID_STATUSES: TaskStatus[] = ["todo", "in_progress", "done", "not_done"];

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const dateKey = isValidIsoDateKey(body.date) ? body.date.trim() : "";
    if (!dateKey) {
      return NextResponse.json(
        { error: "Data da ocorrência é obrigatória." },
        { status: 400 }
      );
    }

    const status: TaskStatus =
      typeof body.status === "string" &&
      VALID_STATUSES.includes(body.status as TaskStatus)
        ? (body.status as TaskStatus)
        : "todo";

    const statusNote =
      body.statusNote === undefined
        ? undefined
        : typeof body.statusNote === "string"
          ? body.statusNote.slice(0, 1000)
          : null;

    const result = await upsertTaskOccurrenceLog(
      auth.session.userId,
      id,
      dateKey,
      status,
      statusNote
    );
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Não foi possível atualizar a ocorrência da tarefa.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
