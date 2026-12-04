import { GoogleGenAI } from "@google/genai";
import type { MealType, ToolActionCard } from "@/types/domain";
import { isGeminiConfigured } from "@/lib/supabase/config";
import { getLastInteractionId, getPromptContext } from "@/lib/data/repository";
import { buildTonySystemPrompt } from "./system-prompt";
import { createInteractionWithFallback } from "./models";
import {
  executeTool,
  getInteractionsTools,
  type ToolExecutionContext,
} from "./tools";
import { runDemoParser } from "./demo-parser";

export interface ChatEngineInput {
  userId: string;
  text: string;
  imageBase64?: string | null;
  imageMimeType?: string | null;
  audioBase64?: string | null;
  audioMimeType?: string | null;
  mealTypeHint?: MealType;
  mealImageUrl?: string | null;
}

export interface ChatEngineResult {
  replyText: string;
  actionCards: ToolActionCard[];
  interactionId: string | null;
  aiMode: "gemini" | "demo";
}

export async function runTonyChatTurn(
  params: ChatEngineInput
): Promise<ChatEngineResult> {
  const execContext: ToolExecutionContext = {
    mealImageUrl: params.mealImageUrl ?? null,
  };

  if (!isGeminiConfigured()) {
    const demo = await runDemoParser(params.userId, {
      text: params.text,
      hasImage: Boolean(params.imageBase64),
      hasAudio: Boolean(params.audioBase64),
      mealTypeHint: params.mealTypeHint,
      context: execContext,
    });
    return {
      replyText: demo.replyText,
      actionCards: demo.actionCards,
      interactionId: null,
      aiMode: "demo",
    };
  }

  const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const [{ profile, habits }, previousInteractionId] = await Promise.all([
    getPromptContext(params.userId),
    getLastInteractionId(params.userId),
  ]);

  const systemInstruction = buildTonySystemPrompt(profile, habits);
  const tools = getInteractionsTools();

  const inputParts: Array<Record<string, unknown>> = [];
  if (params.text.trim()) {
    inputParts.push({ type: "text", text: params.text.trim() });
  } else if (params.imageBase64) {
    const mealHintText = params.mealTypeHint
      ? `Analise esta foto de refeição (${params.mealTypeHint}), estime os alimentos, calorias e macronutrientes e registre na dieta.`
      : "Analise esta imagem. Se for uma refeição, estime calorias e macronutrientes e registre na dieta com log_meal.";
    inputParts.push({ type: "text", text: mealHintText });
  } else if (params.audioBase64) {
    inputParts.push({
      type: "text",
      text: "Ouça este áudio do usuário, interprete todas as informações e registre tudo nos módulos corretos usando as ferramentas.",
    });
  }

  if (params.imageBase64 && params.imageMimeType) {
    inputParts.push({
      type: "image",
      data: params.imageBase64,
      mime_type: params.imageMimeType,
    });
  }

  if (params.audioBase64 && params.audioMimeType) {
    inputParts.push({
      type: "audio",
      data: params.audioBase64,
      mime_type: params.audioMimeType,
    });
  }

  const actionCards: ToolActionCard[] = [];

  const firstTurn = await createInteractionWithFallback(
    client,
    (model, isFallback) => ({
      model,
      input: [{ type: "user_input", content: inputParts }],
      tools,
      system_instruction: systemInstruction,
      ...(!isFallback && previousInteractionId
        ? { previous_interaction_id: previousInteractionId }
        : {}),
    })
  );

  let interaction = firstTurn.interaction;
  const activeModel = firstTurn.model;

  // Multi-turn tool-calling loop (up to 5 rounds)
  for (let round = 0; round < 5; round++) {
    const functionCalls = (interaction.steps ?? []).filter(
      (step) => step.type === "function_call"
    );
    if (functionCalls.length === 0) {
      break;
    }

    const toolOutputs = await Promise.all(
      functionCalls.map(async (fc) => {
        if (fc.type !== "function_call") return null;
        try {
          const { result, actionCard } = await executeTool(
            params.userId,
            fc.name,
            fc.arguments ?? {},
            execContext
          );
          if (actionCard) {
            actionCards.push(actionCard);
          }
          return {
            type: "function_result" as const,
            name: fc.name,
            call_id: fc.id,
            result: [{ type: "text" as const, text: JSON.stringify(result) }],
          };
        } catch (err) {
          return {
            type: "function_result" as const,
            name: fc.name,
            call_id: fc.id,
            is_error: true,
            result: [
              {
                type: "text" as const,
                text: JSON.stringify({
                  ok: false,
                  error:
                    err instanceof Error ? err.message : "Erro ao executar tool",
                }),
              },
            ],
          };
        }
      })
    );

    const validOutputs = toolOutputs.filter(
      (item): item is NonNullable<typeof item> => item !== null
    );

    const nextTurn = await createInteractionWithFallback(
      client,
      (model) => ({
        model,
        input: validOutputs,
        tools,
        system_instruction: systemInstruction,
        previous_interaction_id: interaction.id,
      }),
      [activeModel],
      15000
    );
    interaction = nextTurn.interaction;
  }

  const replyText =
    interaction.output_text?.trim() ||
    (actionCards.length > 0
      ? `Pronto! Registrei ${actionCards.length} ${actionCards.length === 1 ? "item" : "itens"} para você.`
      : "Tudo certo! Como posso ajudar mais?");

  return {
    replyText,
    actionCards,
    interactionId: interaction.id ?? null,
    aiMode: "gemini",
  };
}
