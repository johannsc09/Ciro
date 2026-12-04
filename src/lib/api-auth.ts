import { NextResponse } from "next/server";
import { getActiveSession, type ActiveSession } from "@/lib/supabase/server";

export async function requireSession(): Promise<
  { session: ActiveSession; errorResponse?: never } | { session?: never; errorResponse: NextResponse }
> {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return {
      errorResponse: NextResponse.json(
        { error: "Não autenticado" },
        { status: 401 }
      ),
    };
  }
  return { session };
}
