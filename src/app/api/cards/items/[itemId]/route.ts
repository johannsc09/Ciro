import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import {
  deleteCardInvoiceItem,
  updateCardInvoiceItem,
} from "@/lib/data/repository";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ itemId: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { itemId } = await params;
  const body = await req.json();

  try {
    const result = await updateCardInvoiceItem(auth.session.userId, itemId, {
      description:
        typeof body.description === "string" ? body.description : undefined,
      category: typeof body.category === "string" ? body.category : undefined,
      amount: body.amount !== undefined ? Number(body.amount) : undefined,
      purchasedAt:
        typeof body.purchasedAt === "string" ? body.purchasedAt : undefined,
      monthKey: typeof body.monthKey === "string" ? body.monthKey : undefined,
    });
    if (!result) {
      return NextResponse.json({ error: "Lançamento não encontrado" }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (err) {
    const msg =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Erro ao atualizar lançamento da fatura";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ itemId: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { itemId } = await params;
  const rawScope = req.nextUrl.searchParams.get("scope");
  const scope =
    rawScope === "future" || rawScope === "all" ? rawScope : "single";

  try {
    const result = await deleteCardInvoiceItem(
      auth.session.userId,
      itemId,
      scope
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const msg =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Erro ao excluir lançamento da fatura";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
