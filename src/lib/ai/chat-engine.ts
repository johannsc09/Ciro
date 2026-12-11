import { GoogleGenAI } from "@google/genai";
import type { MealType, ToolActionCard } from "@/types/domain";
import { isGeminiConfigured } from "@/lib/supabase/config";
import { getLastInteractionId, getPromptContext } from "@/lib/data/repository";
import { buildTonySystemPrompt } from "./system-prompt";
import { CHAT_MODEL_CHAIN, createInteractionWithFallback } from "./models";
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

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = canonicalizeValue((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  if (typeof value === "string") {
    return value.trim().toLowerCase().replace(/\s+/g, " ");
  }
  return value;
}

function buildToolCallSignature(name: string, args: unknown): string {
  return `${name}:${JSON.stringify(canonicalizeValue(args ?? {}))}`;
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
  const [
    { profile, habits, routineBlocks, todayRoutineLogs, calendarEvents },
    previousInteractionId,
  ] = await Promise.all([
    getPromptContext(params.userId),
    getLastInteractionId(params.userId),
  ]);

  const systemInstruction = buildTonySystemPrompt(profile, habits, {
    blocks: routineBlocks,
    todayLogs: todayRoutineLogs,
    calendarEvents,
  });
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

  let firstTurn;
  if (previousInteractionId) {
    try {
      firstTurn = await createInteractionWithFallback(
        client,
        (model) => ({
          model,
          input: [{ type: "user_input", content: inputParts }],
          tools,
          system_instruction: systemInstruction,
          previous_interaction_id: previousInteractionId,
        }),
        [CHAT_MODEL_CHAIN[0]]
      );
    } catch (err) {
      const status =
        err && typeof err === "object"
          ? (err as { status?: number }).status
          : undefined;
      const errName =
        err && typeof err === "object"
          ? String((err as { name?: string }).name ?? "")
          : "";
      const errMsg =
        err && typeof err === "object"
          ? String((err as { message?: string }).message ?? "").toLowerCase()
          : "";
      const isPrimaryUnavailable =
        status === 429 ||
        status === 500 ||
        status === 502 ||
        status === 503 ||
        status === 504 ||
        status === 408 ||
        errName.includes("Abort") ||
        errMsg.includes("timeout") ||
        errMsg.includes("aborted") ||
        errMsg.includes("overloaded") ||
        errMsg.includes("high demand");

      const retryChain = isPrimaryUnavailable
        ? CHAT_MODEL_CHAIN.slice(1)
        : CHAT_MODEL_CHAIN;

      console.warn(
        `[Ciro AI] Reiniciando turno sem previous_interaction_id (${retryChain.join(" -> ")})...`
      );
      firstTurn = await createInteractionWithFallback(
        client,
        (model) => ({
          model,
          input: [{ type: "user_input", content: inputParts }],
          tools,
          system_instruction: systemInstruction,
        }),
        retryChain
      );
    }
  } else {
    firstTurn = await createInteractionWithFallback(
      client,
      (model) => ({
        model,
        input: [{ type: "user_input", content: inputParts }],
        tools,
        system_instruction: systemInstruction,
      })
    );
  }

  let interaction = firstTurn.interaction;
  const activeModel = firstTurn.model;
  const executedCallsInTurn = new Set<string>();

  // Multi-turn tool-calling loop (up to 6 rounds)
  for (let round = 0; round < 6; round++) {
    const functionCalls = (interaction.steps ?? []).filter(
      (step) => step.type === "function_call"
    );
    if (functionCalls.length === 0) {
      break;
    }

    // Executa ferramentas em ordem para evitar corrida/duplicidade quando a IA chama criação de quadro + meta no mesmo turno
    const validOutputs: Array<{
      type: "function_result";
      name: string;
      call_id: string;
      is_error?: boolean;
      result: Array<{ type: "text"; text: string }>;
    }> = [];

    for (const fc of functionCalls) {
      if (fc.type !== "function_call") continue;
      const callSig = buildToolCallSignature(fc.name, fc.arguments ?? {});
      if (fc.name !== "get_overview" && executedCallsInTurn.has(callSig)) {
        validOutputs.push({
          type: "function_result",
          name: fc.name,
          call_id: fc.id,
          result: [
            {
              type: "text",
              text: JSON.stringify({
                ok: true,
                duplicate: true,
                message:
                  "Ação idêntica já executada neste turno; ignorada para evitar duplicidade.",
              }),
            },
          ],
        });
        continue;
      }
      if (fc.name !== "get_overview") {
        executedCallsInTurn.add(callSig);
      }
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
        validOutputs.push({
          type: "function_result",
          name: fc.name,
          call_id: fc.id,
          result: [{ type: "text", text: JSON.stringify(result) }],
        });
      } catch (err) {
        validOutputs.push({
          type: "function_result",
          name: fc.name,
          call_id: fc.id,
          is_error: true,
          result: [
            {
              type: "text",
              text: JSON.stringify({
                ok: false,
                error:
                  err instanceof Error ? err.message : "Erro ao executar tool",
              }),
            },
          ],
        });
      }
    }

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
      25000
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
