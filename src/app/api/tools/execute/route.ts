import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { executeTool } from "@/lib/ai/tools";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      name?: string;
      arguments?: Record<string, unknown>;
    };
    if (!body.name) {
      return NextResponse.json(
        { error: "Nome da ferramenta obrigatório" },
        { status: 400 }
      );
    }

    const out = await executeTool(
      auth.session.userId,
      body.name,
      body.arguments ?? {}
    );
    return NextResponse.json(out);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Erro ao executar tool",
      },
      { status: 400 }
    );
  }
}
