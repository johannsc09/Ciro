import { NextResponse } from "next/server";
import { getActiveSession } from "@/lib/supabase/server";
import { isGeminiConfigured } from "@/lib/supabase/config";
import { getOverview } from "@/lib/data/repository";

export async function GET() {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  const overview = await getOverview(session.userId, {
    storageMode: session.storageMode,
    aiMode: isGeminiConfigured() ? "gemini" : "demo",
    authenticated: true,
    userEmail: session.email,
  });

  return NextResponse.json(overview);
}
