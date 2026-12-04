import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import {
  deleteResolutionNode,
  updateResolutionNode,
} from "@/lib/data/repository";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = await req.json();

  const updated = await updateResolutionNode(auth.session.userId, id, {
    title: typeof body.title === "string" ? body.title : undefined,
    notes: typeof body.notes === "string" ? body.notes : undefined,
    kind: body.kind === "main" || body.kind === "sub" ? body.kind : undefined,
    category: typeof body.category === "string" ? body.category : undefined,
    color: typeof body.color === "string" ? body.color : undefined,
    x: typeof body.x === "number" ? body.x : undefined,
    y: typeof body.y === "number" ? body.y : undefined,
    width: typeof body.width === "number" ? body.width : undefined,
    height: typeof body.height === "number" ? body.height : undefined,
    completed: typeof body.completed === "boolean" ? body.completed : undefined,
  });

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
  await deleteResolutionNode(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
