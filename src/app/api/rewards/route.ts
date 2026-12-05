import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";
import {
  createUserReward,
  getRewardsOverviewStandalone,
} from "@/lib/data/repository";

const createRewardSchema = z.object({
  title: z.string().trim().min(1, "Informe o nome da recompensa").max(120),
  description: z.string().max(400).optional(),
  costPoints: z.coerce.number().int().min(0).max(100000).default(100),
  repeatable: z.boolean().optional(),
  pinned: z.boolean().optional(),
  linkedResolutionNodeId: z.string().nullable().optional(),
  category: z
    .enum(["pausa", "mimo", "experiencia", "compra", "geral"])
    .optional(),
});

export async function GET() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const overview = await getRewardsOverviewStandalone(auth.session.userId);
  return NextResponse.json(overview);
}

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const body = await req.json().catch(() => null);
  const parsed = createRewardSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos" },
      { status: 400 }
    );
  }

  const created = await createUserReward(auth.session.userId, parsed.data);
  return NextResponse.json(created, { status: 201 });
}
