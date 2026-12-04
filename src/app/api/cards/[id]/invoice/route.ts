import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { upsertCardInvoice } from "@/lib/data/repository";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = await req.json();
  const monthKey = String(
    body.monthKey || new Date().toISOString().slice(0, 7)
  );

  try {
    const invoice = await upsertCardInvoice(
      auth.session.userId,
      id,
      monthKey,
      {
        amount:
          body.amount !== undefined ? Number(body.amount) : undefined,
        paid: typeof body.paid === "boolean" ? body.paid : undefined,
      }
    );
    return NextResponse.json(invoice);
  } catch (err) {
    const msg =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Erro ao salvar fatura";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
