import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { setBillPayment } from "@/lib/data/repository";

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
  const paid = Boolean(body.paid);

  try {
    const payment = await setBillPayment(auth.session.userId, id, monthKey, paid);
    return NextResponse.json(payment);
  } catch (err) {
    const msg =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Erro ao atualizar pagamento da conta";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
