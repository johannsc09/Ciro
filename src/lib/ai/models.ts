import { GoogleGenAI } from "@google/genai";

export const CHAT_MODEL_CHAIN = [
  "gemini-4-hydrogen",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
] as const;

export const PRIMARY_MODEL_LABEL = "Gemini 4 Hydrogen";

function isRetryableModelError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = (err as { status?: number }).status;
  const code = (err as { code?: number | string }).code;
  const name = String((err as { name?: string }).name ?? "");
  const msg = String((err as { message?: string }).message ?? "").toLowerCase();
  return (
    status === 404 ||
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    code === 404 ||
    code === "NOT_FOUND" ||
    name.includes("Abort") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("aborted") ||
    msg.includes("timeout") ||
    msg.includes("not found") ||
    msg.includes("not_found") ||
    msg.includes("not supported") ||
    msg.includes("unavailable") ||
    msg.includes("deadline") ||
    msg.includes("fetch failed")
  );
}

export async function createInteractionWithFallback(
  client: GoogleGenAI,
  buildParams: (model: string, isFallback: boolean) => Record<string, unknown>,
  preferredModels: readonly string[] = CHAT_MODEL_CHAIN,
  timeoutMs = 25000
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
