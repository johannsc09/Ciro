import { redirect } from "next/navigation";
import { getActiveSession } from "@/lib/supabase/server";
import { TonyProvider } from "@/context/TonyContext";
import { AppShell } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getActiveSession();
  if (!session.authenticated) {
    redirect("/auth");
  }

  return (
    <TonyProvider>
      <AppShell />
    </TonyProvider>
  );
}
