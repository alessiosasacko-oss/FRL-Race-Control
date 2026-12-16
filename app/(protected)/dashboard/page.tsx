import { Suspense } from "react";
import PersonalDashboard from "@/components/dashboard/PersonalDashboard";
import DriverHero from "@/components/dashboard/DriverHero";
import NextRaceWidget from "@/components/dashboard/NextRaceWidget";
import SignupCard from "@/components/attendance/SignupCard";
import AppLayout from "@/components/layout/AppLayout";
import LiveNowBanner from "@/components/twitch/LiveNowBanner";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPersonalDashboardLayout } from "@/lib/dashboard/layout-queries";
import { getDashboardData } from "@/lib/dashboard/queries";
import RemakeStart from "@/components/remake/RemakeStart";
import { getRemakeRaces, nextRemakeRace } from "@/lib/remake/races";
import { getRemakeTopDrivers } from "@/lib/remake/standings";
import { getAppDesign } from "@/lib/design/app-design-server";
import { getH2HData, defaultOpponentId } from "@/lib/h2h/queries";
import { savedOpponentId } from "@/lib/h2h/opponent-cookie";
import { getLiveSummary } from "@/lib/twitch/live-queries";
import type { DashboardWidgetData } from "@/lib/dashboard/types";

export default async function DashboardPage() {
  const user = await requireAuthenticatedUser();
  const dataPromise = getDashboardData(user.id, user.unreadNotificationCount);
  const layoutPromise = getPersonalDashboardLayout(
    user.id,
    user.roles,
    dataPromise.then((data) => Boolean(data.identity.driver)),
  );
  const [data, { layout, availableWidgetIds }, design] = await Promise.all([
    dataPromise,
    layoutPromise,
    getAppDesign(),
  ]);
  const remake = design === "remake" ? await loadRemake(data) : null;
  if (remake) {
    return (
      <AppLayout>
        <SignupCard userId={user.id} className="mb-4" />
        <RemakeStart data={data} {...remake} />
      </AppLayout>
    );
  }
  const widgetData = {
    nextRace: data.nextRace,
    championship: data.championship,
    seasonProgress: data.seasonProgress,
    latestResult: data.latestResult,
    teamFinance: data.teamFinance,
    notifications: data.notifications,
    unreadNotificationCount: data.unreadNotificationCount,
  } satisfies DashboardWidgetData;

  return (
    <AppLayout>
      <PersonalDashboard
        key={layout.updatedAt}
        data={widgetData}
        pinnedContent={
          <>
            <SignupCard userId={user.id} />
            <DriverHero data={data} />
            <Suspense fallback={null}>
              <LiveNowBanner leagueCode={data.identity.driver?.league?.code ?? null} />
            </Suspense>
            <NextRaceWidget race={data.nextRace} league={data.identity.driver?.league?.code ?? null} />
          </>
        }
        initialLayout={layout}
        availableWidgetIds={availableWidgetIds}
      />
    </AppLayout>
  );
}

/** Everything the remake start page shows; each part fails on its own and just hides its card. */
async function loadRemake(data: Awaited<ReturnType<typeof getDashboardData>>) {
  const driverId = data.identity.driver?.id ?? null;
  const leagueId = data.identity.driver?.league?.id ?? null;
  const seasonId = data.identity.season?.id ?? null;
  const [live, races, top] = await Promise.all([
    getLiveSummary().catch(() => null),
    seasonId ? getRemakeRaces(seasonId, leagueId).catch(() => []) : Promise.resolve([]),
    seasonId && leagueId ? getRemakeTopDrivers(seasonId, leagueId).catch(() => []) : Promise.resolve([]),
  ]);
  const next = nextRemakeRace(races);
  const last = [...races].filter((race) => race.status === "COMPLETED").sort((a, b) => b.round - a.round)[0] ?? null;
  const base = { next, last, totalRounds: races.length, top, live };
  if (!driverId) return { ...base, h2h: null };
  const saved = await savedOpponentId(driverId);
  let h2h = saved ? await getH2HData(driverId, saved).catch(() => null) : null;
  if (!h2h) {
    const fallback = await defaultOpponentId(driverId).catch(() => null);
    h2h = fallback ? await getH2HData(driverId, fallback).catch(() => null) : null;
  }
  return { ...base, h2h };
}
