import type { Role } from "@/domain";
import { hasPermission, Permission } from "@/lib/auth/permissions";

/** Icon keys – resolved to lucide icons in components/onboarding/guide-icons.tsx. */
export type GuideIcon =
  | "flag"
  | "home"
  | "calendar"
  | "trophy"
  | "chart"
  | "users"
  | "bell"
  | "check";

export type GuideStep = {
  id: string;
  icon: GuideIcon;
  title: string;
  text: string;
  points: string[];
  /** Page this step explains – the tour points at its menu entry. */
  href?: string;
};

/**
 * The welcome tour for new drivers: what the FRL Race Control is and where to
 * find the things a driver needs. Steps for pages this person can't open are left out.
 */
export function buildGuide(roles: readonly Role[]): GuideStep[] {
  const can = (permission: Permission) => hasPermission(roles, permission);
  const steps: GuideStep[] = [];

  steps.push({
    id: "welcome",
    icon: "flag",
    title: "Willkommen in der FRL Race Control",
    text: "Das ist die App der F1 Realistic League. Hier siehst du alles rund um deine Rennen: wann gefahren wird, wie du abgeschnitten hast und wo du in der WM stehst.",
    points: [
      "Eintragen musst du nichts – Ergebnisse und Tabellen pflegt die Liga-Leitung.",
      "Was du siehst, richtet sich nach deinen Rollen im FRL-Discord.",
    ],
  });

  steps.push({
    id: "dashboard",
    icon: "home",
    title: "Deine Startseite",
    text: "Hier siehst du sofort dein nächstes Rennen mit Countdown, deine WM-Position und dein letztes Ergebnis.",
    points: [],
    href: "/dashboard",
  });

  if (can(Permission.ViewMasterData)) {
    steps.push({
      id: "calendar",
      icon: "calendar",
      title: "Kalender",
      text: "Wann und wo gefahren wird – alle Rennwochenenden der Saison mit Strecke und Startzeit.",
      points: [],
      href: "/calendar",
    });
  }

  if (can(Permission.ViewChampionship)) {
    steps.push({
      id: "championship",
      icon: "trophy",
      title: "Meisterschaft",
      text: "Die Fahrer- und Team-WM deiner Liga. Sobald ein Rennen ausgewertet ist, aktualisiert sich die Tabelle von selbst.",
      points: [],
      href: "/championship",
    });

    steps.push({
      id: "results",
      icon: "chart",
      title: "Ergebnisse",
      text: "Qualifying und Rennen jedes Wochenendes zum Nachlesen – mit Zeiten, Abständen und Strafen.",
      points: [],
      href: "/results",
    });
  }

  steps.push({
    id: "notifications",
    icon: "bell",
    title: "Benachrichtigungen",
    text: "Neue Ergebnisse, Strafen und Ankündigungen landen hier. Schalte in den Einstellungen Push ein, dann bekommst du sie aufs Handy.",
    points: [],
    href: "/notifications",
  });

  steps.push({
    id: "profile",
    icon: "users",
    title: "Dein Profil",
    text: "Deine Karriere in Zahlen: Rennen, Siege, Podien und Poles. Hier kannst du auch dein Profilbild ändern und diese Tour jederzeit neu starten.",
    points: [],
    href: "/profile",
  });

  steps.push({
    id: "done",
    icon: "check",
    title: "Startklar!",
    text: "Das war's schon. Tipp: Auf dem iPhone in Safari auf Teilen → Zum Home-Bildschirm, dann hast du die App immer griffbereit. Viel Erfolg auf der Strecke!",
    points: [],
  });

  return steps;
}
