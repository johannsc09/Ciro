import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { toggleHabitForDate } from "@/lib/data/repository";
import { isFutureDateKey } from "@/lib/rewards/engine";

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
  if (dateKey && isFutureDateKey(dateKey)) {
    return NextResponse.json(
      { error: "Não é possível marcar hábitos em datas futuras." },
      { status: 400 }
    );
  }
  const result = await toggleHabitForDate(
    auth.session.userId,
    id,
    dateKey,
    completed
  );
  return NextResponse.json(result);
}
