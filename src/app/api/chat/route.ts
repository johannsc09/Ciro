import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { addChatMessage, clearChatMessages } from "@/lib/data/repository";
import { runTonyChatTurn } from "@/lib/ai/chat-engine";
import { storeUserImage } from "@/lib/supabase/storage";
import type { MealType } from "@/types/domain";

const MAX_TEXT_CHARS = 8000;
const MAX_MEDIA_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/x-m4a",
]);

function normalizeMime(mime?: string | null): string {
  return (mime ?? "").split(";")[0].trim().toLowerCase();
}

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const userId = auth.session.userId;

  try {
    const contentType = req.headers.get("content-type") ?? "";
    let text = "";
    let imageBase64: string | null = null;
    let imageMimeType: string | null = null;
    let audioBase64: string | null = null;
    let audioMimeType: string | null = null;
    let mealTypeHint: MealType | undefined;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      text = String(form.get("text") ?? "");
      const mealHintRaw = form.get("mealTypeHint");
      if (
        mealHintRaw === "breakfast" ||
        mealHintRaw === "lunch" ||
        mealHintRaw === "dinner" ||
        mealHintRaw === "snack"
      ) {
        mealTypeHint = mealHintRaw;
      }

      const imageFile = form.get("image");
      if (imageFile instanceof File && imageFile.size > 0) {
        if (imageFile.size > MAX_MEDIA_BYTES) {
          return NextResponse.json(
            { error: "Imagem excede o limite máximo de 10 MB." },
            { status: 413 }
          );
        }
        const normalizedMime = normalizeMime(imageFile.type) || "image/jpeg";
        if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
          return NextResponse.json(
            { error: "Formato de imagem não suportado. Use JPG, PNG, WebP ou GIF." },
            { status: 415 }
          );
        }
        const buf = Buffer.from(await imageFile.arrayBuffer());
        imageBase64 = buf.toString("base64");
        imageMimeType = normalizedMime;
      }

      const audioFile = form.get("audio");
      if (audioFile instanceof File && audioFile.size > 0) {
        if (audioFile.size > MAX_MEDIA_BYTES) {
          return NextResponse.json(
            { error: "Áudio excede o limite máximo de 10 MB." },
            { status: 413 }
          );
        }
        const normalizedMime = normalizeMime(audioFile.type) || "audio/webm";
        if (!ALLOWED_AUDIO_MIMES.has(normalizedMime)) {
          return NextResponse.json(
            { error: "Formato de áudio não suportado." },
            { status: 415 }
          );
        }
        const buf = Buffer.from(await audioFile.arrayBuffer());
        audioBase64 = buf.toString("base64");
        audioMimeType = normalizedMime;
      }
    } else {
      const body = (await req.json()) as {
        text?: string;
        imageBase64?: string;
        imageMimeType?: string;
        audioBase64?: string;
        audioMimeType?: string;
        mealTypeHint?: MealType;
      };
      text = typeof body.text === "string" ? body.text : "";
      if (body.imageBase64) {
        if (Buffer.byteLength(body.imageBase64, "base64") > MAX_MEDIA_BYTES) {
          return NextResponse.json(
            { error: "Imagem excede o limite máximo de 10 MB." },
            { status: 413 }
          );
        }
        const normalizedMime = normalizeMime(body.imageMimeType) || "image/jpeg";
        if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
          return NextResponse.json(
            { error: "Formato de imagem não suportado." },
            { status: 415 }
          );
        }
        imageBase64 = body.imageBase64;
        imageMimeType = normalizedMime;
      }
      if (body.audioBase64) {
        if (Buffer.byteLength(body.audioBase64, "base64") > MAX_MEDIA_BYTES) {
          return NextResponse.json(
            { error: "Áudio excede o limite máximo de 10 MB." },
            { status: 413 }
          );
        }
        const normalizedMime = normalizeMime(body.audioMimeType) || "audio/webm";
        if (!ALLOWED_AUDIO_MIMES.has(normalizedMime)) {
          return NextResponse.json(
            { error: "Formato de áudio não suportado." },
            { status: 415 }
          );
        }
        audioBase64 = body.audioBase64;
        audioMimeType = normalizedMime;
      }
      mealTypeHint = body.mealTypeHint;
    }

    if (text.length > MAX_TEXT_CHARS) {
      text = text.slice(0, MAX_TEXT_CHARS);
    }

    if (!text.trim() && !imageBase64 && !audioBase64) {
      return NextResponse.json(
        { error: "Envie texto, áudio ou foto." },
        { status: 400 }
      );
    }

    const mediaType = imageBase64 ? "image" : audioBase64 ? "audio" : "none";
    const storedImageUrl =
      imageBase64 && imageMimeType
        ? await storeUserImage(userId, imageBase64, imageMimeType)
        : null;

    const userContent =
      text.trim() ||
      (imageBase64
        ? "Foto de refeição enviada"
        : "Mensagem de áudio enviada");

    // Processa o turno de IA antes de gravar no histórico para evitar mensagens órfãs em caso de falha
    const turn = await runTonyChatTurn({
      userId,
      text,
      imageBase64,
      imageMimeType,
      audioBase64,
      audioMimeType,
      mealTypeHint,
      mealImageUrl: storedImageUrl,
    });

    const userMessage = await addChatMessage(userId, {
      role: "user",
      content: userContent,
      mediaType,
      mediaUrl: storedImageUrl,
    });

    const assistantMessage = await addChatMessage(userId, {
      role: "assistant",
      content: turn.replyText,
      mediaType: "none",
      toolActions: turn.actionCards,
      interactionId: turn.interactionId,
    });

    return NextResponse.json({
      userMessage,
      assistantMessage,
      actionCards: turn.actionCards,
      aiMode: turn.aiMode,
    });
  } catch (err) {
    console.error("POST /api/chat error:", err);
    const errorMessage =
      err instanceof Error
        ? err.message
        : err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Erro interno ao processar conversa.";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

export async function DELETE() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await clearChatMessages(auth.session.userId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/chat error:", err);
    return NextResponse.json(
      { error: "Erro ao limpar histórico da conversa." },
      { status: 500 }
    );
  }
}
