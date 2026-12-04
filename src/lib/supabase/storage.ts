import crypto from "node:crypto";
import { isSupabaseConfigured, LOCAL_DEMO_USER_ID } from "./config";
import { createServerSupabaseClient } from "./server";

const MEDIA_BUCKET = "tonyboy-media";

function extensionFromMime(mimeType: string): string {
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("webp")) return "webp";
  if (mimeType.includes("gif")) return "gif";
  return "jpg";
}

/**
 * Faz upload da imagem para o Supabase Storage (bucket privado tonyboy-media)
 * e retorna a URL interna /api/media?path=... que nunca expira.
 * Em modo local (sem Supabase) ou se o upload falhar, faz fallback seguro para data URL.
 */
export async function storeUserImage(
  userId: string,
  imageBase64: string,
  mimeType: string
): Promise<string> {
  const fallbackDataUrl = `data:${mimeType};base64,${imageBase64}`;

  if (!isSupabaseConfigured() || userId === LOCAL_DEMO_USER_ID) {
    return fallbackDataUrl;
  }

  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return fallbackDataUrl;

    const ext = extensionFromMime(mimeType);
    const storagePath = `${userId}/uploads/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const bytes = Buffer.from(imageBase64, "base64");

    const { error } = await supabase.storage
      .from(MEDIA_BUCKET)
      .upload(storagePath, bytes, {
        contentType: mimeType,
        upsert: false,
      });

    if (error) {
      console.warn("Supabase Storage upload fallback:", error.message);
      return fallbackDataUrl;
    }

    return `/api/media?path=${encodeURIComponent(storagePath)}`;
  } catch (err) {
    console.warn("Supabase Storage upload exception:", err);
    return fallbackDataUrl;
  }
}
