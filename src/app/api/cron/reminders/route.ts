import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  isWebPushConfigured,
  sendPushToSubscriptions,
  type StoredPushSubscription,
} from "@/lib/push/web-push-server";

function verifyBearerToken(authHeader: string | null, secret: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice(7);
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(secret, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function handleDispatch(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "Cron indisponível: CRON_SECRET não configurado" },
      { status: 503 }
    );
  }
  if (!verifyBearerToken(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isSupabaseConfigured() || !isWebPushConfigured()) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "push_or_supabase_not_configured",
    });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!serviceKey || !supabaseUrl) {
    return NextResponse.json(
      { error: "Supabase service role não configurado" },
      { status: 500 }
    );
  }

  const admin = createClient(supabaseUrl, serviceKey);

  // Busca todas as inscrições push ativas e agrupa por usuário
  const { data: subsData, error: subsError } = await admin
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth");

  if (subsError) {
    return NextResponse.json(
      { error: "Falha ao ler inscrições push" },
      { status: 500 }
    );
  }

  const subsByUser = new Map<string, StoredPushSubscription[]>();
  for (const row of (subsData ?? []) as StoredPushSubscription[]) {
    const existing = subsByUser.get(row.user_id) ?? [];
    existing.push(row);
    subsByUser.set(row.user_id, existing);
  }

  const subscribedUserIds = Array.from(subsByUser.keys());
  if (subscribedUserIds.length === 0) {
    return NextResponse.json({ ok: true, checked: 0, sent: 0 });
  }

  const nowIso = new Date().toISOString();
  const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const { data: dueReminders, error: remError } = await admin
    .from("reminders")
    .select("id, user_id, title, remind_at")
    .in("user_id", subscribedUserIds)
    .eq("completed", false)
    .is("notified_at", null)
    .lte("remind_at", nowIso)
    .gte("remind_at", cutoffIso)
    .order("remind_at", { ascending: true })
    .limit(100);

  if (remError) {
    return NextResponse.json(
      { error: "Falha ao ler lembretes pendentes" },
      { status: 500 }
    );
  }

  const list = (dueReminders ?? []) as Array<{
    id: string;
    user_id: string;
    title: string;
    remind_at: string;
  }>;

  let remindersDelivered = 0;
  let pushesSent = 0;
  let staleRemoved = 0;

  for (const reminder of list) {
    const userSubs = subsByUser.get(reminder.user_id) ?? [];
    if (userSubs.length === 0) continue;

    const result = await sendPushToSubscriptions(admin, userSubs, {
      title: "Lembrete Ciro",
      body: reminder.title,
      url: "/",
      tag: `${reminder.id}:${reminder.remind_at}`,
    });

    pushesSent += result.sent;
    staleRemoved += result.removed;

    // Marca como notificado quando entregue ou quando todas as inscrições expiraram
    if (result.sent > 0 || result.removed === userSubs.length) {
      await admin
        .from("reminders")
        .update({ notified_at: nowIso })
        .eq("id", reminder.id);
      if (result.sent > 0) {
        remindersDelivered += 1;
      }
    }
  }

  return NextResponse.json({
    ok: true,
    checked: list.length,
    remindersDelivered,
    pushesSent,
    staleRemoved,
  });
}

export async function GET(req: NextRequest) {
  return handleDispatch(req);
}

export async function POST(req: NextRequest) {
  return handleDispatch(req);
}
