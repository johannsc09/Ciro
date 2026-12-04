import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createMeal } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();
  const meal = await createMeal(auth.session.userId, {
    name: String(body.name ?? "Refeição"),
    mealType: body.mealType ?? "lunch",
    calories: Number(body.calories ?? 0),
    proteinG: Number(body.proteinG ?? 0),
    carbsG: Number(body.carbsG ?? 0),
    fatG: Number(body.fatG ?? 0),
    items: Array.isArray(body.items) ? body.items : [],
  });
  return NextResponse.json(meal, { status: 201 });
}
