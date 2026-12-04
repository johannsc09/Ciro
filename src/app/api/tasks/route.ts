import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createTask } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();
  const task = await createTask(auth.session.userId, {
    title: String(body.title ?? ""),
    description: String(body.description ?? ""),
    priority: body.priority ?? "medium",
    status: body.status ?? "todo",
    dueDate: body.dueDate ?? null,
  });
  return NextResponse.json(task, { status: 201 });
}
