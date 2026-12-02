"use client";

import { usePathname } from "next/navigation";

const routeLabels = [
  { path: "/dashboard", title: "Dashboard", context: "Persönliche Rennzentrale" },
  { path: "/calendar", title: "Rennkalender", context: "Aktuelle Saison" },
  { path: "/championship/team-principals", title: "Gesamt-Team-WM", context: "Alle Ligen F1–F6" },
  { path: "/championship", title: "Meisterschaft", context: "Fahrer- & Team-WM" },
  { path: "/results", title: "Ergebnisse", context: "Offizielle Klassifikationen" },
  { path: "/admin/results", title: "Ergebnis-Center", context: "Qualifying & Rennen eintragen" },
  { path: "/admin/archiv", title: "Archiv", context: "Alte Saisons importieren" },
  { path: "/statistiken", title: "Statistiken", context: "Siege, Podien & Quoten" },
  { path: "/drivers", title: "Fahrer", context: "Ligaübersicht" },
  { path: "/teams", title: "Teams", context: "Ligaübersicht" },
  { path: "/team", title: "Mein Team", context: "Setups & Team-Bereich" },
  { path: "/notifications", title: "Benachrichtigungen", context: "Deine Inbox" },
  { path: "/admin/design", title: "Design & Branding", context: "Globale Markensteuerung" },
  { path: "/admin/tracks", title: "Strecken", context: "Layouts & Rennstreckendaten" },
  { path: "/admin/transfers", title: "Transfermarkt", context: "Kauf, Verkauf & Marktwerte" },
  { path: "/admin/sponsoren", title: "Sponsoren", context: "Verträge & Prämien" },
  { path: "/admin/wartung", title: "Wartungsmodus", context: "Update-Seite für Spieler" },
  { path: "/admin/finance", title: "Finanzsystem", context: "Teamkonten & Buchungsjournal" },
  { path: "/finance", title: "Teamfinanzen", context: "Kontostand & Buchungsjournal" },
  { path: "/admin/users", title: "Benutzer & Rollen", context: "Zugriffe & sportliche Zuordnung" },
  { path: "/admin", title: "Administration", context: "Race-Control-Werkzeuge" },
  { path: "/profile", title: "Profil", context: "Fahreridentität" },
  { path: "/settings", title: "Einstellungen", context: "Konto & Präferenzen" },
] as const;

export default function RouteContext({ teamChannels = [] }: { teamChannels?: ReadonlyArray<{ id: number; name: string }> }) {
  const pathname = usePathname();
  // Team area: show the real team name (e.g. "Cadillac") instead of "Mein Team".
  const teamId = Number(pathname.match(/^\/team\/(\d+)/)?.[1]);
  const team = teamId ? teamChannels.find((channel) => channel.id === teamId) : undefined;
  const match = team
    ? { title: team.name, context: pathname.includes("/setups") ? "Team-Channel · Setups" : "Team-Channel" }
    : routeLabels.find(
        (route) => pathname === route.path || pathname.startsWith(`${route.path}/`),
      );

  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-black uppercase tracking-[0.06em] text-white sm:text-base">
        {match?.title ?? "FRL Race Control"}
      </p>
      <p className="hidden truncate text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-slate-500 sm:block">
        {match?.context ?? "F1 Realistic League"}
      </p>
    </div>
  );
}
