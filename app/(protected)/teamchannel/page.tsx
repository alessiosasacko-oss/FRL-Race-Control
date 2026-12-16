import { notFound, redirect } from "next/navigation";
import { getMemberTeams } from "@/lib/attendance/queries";
import { requireAuthenticatedUser } from "@/lib/auth/session";

/** /teamchannel opens the channel of the user's own team. */
export default async function TeamChannelIndexPage() {
  const user = await requireAuthenticatedUser();
  const [team] = await getMemberTeams(user.id);
  if (!team) return notFound();
  redirect(`/teamchannel/${team.id}`);
}
