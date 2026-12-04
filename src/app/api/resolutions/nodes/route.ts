import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createResolutionNode } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();

  if (!body.boardId) {
    return NextResponse.json({ error: "boardId obrigatório" }, { status: 400 });
  }

  try {
    const node = await createResolutionNode(auth.session.userId, {
      boardId: String(body.boardId),
      title: String(body.title ?? "Nova meta").trim() || "Nova meta",
      notes: String(body.notes ?? ""),
      kind: body.kind === "sub" ? "sub" : "main",
      category: String(body.category ?? "Pessoal"),
      color: String(body.color ?? (body.kind === "sub" ? "sky" : "emerald")),
      x: typeof body.x === "number" ? body.x : undefined,
      y: typeof body.y === "number" ? body.y : undefined,
      width: typeof body.width === "number" ? body.width : undefined,
      height: typeof body.height === "number" ? body.height : undefined,
      completed: Boolean(body.completed ?? false),
    });
    return NextResponse.json(node, { status: 201 });
  } catch (err) {
    const msg =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Erro ao criar meta (rode migration_resolutions.sql no Supabase)";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
