import { after } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { maybeRunMemberSync } from "@/lib/discord/member-sync";
import DeferredAppAutoRefresh from "@/components/live/DeferredAppAutoRefresh";
import AppShell from "@/components/layout/AppShell";

type ProtectedLayoutProps = {
  children: React.ReactNode;
};

export default async function ProtectedLayout({
  children,
}: ProtectedLayoutProps) {
  const user = await requireAuthenticatedUser();
  // Discord → app sync (roles, names) runs in the background at most every few minutes.
  after(maybeRunMemberSync);

  return (
    <AppShell user={user}>
      {children}
      <DeferredAppAutoRefresh />
    </AppShell>
  );
}
