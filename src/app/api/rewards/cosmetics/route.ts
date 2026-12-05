import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import {
  equipUserCosmetics,
  purchaseRareCosmetic,
} from "@/lib/data/repository";
import { isCosmeticId } from "@/lib/rewards/cosmetics";
import type { CosmeticSlot, EquippedCosmetics } from "@/types/domain";

const ALLOWED_SLOTS: CosmeticSlot[] = ["head", "eyewear", "accessory", "aura"];

export async function PATCH(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: EquippedCosmetics = {};

  for (const slot of ALLOWED_SLOTS) {
    if (!(slot in body)) continue;
    const raw = body[slot];
    if (raw === null || raw === "") {
      patch[slot] = null;
    } else if (isCosmeticId(raw)) {
      patch[slot] = raw;
    }
  }

  const result = await equipUserCosmetics(auth.session.userId, patch);
  return NextResponse.json(result);
}

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (!isCosmeticId(body.cosmeticId)) {
    return NextResponse.json(
      { error: "Cosmético inválido." },
      { status: 400 }
    );
  }

  const result = await purchaseRareCosmetic(
    auth.session.userId,
    body.cosmeticId
  );
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error || "Não foi possível desbloquear este item." },
      { status: 400 }
    );
  }
  return NextResponse.json(result);
}
