import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteMeal, updateMeal } from "@/lib/data/repository";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = await req.json();

  const updated = await updateMeal(auth.session.userId, id, {
    name: typeof body.name === "string" ? body.name : undefined,
    mealType:
      body.mealType === "breakfast" ||
      body.mealType === "lunch" ||
      body.mealType === "dinner" ||
      body.mealType === "snack"
        ? body.mealType
        : undefined,
    calories: body.calories !== undefined ? Number(body.calories) : undefined,
    proteinG: body.proteinG !== undefined ? Number(body.proteinG) : undefined,
    carbsG: body.carbsG !== undefined ? Number(body.carbsG) : undefined,
    fatG: body.fatG !== undefined ? Number(body.fatG) : undefined,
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
  await deleteMeal(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
