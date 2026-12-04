import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createResolutionEdge } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();

  if (!body.boardId || !body.sourceNodeId || !body.targetNodeId) {
    return NextResponse.json(
      { error: "boardId, sourceNodeId e targetNodeId são obrigatórios" },
      { status: 400 }
    );
  }
  if (body.sourceNodeId === body.targetNodeId) {
    return NextResponse.json(
      { error: "Não é possível conectar um card a ele mesmo" },
      { status: 400 }
    );
  }

  try {
    const edge = await createResolutionEdge(auth.session.userId, {
      boardId: String(body.boardId),
      sourceNodeId: String(body.sourceNodeId),
      targetNodeId: String(body.targetNodeId),
    });
    return NextResponse.json(edge, { status: 201 });
  } catch (err) {
    const msg =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Erro ao criar conexão";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
