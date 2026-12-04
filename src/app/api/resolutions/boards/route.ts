import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createResolutionBoard } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();

  try {
    const board = await createResolutionBoard(auth.session.userId, {
      title: String(body.title ?? "Novo Quadro").trim() || "Novo Quadro",
      description: String(body.description ?? ""),
    });
    return NextResponse.json(board, { status: 201 });
  } catch (err) {
    const msg =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Erro ao criar quadro (rode migration_resolutions.sql no Supabase)";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
