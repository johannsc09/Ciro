import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createCardInvoiceItems } from "@/lib/data/repository";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = await req.json();

  const description = String(body.description ?? "").trim();
  const principalAmount = Number(body.principalAmount ?? body.amount ?? 0);
  if (!description || !principalAmount || principalAmount <= 0) {
    return NextResponse.json(
      { error: "Informe descrição e valor maior que zero." },
      { status: 400 }
    );
  }

  try {
    const result = await createCardInvoiceItems(auth.session.userId, {
      cardId: id,
      description,
      category: String(body.category ?? "Outros"),
      principalAmount,
      installments:
        body.installments !== undefined ? Number(body.installments) : 1,
      interestRate:
        body.interestRate !== undefined ? Number(body.interestRate) : 0,
      interestMode: body.interestMode === "total" ? "total" : "monthly",
      firstMonthKey:
        typeof body.firstMonthKey === "string" && body.firstMonthKey.trim()
          ? body.firstMonthKey.trim()
          : undefined,
      purchasedAt:
        typeof body.purchasedAt === "string" && body.purchasedAt.trim()
          ? body.purchasedAt.trim()
          : undefined,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Erro ao lançar compra na fatura";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
