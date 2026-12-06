import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteSavingsGoal, updateSavingsGoal } from "@/lib/data/repository";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = await req.json();
  const updated = await updateSavingsGoal(auth.session.userId, id, {
    name: typeof body.name === "string" ? body.name : undefined,
    scope:
      body.scope === "business" || body.scope === "personal"
        ? body.scope
        : undefined,
    targetAmount:
      typeof body.targetAmount === "number" ? body.targetAmount : undefined,
    currentAmount:
      typeof body.currentAmount === "number" ? body.currentAmount : undefined,
    addAmount: typeof body.addAmount === "number" ? body.addAmount : undefined,
    recordTransaction:
      typeof body.recordTransaction === "boolean"
        ? body.recordTransaction
        : undefined,
    deadline: body.deadline !== undefined ? body.deadline : undefined,
  });
  if (!updated) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  return NextResponse.json(updated);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  await deleteSavingsGoal(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
