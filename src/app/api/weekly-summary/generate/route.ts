import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { generateWeeklySummaryForUser } from "@/lib/ai/weekly-summary";

export async function POST() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const summary = await generateWeeklySummaryForUser(auth.session.userId);
  return NextResponse.json(summary, { status: 201 });
}
