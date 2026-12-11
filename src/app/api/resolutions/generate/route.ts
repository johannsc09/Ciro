import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireSession } from "@/lib/api-auth";
import { isGeminiConfigured } from "@/lib/supabase/config";
import { createInteractionWithFallback } from "@/lib/ai/models";
import { buildSharedUserContext } from "@/lib/ai/user-context";
import { splitResolutionNotes } from "@/lib/resolutions/helpers";
import { computeAiRoutePositions } from "@/lib/resolutions/layout";
import {
  createResolutionEdge,
  createResolutionNode,
  getOverview,
} from "@/lib/data/repository";

interface SuggestedStep {
  title: string;
  notes: string;
  category: string;
}

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const userId = auth.session.userId;

  const body = (await req.json()) as {
    boardId?: string;
    parentNodeId?: string;
    layout?: "chain" | "star";
    previewOnly?: boolean;
    steps?: Array<Partial<SuggestedStep>>;
  };

  if (!body.boardId || !body.parentNodeId) {
    return NextResponse.json(
      { error: "boardId e parentNodeId são obrigatórios" },
      { status: 400 }
    );
  }

  const overview = await getOverview(userId, {
    storageMode: auth.session.storageMode,
    aiMode: isGeminiConfigured() ? "gemini" : "demo",
    authenticated: true,
  });

  const parent = overview.resolutionNodes.find((n) => n.id === body.parentNodeId);
  if (!parent) {
    return NextResponse.json(
      { error: "Meta principal não encontrada" },
      { status: 404 }
    );
  }

  const layout = body.layout === "star" ? "star" : "chain";
  const providedSteps: SuggestedStep[] = Array.isArray(body.steps)
    ? body.steps
        .filter((s) => typeof s?.title === "string" && s.title.trim())
        .slice(0, 8)
        .map((s) => ({
          title: String(s.title).trim(),
          notes: String(s.notes ?? "").trim(),
          category: String(s.category ?? parent.category).trim() || parent.category,
        }))
    : [];

  let steps: SuggestedStep[] = providedSteps;

  if (steps.length === 0 && isGeminiConfigured()) {
    try {
      const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      const { userNotes: parentNotes } = splitResolutionNotes(parent.notes);
      const sharedContext = buildSharedUserContext(overview, {
        includeRoutine: true,
        includeTodayEvents: false,
        includeHabits: true,
        includeResolutions: false,
        includeSavings: true,
        includeJournal: false,
      });
      const prompt = `Você é o Ciro, assistente pessoal do usuário. Quebre a meta pessoal abaixo em 4 a 5 sub-metas pequenas, práticas e cadenciadas em ordem lógica para o usuário alcançar o objetivo final.

${sharedContext}

Meta principal: "${parent.title}"
Detalhes extras: "${parentNotes || "Nenhum"}"
Categoria: "${parent.category}"

Responda APENAS com um JSON válido no formato de array, sem texto antes ou depois e sem markdown:
[
  { "title": "Passo curto (máx 45 caracteres)", "notes": "Explicação prática em 1 frase curta", "category": "Categoria curta" }
]`;

      const { interaction } = await createInteractionWithFallback(
        client,
        (model) => ({ model, input: prompt })
      );

      const raw = (interaction.output_text ?? "").trim();
      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Array<Partial<SuggestedStep>>;
        steps = parsed
          .filter((s) => typeof s.title === "string" && s.title.trim())
          .slice(0, 6)
          .map((s) => ({
            title: String(s.title).trim(),
            notes: String(s.notes ?? "").trim(),
            category: String(s.category ?? parent.category).trim(),
          }));
      }
    } catch (err) {
      console.warn("AI route generation fallback:", err);
    }
  }

  if (steps.length === 0) {
    steps = [
      {
        title: `Pesquisar e planejar: ${parent.title.slice(0, 22)}`,
        notes: "Levantar requisitos, custos e referências iniciais.",
        category: parent.category,
      },
      {
        title: "Definir orçamento e prazo",
        notes: "Estabelecer meta mensal de tempo e recursos.",
        category: "Finanças",
      },
      {
        title: "Executar primeiro marco prático",
        notes: "Dar o primeiro passo concreto para ganhar ritmo.",
        category: parent.category,
      },
      {
        title: "Revisar progresso e concluir",
        notes: "Validar os últimos detalhes antes de fechar a meta.",
        category: parent.category,
      },
    ];
  }

  if (body.previewOnly) {
    return NextResponse.json({
      steps,
      layout,
    });
  }

  const createdNodes = [];
  const createdEdges = [];
  const subW = 252;
  const subH = 156;
  const stepPalette = ["#0ea5e9", "#8b5cf6", "#f59e0b", "#14b8a6", "#ec4899"];

  const boardExistingNodes = overview.resolutionNodes.filter(
    (n) => n.boardId === body.boardId
  );
  const positions = computeAiRoutePositions({
    parent: {
      x: parent.x,
      y: parent.y,
      width: parent.width,
      height: parent.height,
    },
    existingNodes: boardExistingNodes.map((n) => ({
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
    })),
    count: steps.length,
    layout,
    subWidth: subW,
    subHeight: subH,
  });

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    const pos = positions[i];

    const node = await createResolutionNode(userId, {
      boardId: body.boardId,
      title: s.title,
      notes: s.notes,
      kind: "sub",
      category: s.category,
      color: stepPalette[i % stepPalette.length],
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: pos.height,
      completed: false,
    });
    createdNodes.push(node);
  }

  if (layout === "chain") {
    // Encadeia Passo 1 -> Passo 2 -> ... -> Meta Principal
    for (let i = 0; i < createdNodes.length; i++) {
      const sourceId = createdNodes[i].id;
      const targetId =
        i < createdNodes.length - 1 ? createdNodes[i + 1].id : parent.id;
      const edge = await createResolutionEdge(userId, {
        boardId: body.boardId,
        sourceNodeId: sourceId,
        targetNodeId: targetId,
      });
      createdEdges.push(edge);
    }
  } else {
    // Todas apontam direto para a Meta Principal
    for (const node of createdNodes) {
      const edge = await createResolutionEdge(userId, {
        boardId: body.boardId,
        sourceNodeId: node.id,
        targetNodeId: parent.id,
      });
      createdEdges.push(edge);
    }
  }

  return NextResponse.json(
    { nodes: createdNodes, edges: createdEdges },
    { status: 201 }
  );
}
