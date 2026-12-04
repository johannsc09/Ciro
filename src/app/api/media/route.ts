import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const MEDIA_BUCKET = "tonyboy-media";
const SAFE_MEDIA_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
]);

export async function GET(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const userId = auth.session.userId;

  const storagePath = req.nextUrl.searchParams.get("path")?.trim();
  if (
    !storagePath ||
    !storagePath.startsWith(`${userId}/`) ||
    storagePath.includes("..") ||
    storagePath.includes("\\")
  ) {
    return NextResponse.json({ error: "Caminho de mídia inválido" }, { status: 403 });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Storage indisponível" }, { status: 503 });
  }

  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .download(storagePath);

  if (error || !data) {
    return NextResponse.json({ error: "Arquivo não encontrado" }, { status: 404 });
  }

  const rawType = (data.type || "").split(";")[0].trim().toLowerCase();
  const isSafeInline = SAFE_MEDIA_MIMES.has(rawType);
  const contentType = isSafeInline ? rawType : "application/octet-stream";

  const arrayBuffer = await data.arrayBuffer();
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };
  if (!isSafeInline) {
    headers["Content-Disposition"] = "attachment";
  }

  return new NextResponse(arrayBuffer, {
    status: 200,
    headers,
  });
}
