import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createCreditCard } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();

  try {
    const card = await createCreditCard(auth.session.userId, {
      scope: body.scope === "business" ? "business" : "personal",
      name: String(body.name ?? "Cartão"),
      brand: String(body.brand ?? "Visa"),
      creditLimit: Number(body.creditLimit ?? 0),
      closingDay: Number(body.closingDay ?? 1),
      dueDay: Number(body.dueDay ?? 10),
      color: String(body.color ?? "violet"),
    });
    return NextResponse.json(card, { status: 201 });
  } catch (err) {
    const msg =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Erro ao criar cartão (rode migration_etapa3_finances.sql no Supabase)";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
