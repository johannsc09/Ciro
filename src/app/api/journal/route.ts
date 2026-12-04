import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { createJournalEntry } from "@/lib/data/repository";

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();
  const entry = await createJournalEntry(auth.session.userId, {
    title: String(body.title ?? ""),
    content: String(body.content ?? ""),
    mood: String(body.mood ?? "neutro"),
    tags: Array.isArray(body.tags) ? body.tags : [],
    entryType: body.entryType === "journal" ? "journal" : "note",
  });
  return NextResponse.json(entry, { status: 201 });
}
