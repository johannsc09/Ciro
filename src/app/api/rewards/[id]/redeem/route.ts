import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { redeemUserReward } from "@/lib/data/repository";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await params;

  const result = await redeemUserReward(auth.session.userId, id);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error || "Não foi possível resgatar a recompensa." },
      { status: 400 }
    );
  }
  return NextResponse.json(result);
}
