import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteUserReward, updateUserReward } from "@/lib/data/repository";
import type { RewardCategory } from "@/types/domain";

const VALID_CATEGORIES: RewardCategory[] = [
  "pausa",
  "mimo",
  "experiencia",
  "compra",
  "geral",
];

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  // Allowlist explícita de campos permitidos
  const patch: Parameters<typeof updateUserReward>[2] = {};
  if (typeof body.title === "string" && body.title.trim().length > 0) {
    patch.title = body.title.trim().slice(0, 120);
  }
  if (typeof body.description === "string") {
    patch.description = body.description.slice(0, 400);
  }
  if (typeof body.costPoints === "number" && Number.isFinite(body.costPoints)) {
    patch.costPoints = Math.max(0, Math.min(100000, Math.round(body.costPoints)));
  }
  if (typeof body.repeatable === "boolean") {
    patch.repeatable = body.repeatable;
  }
  if (typeof body.pinned === "boolean") {
    patch.pinned = body.pinned;
  }
  if (
    body.linkedResolutionNodeId === null ||
    typeof body.linkedResolutionNodeId === "string"
  ) {
    patch.linkedResolutionNodeId = body.linkedResolutionNodeId || null;
  }
  if (
    typeof body.category === "string" &&
    VALID_CATEGORIES.includes(body.category as RewardCategory)
  ) {
    patch.category = body.category as RewardCategory;
  }
  if (typeof body.archived === "boolean") {
    patch.archived = body.archived;
  }

  const updated = await updateUserReward(auth.session.userId, id, patch);
  if (!updated) {
    return NextResponse.json({ error: "Não encontrada" }, { status: 404 });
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
  await deleteUserReward(auth.session.userId, id);
  return NextResponse.json({ ok: true });
}
