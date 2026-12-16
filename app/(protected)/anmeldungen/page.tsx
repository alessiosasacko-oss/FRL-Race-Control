import { notFound, redirect } from "next/navigation";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPrincipalTeams } from "@/lib/teams/principal-teams";

/** /anmeldungen opens the sign-ups of the user's own team. */
export default async function TeamAttendanceIndexPage() {
  const user = await requireAuthenticatedUser();
  const [team] = await getPrincipalTeams(user.id);
  if (!team) return notFound();
  redirect(`/anmeldungen/${team.id}`);
}
