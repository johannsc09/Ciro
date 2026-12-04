import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteSubscription, updateSubscription } from "@/lib/data/repository";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = await req.json();
  const updated = await updateSubscription(auth.session.userId, id, {
    scope:
      body.scope === "business" || body.scope === "personal"
        ? body.scope
        : undefined,
    kind:
      body.kind === "fixed" || body.kind === "budget"
        ? body.kind
        : undefined,
    name: typeof body.name === "string" ? body.name : undefined,
    amount: body.amount !== undefined ? Number(body.amount) : undefined,
    billingCycle:
      body.billingCycle === "monthly" || body.billingCycle === "yearly"
        ? body.billingCycle
        : undefined,
    billingDay:
      body.billingDay !== undefined ? Number(body.billingDay) : undefined,
    category: typeof body.category === "string" ? body.category : undefined,
    active: typeof body.active === "boolean" ? body.active : undefined,
  });
  if (!updated) {
    return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  }
  return NextResponse.json(updated);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  await deleteSubscription(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
