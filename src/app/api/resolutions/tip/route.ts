import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireSession } from "@/lib/api-auth";
import { isGeminiConfigured } from "@/lib/supabase/config";
import { createInteractionWithFallback } from "@/lib/ai/models";
import { buildSharedUserContext } from "@/lib/ai/user-context";
import { getOverview, updateResolutionNode } from "@/lib/data/repository";
import {
  combineResolutionNotes,
  splitResolutionNotes,
} from "@/lib/resolutions/helpers";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const userId = auth.session.userId;

  const body = (await req.json()) as { nodeId?: string };
  if (!body.nodeId) {
    return NextResponse.json(
      { error: "nodeId é obrigatório" },
      { status: 400 }
    );
  }

  const overview = await getOverview(userId, {
    storageMode: auth.session.storageMode,
    aiMode: isGeminiConfigured() ? "gemini" : "demo",
    authenticated: true,
  });

  const node = overview.resolutionNodes.find((n) => n.id === body.nodeId);
  if (!node) {
    return NextResponse.json(
      { error: "Sub-meta não encontrada" },
      { status: 404 }
    );
  }

  if (node.kind !== "sub") {
    return NextResponse.json(
      { error: "Dicas da IA são exclusivas para sub-metas." },
      { status: 400 }
    );
  }

  const board = overview.resolutionBoards.find((b) => b.id === node.boardId);
  const boardEdges = overview.resolutionEdges.filter(
    (e) => e.boardId === node.boardId
  );

  // Encontra metas de destino (percorrendo setas de saída até alcançar uma meta principal)
  const targetTitles: string[] = [];
  const visited = new Set<string>([node.id]);
  const stack = [node.id];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    for (const edge of boardEdges) {
      if (edge.sourceNodeId === curr && !visited.has(edge.targetNodeId)) {
        visited.add(edge.targetNodeId);
        const tgt = overview.resolutionNodes.find(
          (n) => n.id === edge.targetNodeId
        );
        if (tgt) {
          targetTitles.push(
            `${tgt.title}${tgt.kind === "main" ? " (Meta Principal)" : ""}`
          );
          stack.push(tgt.id);
        }
      }
    }
  }

  const { userNotes, linkedGoalId } = splitResolutionNotes(node.notes);
  let aiTips = "";

  if (isGeminiConfigured()) {
    try {
      const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      const sharedContext = buildSharedUserContext(overview, {
        includeRoutine: true,
        includeTodayEvents: false,
        includeHabits: true,
        includeResolutions: false,
        includeSavings: true,
        includeJournal: false,
      });
      const prompt = `Você é o Ciro, um assistente pessoal direto, prático e motivador.
O usuário quer dicas práticas e acionáveis de COMO resolver a sub-meta abaixo para avançar na rota dele.

${sharedContext}

Quadro: "${board?.title ?? "Resoluções"}"
Sub-meta: "${node.title}"
Categoria: "${node.category}"
Anotações do usuário: "${userNotes || "Nenhuma"}"
Objetivo final ligado a esta sub-meta: "${targetTitles.join(" -> ") || "Objetivo pessoal do quadro"}"

Regras obrigatórias de escrita:
- Escreva em português do Brasil natural e direto.
- Entregue exatamente 3 ou 4 dicas práticas em formato de lista usando "• " no início de cada linha.
- Cada dica deve ter no máximo 1 a 2 frases curtas e concretas (o que fazer na prática hoje/essa semana).
- NÃO use markdown como #, ##, **, __ ou blocos de código.
- NÃO escreva introdução nem despedida: responda apenas as linhas com "• ".`;

      const { interaction } = await createInteractionWithFallback(
        client,
        (model) => ({ model, input: prompt })
      );

      aiTips = (interaction.output_text ?? "")
        .replace(/\*\*/g, "")
        .replace(/^#+\s*/gm, "")
        .trim();
    } catch (err) {
      console.warn("AI sub-goal tips fallback:", err);
    }
  }

  if (!aiTips) {
    aiTips = [
      `• Quebre "${node.title}" em uma primeira ação de 15 minutos que você consiga fazer ainda hoje.`,
      "• Pesquise 2 ou 3 referências confiáveis e anote critérios objetivos para não travar na escolha.",
      "• Defina um dia e horário fixo na sua semana para concluir esta etapa e marque no mapa quando terminar.",
    ].join("\n");
  }

  const combinedNotes = combineResolutionNotes(userNotes, aiTips, linkedGoalId);
  const updated = await updateResolutionNode(userId, node.id, {
    notes: combinedNotes,
  });

  return NextResponse.json({ node: updated, aiTips });
}
