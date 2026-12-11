import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { toggleRoutineBlockLog } from "@/lib/data/repository";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;

  let dateKey: string | undefined;
  let completed: boolean | undefined;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    if (typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
      dateKey = body.date;
    }
    if (typeof body.completed === "boolean") {
      completed = body.completed;
    }
  } catch {
    dateKey = undefined;
  }

  try {
    const result = await toggleRoutineBlockLog(
      auth.session.userId,
      id,
      dateKey,
      completed
    );
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Não foi possível atualizar o status do bloco.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
