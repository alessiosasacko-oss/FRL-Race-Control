import { notFound, redirect } from "next/navigation";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPrincipalTeams } from "@/lib/teams/principal-teams";

/** /teamchef opens the user's own team channel. */
export default async function TeamPrincipalIndexPage() {
  const user = await requireAuthenticatedUser();
  const [team] = await getPrincipalTeams(user.id);
  if (!team) return notFound();
  redirect(`/teamchef/${team.id}`);
}
