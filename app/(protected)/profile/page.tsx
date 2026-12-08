import Image from "next/image";
import Link from "next/link";
import {
  Award,
  BellRing,
  Crown,
  Flag,
  Gauge,
  Medal,
  Settings,
  Sparkles,
  Trophy,
  UserRound,
} from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import CountryFlag from "@/components/ui/CountryFlag";
import { roleLabels } from "@/domain";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getProfileData } from "@/lib/profile/queries";
import { getDriverById } from "@/lib/master-data/queries";
import DriverImageUploader from "@/components/drivers/DriverImageUploader";
import DriverCareerStatsEditor from "@/components/drivers/DriverCareerStatsEditor";
import ReplayTourButton from "@/components/onboarding/ReplayTourButton";
import TwitchChannelForm from "@/components/twitch/TwitchChannelForm";
import { getPrismaClient } from "@/lib/db/prisma";
import { canManageWrapped } from "@/lib/wrapped/access";
import { listMyPublishedWrapped } from "@/lib/wrapped/queries";

const statConfig = [
  { key: "races", label: "Rennen", icon: Flag },
  { key: "wins", label: "Siege", icon: Trophy },
  { key: "podiums", label: "Podien", icon: Medal },
  { key: "poles", label: "Pole Positions", icon: Gauge },
  { key: "fastestLaps", label: "Schnellste Runden", icon: Award },
  { key: "championships", label: "Meisterschaften", icon: Crown },
] as const;

export default async function ProfilePage() {
  const user = await requireAuthenticatedUser();
  const [data, myWrapped] = await Promise.all([getProfileData(user.id), listMyPublishedWrapped(user.id)]);
  const latestWrapped = myWrapped[0] ?? null;
  const driverDetail = data.driver ? await getDriverById(data.driver.id) : null;
  const twitch = data.driver
    ? await getPrismaClient().driver.findUnique({ where: { id: data.driver.id }, select: { twitchLogin: true, twitchVerifiedAt: true } })
    : null;
  const twitchLogin = twitch?.twitchLogin ?? null;
  const avatarUrl = driverDetail?.imageUrl ?? data.user.avatarUrl;
  const career = driverDetail?.careerStats;
  // The profile shows the career numbers the driver maintains (automatic + own corrections).
  const statistics = career
    ? { races: career.raceStarts, wins: career.wins, podiums: career.podiums, poles: career.poles, fastestLaps: career.fastestLaps, championships: data.statistics.championships }
    : data.statistics;

  return (
    <AppLayout>
      <div className="space-y-6">
        <section className="relative overflow-hidden rounded-2xl border border-blue-500/25 bg-gradient-to-br from-blue-600/20 via-[var(--color-card)] to-[var(--color-card)] p-6 sm:p-8">
          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
            {avatarUrl ? (
              <Image
                src={avatarUrl}
                alt=""
                width={112}
                height={112}
                className="size-28 rounded-3xl border border-blue-400/30 object-cover"
              />
            ) : (
              <span className="flex size-28 items-center justify-center rounded-3xl bg-blue-600">
                <UserRound size={44} />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-300">
                Fahrerprofil
              </p>
              <h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl">
                {data.driver ? <CountryFlag countryCode={data.driver.countryCode} fallbackFlag={data.driver.flag} size="lg" /> : null}{" "}
                {data.driver?.name ?? data.user.displayName}
              </h1>
              {data.driver ? (
                <div className="mt-3 flex flex-wrap gap-2 text-sm text-slate-300">
                  <span>#{data.driver.number}</span>
                  <span>·</span>
                  <CountryFlag countryCode={data.driver.countryCode} fallbackFlag={data.driver.flag} showLabel />
                  <span>·</span>
                  <span>
                    {data.driver.team?.name ?? "Ohne Team"}
                  </span>
                  <span>·</span>
                  <span>{data.driver.league?.code ?? "Ohne aktuelle Liga"}</span>
                  {data.driver.eaName ? (
                    <>
                      <span>·</span>
                      <span>EA: {data.driver.eaName}</span>
                    </>
                  ) : null}
                </div>
              ) : (
                <p className="mt-3 text-slate-300">
                  Noch kein Fahrer mit diesem Benutzer verbunden.
                </p>
              )}
              <p className="mt-3 text-xs uppercase tracking-wider text-slate-500">
                {data.user.roles
                  .map((role) => roleLabels[role])
                  .join(" · ")}
              </p>
            </div>
            <div className="flex flex-col items-stretch gap-1 sm:items-end">
              <Link href="/settings" className="wizard-secondary-button">
                <Settings size={18} />
                Einstellungen
              </Link>
              <ReplayTourButton />
              {canManageWrapped(user.roles) ? (
                <Link
                  href="/admin/wrapped"
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold text-slate-400 transition hover:bg-white/5 hover:text-white"
                >
                  <Sparkles size={15} />
                  FRL Wrapped verwalten
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        {latestWrapped ? (
          <Link
            href={`/wrapped/${latestWrapped.seasonId}`}
            className="group flex items-center gap-4 rounded-2xl border border-[color-mix(in_srgb,var(--color-primary)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-primary)_14%,var(--color-card))] p-5 transition hover:border-[var(--color-primary)]"
          >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[var(--color-primary)] text-white">
              <Sparkles size={22} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-black italic text-white">Dein FRL Wrapped {latestWrapped.seasonName}</span>
              <span className="block text-sm text-slate-300">Deine Saison in Zahlen – tippe zum Ansehen.</span>
            </span>
          </Link>
        ) : null}

        <section>
          <div className="mb-4 flex items-center gap-3">
            <BellRing className="text-blue-400" />
            <div>
              <h2 className="text-2xl font-bold text-white">
                Karrierestatistik
              </h2>
              <p className="text-sm text-slate-400">
                Aus veröffentlichten Rennresultaten und Meisterschaftsdaten
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {statConfig.map((stat) => {
              const Icon = stat.icon;
              return (
                <article key={stat.key} className="master-card">
                  <Icon className="text-blue-400" size={22} />
                  <p className="mt-4 text-3xl font-bold text-white">
                    {statistics[stat.key]}
                  </p>
                  <p className="mt-1 text-sm text-slate-400">
                    {stat.label}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {driverDetail ? (
          <section aria-labelledby="profile-edit-title" className="surface-panel p-4 sm:p-6">
            <p className="eyebrow">Mein Fahrerprofil</p>
            <h2 id="profile-edit-title" className="mt-1 text-xl font-black uppercase text-white">Profilbild, Twitch &amp; Statistik</h2>
            <p className="mt-2 max-w-3xl text-sm text-slate-400">
              Dein Profilbild erscheint überall in der App. Die Statistik kannst du ergänzen, z. B. mit Rennen aus früheren Saisons.
            </p>
            <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-4">
                <DriverImageUploader driverId={driverDetail.id} driverName={driverDetail.name} initialImageUrl={driverDetail.imageUrl} />
                <TwitchChannelForm driverId={driverDetail.id} initialLogin={twitchLogin} verified={Boolean(twitch?.twitchVerifiedAt)} />
              </div>
              <DriverCareerStatsEditor driverId={driverDetail.id} stats={driverDetail.careerStats} admin={false} />
            </div>
          </section>
        ) : (
          <section className="surface-panel p-4 text-sm text-slate-400 sm:p-6">
            Sobald du auf Discord eine Liga-Rolle (z. B. F2) hast, wird dein Fahrerprofil automatisch angelegt – dann kannst du hier dein Profilbild und deine Statistik bearbeiten.
          </section>
        )}
      </div>
    </AppLayout>
  );
}
