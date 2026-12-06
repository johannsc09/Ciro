import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import {
  addChatMessage,
  clearChatMessages,
  getRecentChatMessages,
} from "@/lib/data/repository";
import { runTonyChatTurn } from "@/lib/ai/chat-engine";
import { storeUserImage } from "@/lib/supabase/storage";
import type { ChatMessage, MealType, ToolActionCard } from "@/types/domain";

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

interface ChatTurnResponsePayload {
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  actionCards: ToolActionCard[];
  aiMode: "gemini" | "demo";
  deduplicated?: boolean;
}

const inFlightChatTurns = new Map<string, Promise<ChatTurnResponsePayload>>();
const recentChatResults = new Map<
  string,
  { payload: ChatTurnResponsePayload; expiresAt: number }
>();
const RESULT_CACHE_TTL_MS = 3 * 60 * 1000;

function normalizeMime(mime?: string | null): string {
  return (mime ?? "").split(";")[0].trim().toLowerCase();
}

function normalizeMessageKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function pruneRecentChatCache() {
  const now = Date.now();
  for (const [k, v] of recentChatResults.entries()) {
    if (v.expiresAt <= now) {
      recentChatResults.delete(k);
    }
  }
}

async function findExistingMatchingTurn(opts: {
  userId: string;
  userContent: string;
  mediaType: "none" | "audio" | "image";
  isRetry: boolean;
  originalSentAt: string | null;
}): Promise<ChatTurnResponsePayload | null> {
  const recent = await getRecentChatMessages(opts.userId, 14);
  if (recent.length < 2) return null;

  const targetKey = normalizeMessageKey(opts.userContent);
  const nowMs = Date.now();
  const sentAtMs = opts.originalSentAt ? Date.parse(opts.originalSentAt) : Number.NaN;
  const hasValidSentAt = !Number.isNaN(sentAtMs);

  for (let i = recent.length - 2; i >= 0; i--) {
    const u = recent[i];
    const a = recent[i + 1];
    if (u.role !== "user" || a.role !== "assistant") continue;
    if (u.mediaType !== opts.mediaType) continue;
    if (normalizeMessageKey(u.content) !== targetKey) continue;

    const msgMs = Date.parse(u.createdAt);
    if (Number.isNaN(msgMs)) continue;

    // Se for reenvio e a mensagem já foi gravada no servidor a partir do envio original (com margem de 15s),
    // reaproveita o turno já concluído em vez de duplicar a conversa e as ações.
    const matchedRetry =
      opts.isRetry &&
      (hasValidSentAt ? msgMs >= sentAtMs - 15_000 : nowMs - msgMs <= 180_000);
    // Mesmo fora de reenvio explícito, evita duplo clique / reenvio idêntico em menos de 20s.
    const matchedDoubleSend = !opts.isRetry && nowMs - msgMs <= 20_000;

    if (matchedRetry || matchedDoubleSend) {
      return {
        userMessage: u,
        assistantMessage: a,
        actionCards: a.toolActions ?? [],
        aiMode: "gemini",
        deduplicated: true,
      };
    }
  }
  return null;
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
    let clientRequestId: string | null = null;
    let originalSentAt: string | null = null;
    let isRetry = false;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      text = String(form.get("text") ?? "");
      const reqIdRaw = form.get("clientRequestId");
      if (typeof reqIdRaw === "string" && reqIdRaw.trim()) {
        clientRequestId = reqIdRaw.trim().slice(0, 120);
      }
      const sentAtRaw = form.get("originalSentAt");
      if (typeof sentAtRaw === "string" && sentAtRaw.trim()) {
        originalSentAt = sentAtRaw.trim().slice(0, 64);
      }
      isRetry = form.get("isRetry") === "true";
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
        clientRequestId?: string;
        originalSentAt?: string;
        isRetry?: boolean;
      };
      text = typeof body.text === "string" ? body.text : "";
      if (typeof body.clientRequestId === "string" && body.clientRequestId.trim()) {
        clientRequestId = body.clientRequestId.trim().slice(0, 120);
      }
      if (typeof body.originalSentAt === "string" && body.originalSentAt.trim()) {
        originalSentAt = body.originalSentAt.trim().slice(0, 64);
      }
      isRetry = Boolean(body.isRetry);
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
    const userContent =
      text.trim() ||
      (imageBase64
        ? "Foto de refeição enviada"
        : "Mensagem de áudio enviada");

    pruneRecentChatCache();

    const reqKey = clientRequestId ? `${userId}:req:${clientRequestId}` : null;
    const contentKey = `${userId}:msg:${mediaType}:${normalizeMessageKey(userContent)}`;

    // 1) Cache em memória por clientRequestId (evita reprocessar reenvio já concluído)
    if (reqKey) {
      const cached = recentChatResults.get(reqKey);
      if (cached && cached.expiresAt > Date.now()) {
        return NextResponse.json({ ...cached.payload, deduplicated: true });
      }
    }

    // 2) Se uma requisição idêntica ainda está em andamento, aguarda o mesmo resultado
    const activePromise =
      (reqKey ? inFlightChatTurns.get(reqKey) : undefined) ??
      inFlightChatTurns.get(contentKey);
    if (activePromise) {
      const shared = await activePromise;
      return NextResponse.json({ ...shared, deduplicated: true });
    }

    // 3) Verifica no banco se este envio/reenvio já foi concluído anteriormente
    const alreadyPersisted = await findExistingMatchingTurn({
      userId,
      userContent,
      mediaType,
      isRetry,
      originalSentAt,
    });
    if (alreadyPersisted) {
      if (reqKey) {
        recentChatResults.set(reqKey, {
          payload: alreadyPersisted,
          expiresAt: Date.now() + RESULT_CACHE_TTL_MS,
        });
      }
      return NextResponse.json(alreadyPersisted);
    }

    const runPromise: Promise<ChatTurnResponsePayload> = (async () => {
      const storedImageUrl =
        imageBase64 && imageMimeType
          ? await storeUserImage(userId, imageBase64, imageMimeType)
          : null;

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

      const payload: ChatTurnResponsePayload = {
        userMessage,
        assistantMessage,
        actionCards: turn.actionCards,
        aiMode: turn.aiMode,
      };
      if (reqKey) {
        recentChatResults.set(reqKey, {
          payload,
          expiresAt: Date.now() + RESULT_CACHE_TTL_MS,
        });
      }
      return payload;
    })();

    if (reqKey) inFlightChatTurns.set(reqKey, runPromise);
    inFlightChatTurns.set(contentKey, runPromise);

    try {
      const payload = await runPromise;
      return NextResponse.json(payload);
    } finally {
      if (reqKey && inFlightChatTurns.get(reqKey) === runPromise) {
        inFlightChatTurns.delete(reqKey);
      }
      if (inFlightChatTurns.get(contentKey) === runPromise) {
        inFlightChatTurns.delete(contentKey);
      }
    }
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
