import { NextResponse } from "next/server";
import { getActiveSession } from "@/lib/supabase/server";
import { isGeminiConfigured } from "@/lib/supabase/config";

export async function GET() {
  const session = await getActiveSession();
  if (!session.authenticated) {
    return NextResponse.json({ status: "ok", authenticated: false });
  }
  return NextResponse.json({
    status: "ok",
    storageMode: session.storageMode,
    aiMode: isGeminiConfigured() ? "gemini" : "demo",
    authenticated: true,
  });
}
