import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { isSupabaseConfigured, LOCAL_DEMO_USER_ID } from "./config";

export async function createServerSupabaseClient() {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(
          cookiesToSet: Array<{
            name: string;
            value: string;
            options: CookieOptions;
          }>
        ) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Cookie writes inside Server Components can be safely ignored
          }
        },
      },
    }
  );
}

export interface ActiveSession {
  userId: string;
  email: string | null;
  storageMode: "supabase" | "local";
  authenticated: boolean;
}

export async function getActiveSession(): Promise<ActiveSession> {
  if (!isSupabaseConfigured()) {
    return {
      userId: LOCAL_DEMO_USER_ID,
      email: null,
      storageMode: "local",
      authenticated: true,
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      userId: LOCAL_DEMO_USER_ID,
      email: null,
      storageMode: "local",
      authenticated: true,
    };
  }

  // Valida o JWT localmente via JWKS (quando disponível) com fallback automático para getUser()
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  const claims = claimsData?.claims;
  if (!claimsError && claims && typeof claims.sub === "string" && claims.sub) {
    return {
      userId: claims.sub,
      email: typeof claims.email === "string" ? claims.email : null,
      storageMode: "supabase",
      authenticated: true,
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      userId: "",
      email: null,
      storageMode: "supabase",
      authenticated: false,
    };
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    storageMode: "supabase",
    authenticated: true,
  };
}
