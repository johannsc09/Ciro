import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteTransaction, updateTransaction } from "@/lib/data/repository";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = await req.json();
  const updated = await updateTransaction(auth.session.userId, id, {
    scope:
      body.scope === "business" || body.scope === "personal"
        ? body.scope
        : undefined,
    type:
      body.type === "income" || body.type === "expense"
        ? body.type
        : undefined,
    amount:
      body.amount !== undefined ? Number(body.amount) : undefined,
    category:
      typeof body.category === "string" ? body.category : undefined,
    description:
      typeof body.description === "string" ? body.description : undefined,
    subscriptionId:
      body.subscriptionId === null
        ? null
        : typeof body.subscriptionId === "string"
          ? body.subscriptionId.trim() || null
          : undefined,
    savingsGoalId:
      body.savingsGoalId === null
        ? null
        : typeof body.savingsGoalId === "string"
          ? body.savingsGoalId.trim() || null
          : undefined,
    cardInvoiceId:
      body.cardInvoiceId === null
        ? null
        : typeof body.cardInvoiceId === "string"
          ? body.cardInvoiceId.trim() || null
          : undefined,
    occurredAt:
      typeof body.occurredAt === "string" ? body.occurredAt : undefined,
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
  await deleteTransaction(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
