import { TonyProvider } from "@/context/TonyContext";
import { AppShell } from "@/components/AppShell";

export default function HomePage() {
  return (
    <TonyProvider>
      <AppShell />
    </TonyProvider>
  );
}
