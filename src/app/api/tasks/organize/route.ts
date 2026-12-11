import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { archiveTasksBatch, deleteTasksBatch } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const taskIds = Array.isArray(body.taskIds)
      ? body.taskIds.filter((id): id is string => typeof id === "string")
      : [];
    const action = body.action === "delete" ? "delete" : "archive";

    if (action === "delete") {
      const count = await deleteTasksBatch(auth.session.userId, taskIds);
      return NextResponse.json({ ok: true, count });
    }

    const archived =
      typeof body.archived === "boolean" ? body.archived : true;
    const count = await archiveTasksBatch(
      auth.session.userId,
      taskIds,
      archived
    );
    return NextResponse.json({ ok: true, count });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Não foi possível organizar tarefas.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
