import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isWebPushConfigured } from "@/lib/push/web-push-server";

function isValidPushEndpoint(endpoint: string): boolean {
  if (endpoint.length < 16 || endpoint.length > 2048) return false;
  try {
    const parsed = new URL(endpoint);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export async function GET() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null;
  if (!isSupabaseConfigured() || !isWebPushConfigured()) {
    return NextResponse.json({
      configured: false,
      count: 0,
      publicKey,
    });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({
      configured: false,
      count: 0,
      publicKey,
    });
  }
  const { count } = await supabase
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", auth.session.userId);

  return NextResponse.json({
    configured: true,
    count: count ?? 0,
    publicKey,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  if (!isSupabaseConfigured() || !isWebPushConfigured()) {
    return NextResponse.json(
      { ok: false, reason: "push_not_configured" },
      { status: 503 }
    );
  }

  const body = await req.json().catch(() => null);
  const endpoint =
    typeof body?.endpoint === "string" ? body.endpoint.trim() : "";
  const p256dh =
    typeof body?.keys?.p256dh === "string" ? body.keys.p256dh.trim() : "";
  const authKey =
    typeof body?.keys?.auth === "string" ? body.keys.auth.trim() : "";

  if (
    !isValidPushEndpoint(endpoint) ||
    p256dh.length < 16 ||
    p256dh.length > 512 ||
    authKey.length < 8 ||
    authKey.length > 256
  ) {
    return NextResponse.json(
      { error: "Inscrição push inválida" },
      { status: 400 }
    );
  }

  const userAgent = req.headers.get("user-agent")?.slice(0, 280) ?? null;
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, reason: "push_not_configured" },
      { status: 503 }
    );
  }
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: auth.session.userId,
      endpoint,
      p256dh,
      auth: authKey,
      user_agent: userAgent,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,endpoint" }
  );

  if (error) {
    return NextResponse.json(
      { error: "Não foi possível salvar a inscrição push" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true });
  }

  const body = await req.json().catch(() => null);
  const endpoint =
    typeof body?.endpoint === "string" ? body.endpoint.trim() : "";
  if (!endpoint) {
    return NextResponse.json({ error: "endpoint obrigatório" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ ok: true });
  }
  await supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", auth.session.userId)
    .eq("endpoint", endpoint);

  return NextResponse.json({ ok: true });
}
