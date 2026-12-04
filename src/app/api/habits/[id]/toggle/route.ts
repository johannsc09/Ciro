import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { toggleHabitForDate } from "@/lib/data/repository";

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
    const body = await req.json();
    dateKey = body?.date;
    if (typeof body?.completed === "boolean") {
      completed = body.completed;
    }
  } catch {
    dateKey = undefined;
  }
  const result = await toggleHabitForDate(
    auth.session.userId,
    id,
    dateKey,
    completed
  );
  return NextResponse.json(result);
}
