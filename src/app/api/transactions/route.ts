import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createTransaction } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();
  const tx = await createTransaction(auth.session.userId, {
    scope: body.scope === "business" ? "business" : "personal",
    type: body.type === "income" ? "income" : "expense",
    amount: Number(body.amount ?? 0),
    category: String(body.category ?? "Outros"),
    description: String(body.description ?? ""),
    subscriptionId:
      typeof body.subscriptionId === "string" && body.subscriptionId.trim()
        ? body.subscriptionId.trim()
        : null,
    savingsGoalId:
      typeof body.savingsGoalId === "string" && body.savingsGoalId.trim()
        ? body.savingsGoalId.trim()
        : null,
    cardInvoiceId:
      typeof body.cardInvoiceId === "string" && body.cardInvoiceId.trim()
        ? body.cardInvoiceId.trim()
        : null,
    occurredAt: body.occurredAt,
  });
  return NextResponse.json(tx, { status: 201 });
}
