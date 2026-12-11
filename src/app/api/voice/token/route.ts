import { NextResponse } from "next/server";
import { GoogleGenAI, Modality } from "@google/genai";
import { requireSession } from "@/lib/api-auth";
import { isGeminiConfigured } from "@/lib/supabase/config";
import { getPromptContext } from "@/lib/data/repository";
import { buildTonySystemPrompt } from "@/lib/ai/system-prompt";
import { getLiveFunctionDeclarations } from "@/lib/ai/tools";

const CIRO_MALE_VOICE_NAME = "Charon";

export async function POST() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  if (!isGeminiConfigured()) {
    return NextResponse.json(
      {
        error: "GEMINI_API_KEY_MISSING",
        message:
          "Configure GEMINI_API_KEY no arquivo .env.local para ativar a Conversa por Voz em Tempo Real com Gemini 3.8 Live.",
      },
      { status: 503 }
    );
  }

  try {
    const { profile, habits, routineBlocks, todayRoutineLogs, calendarEvents } =
      await getPromptContext(auth.session.userId);

    const systemInstruction = `${buildTonySystemPrompt(profile, habits, {
      blocks: routineBlocks,
      todayLogs: todayRoutineLogs,
      calendarEvents,
    })}

MODO VOZ EM TEMPO REAL:
- Responda de forma natural, calorosa e breve, como uma conversa falada fluida.
- Você pode executar ferramentas em segundo plano enquanto conversa.`;

    const functionDeclarations = getLiveFunctionDeclarations();
    const expireTime = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

    const client = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY!,
      httpOptions: { apiVersion: "v1alpha" },
    });

    const token = await client.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: "gemini-3.8-live",
          config: {
            sessionResumption: {},
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: CIRO_MALE_VOICE_NAME,
                },
              },
            },
            systemInstruction: {
              parts: [{ text: systemInstruction }],
            },
            tools: [{ functionDeclarations }],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        },
      },
    });

    return NextResponse.json({
      token: token.name,
      model: "gemini-3.8-live",
      voiceName: CIRO_MALE_VOICE_NAME,
      systemInstruction,
      functionDeclarations,
    });
  } catch (err) {
    console.error("POST /api/voice/token error:", err);
    return NextResponse.json(
      {
        error: "VOICE_TOKEN_ERROR",
        message:
          err instanceof Error
            ? err.message
            : "Não foi possível gerar o token efêmero de voz.",
      },
      { status: 500 }
    );
  }
}
