import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireSession } from "@/lib/api-auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  isWebPushConfigured,
  sendPushToSubscriptions,
  type StoredPushSubscription,
} from "@/lib/push/web-push-server";

export async function POST() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  if (!isSupabaseConfigured() || !isWebPushConfigured()) {
    return NextResponse.json(
      { ok: false, reason: "push_not_configured" },
      { status: 503 }
    );
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!serviceKey || !supabaseUrl) {
    return NextResponse.json(
      { ok: false, reason: "server_not_configured" },
      { status: 500 }
    );
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: subs } = await admin
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth")
    .eq("user_id", auth.session.userId);

  const list = (subs ?? []) as StoredPushSubscription[];
  if (list.length === 0) {
    return NextResponse.json(
      { ok: false, reason: "no_subscription" },
      { status: 404 }
    );
  }

  const result = await sendPushToSubscriptions(admin, list, {
    title: "Ciro: alertas em segundo plano ativos",
    body: "Teste entregue pelo servidor! Seus lembretes vão chegar mesmo com o app fechado.",
    url: "/",
    tag: `ciro-push-test-${Date.now()}`,
  });

  return NextResponse.json({ ok: result.sent > 0, ...result });
}
