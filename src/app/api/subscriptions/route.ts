import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createSubscription } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();
  const sub = await createSubscription(auth.session.userId, {
    scope: body.scope === "business" ? "business" : "personal",
    kind: body.kind === "budget" ? "budget" : "fixed",
    name: String(body.name ?? ""),
    amount: Number(body.amount ?? 0),
    billingCycle: body.billingCycle === "yearly" ? "yearly" : "monthly",
    billingDay: Number(body.billingDay ?? 1),
    category: String(body.category ?? "Assinaturas"),
  });
  return NextResponse.json(sub, { status: 201 });
}
