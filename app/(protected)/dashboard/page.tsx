import { Suspense } from "react";
import PersonalDashboard from "@/components/dashboard/PersonalDashboard";
import DriverHero from "@/components/dashboard/DriverHero";
import NextRaceWidget from "@/components/dashboard/NextRaceWidget";
import AppLayout from "@/components/layout/AppLayout";
import LiveNowBanner from "@/components/twitch/LiveNowBanner";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPersonalDashboardLayout } from "@/lib/dashboard/layout-queries";
import { getDashboardData } from "@/lib/dashboard/queries";
import NeuDashboardHero from "@/components/neu/NeuDashboardHero";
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
  const neu = design === "neu" ? await loadNeuExtras(data.identity.driver?.id ?? null) : null;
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
          neu ? (
            <NeuDashboardHero data={data} h2h={neu.h2h} live={neu.live} />
          ) : (
          <>
            <DriverHero data={data} />
            <Suspense fallback={null}>
              <LiveNowBanner leagueCode={data.identity.driver?.league?.code ?? null} />
            </Suspense>
            <NextRaceWidget race={data.nextRace} league={data.identity.driver?.league?.code ?? null} />
          </>
          )
        }
        initialLayout={layout}
        availableWidgetIds={availableWidgetIds}
      />
    </AppLayout>
  );
}

/** Head-to-Head (saved or nearest rival) and Twitch for the new start page; failures just hide the tile. */
async function loadNeuExtras(driverId: number | null) {
  const live = await getLiveSummary().catch(() => null);
  if (!driverId) return { h2h: null, live };
  const saved = await savedOpponentId(driverId);
  let h2h = saved ? await getH2HData(driverId, saved).catch(() => null) : null;
  if (!h2h) {
    const fallback = await defaultOpponentId(driverId).catch(() => null);
    h2h = fallback ? await getH2HData(driverId, fallback).catch(() => null) : null;
  }
  return { h2h, live };
}
