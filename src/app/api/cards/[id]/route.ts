import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteCreditCard, updateCreditCard } from "@/lib/data/repository";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = await req.json();
  const updated = await updateCreditCard(auth.session.userId, id, {
    scope:
      body.scope === "business" || body.scope === "personal"
        ? body.scope
        : undefined,
    name: typeof body.name === "string" ? body.name : undefined,
    brand: typeof body.brand === "string" ? body.brand : undefined,
    creditLimit:
      body.creditLimit !== undefined ? Number(body.creditLimit) : undefined,
    closingDay:
      body.closingDay !== undefined ? Number(body.closingDay) : undefined,
    dueDay: body.dueDay !== undefined ? Number(body.dueDay) : undefined,
    color: typeof body.color === "string" ? body.color : undefined,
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
  await deleteCreditCard(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
