import { GoogleGenAI } from "@google/genai";

export const CHAT_MODEL_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
] as const;

export const PRIMARY_MODEL_LABEL = "Gemini 3.5 Flash-Lite";

function isRetryableModelError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = (err as { status?: number }).status;
  const name = String((err as { name?: string }).name ?? "");
  const msg = String((err as { message?: string }).message ?? "").toLowerCase();
  return (
    status === 503 ||
    status === 429 ||
    status === 500 ||
    status === 504 ||
    name.includes("Abort") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("aborted") ||
    msg.includes("timeout")
  );
}

export async function createInteractionWithFallback(
  client: GoogleGenAI,
  buildParams: (model: string, isFallback: boolean) => Record<string, unknown>,
  preferredModels: readonly string[] = CHAT_MODEL_CHAIN,
  timeoutMs = 15000
) {
  let lastError: unknown;

  for (let i = 0; i < preferredModels.length; i++) {
    const model = preferredModels[i];
    const isFallback = i > 0;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const interaction = await client.interactions.create(
        buildParams(model, isFallback) as never,
        {
          signal: controller.signal,
          maxRetries: 0,
        } as never
      );
      clearTimeout(timer);
      return { interaction, model };
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (!isRetryableModelError(err) || i === preferredModels.length - 1) {
        throw err;
      }
      console.warn(
        `[Ciro AI] Modelo ${model} indisponível/lento; alternando para ${preferredModels[i + 1]}...`
      );
    }
  }

  throw lastError;
}
