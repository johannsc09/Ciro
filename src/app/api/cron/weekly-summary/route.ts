import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, LOCAL_DEMO_USER_ID } from "@/lib/supabase/config";
import { generateWeeklySummaryForUser } from "@/lib/ai/weekly-summary";

function verifyBearerToken(authHeader: string | null, secret: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice(7);
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(secret, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const isProd = process.env.NODE_ENV === "production";

  // Fail-closed: em produção ou com Supabase configurado, CRON_SECRET é obrigatório
  if (!secret) {
    if (isProd || isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Cron indisponível: CRON_SECRET não configurado" },
        { status: 503 }
      );
    }
  } else if (!verifyBearerToken(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isSupabaseConfigured()) {
    const summary = await generateWeeklySummaryForUser(LOCAL_DEMO_USER_ID);
    return NextResponse.json({ ok: true, count: 1, summaryId: summary.id });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY not configured" },
      { status: 500 }
    );
  }

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    serviceKey
  );
  const { data: profiles } = await admin.from("profiles").select("user_id");
  const userIds = (profiles ?? []).map((p) => p.user_id as string);

  let generated = 0;
  for (const uid of userIds) {
    await generateWeeklySummaryForUser(uid);
    generated += 1;
  }

  return NextResponse.json({ ok: true, count: generated });
}
