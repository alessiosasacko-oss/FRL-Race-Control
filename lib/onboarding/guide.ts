import { roleLabels, type Role } from "@/domain";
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
  | "check"
  | "upload"
  | "image"
  | "table"
  | "send"
  | "archive"
  | "shield"
  | "settings";

export type GuideStep = {
  id: string;
  icon: GuideIcon;
  title: string;
  text: string;
  points: string[];
  /** Page this step explains – the tour points at its menu entry. */
  href?: string;
  /** Page the tour opens before this step (staff tour walks through the pages). */
  route?: string;
  /** Element on that page to highlight: its data-tour value. */
  target?: string;
};

/** Tabellen, Inhaber, Co-Inhaber and Race-Control Staff get the detailed staff tour. */
export function isStaffTour(roles: readonly Role[]): boolean {
  return hasPermission(roles, Permission.ManageResults);
}

function roleSummary(roles: readonly Role[]): string {
  const labels = roles.map((role) => roleLabels[role]).filter(Boolean);
  return labels.length > 0 ? labels.join(", ") : "Mitglied";
}

/**
 * The welcome tour for new drivers: what the FRL Race Control is and where to
 * find the things a driver needs. Steps for pages this person can't open are left out.
 */
export function buildGuide(roles: readonly Role[]): GuideStep[] {
  return isStaffTour(roles) ? buildStaffGuide(roles) : buildDriverGuide(roles);
}

function buildDriverGuide(roles: readonly Role[]): GuideStep[] {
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

/**
 * Detailed tour for the league staff: walks through the Ergebnis-Center step by
 * step on the real page, then through every administration area this person has.
 */
function buildStaffGuide(roles: readonly Role[]): GuideStep[] {
  const can = (permission: Permission) => hasPermission(roles, permission);
  const steps: GuideStep[] = [];

  steps.push({
    id: "welcome",
    icon: "shield",
    title: "Willkommen im Race-Control-Team",
    text: "Du hast erweiterte Rechte in der FRL Race Control. Diese Tour zeigt dir Schritt für Schritt, wie du Ergebnisse einträgst und wo du alles verwaltest. Sie öffnet dafür die passenden Seiten.",
    points: [`Deine Rolle: ${roleSummary(roles)}`],
  });

  steps.push({
    id: "dashboard",
    icon: "home",
    title: "Dashboard",
    text: "Die Startseite – wie bei allen Fahrern: nächstes Rennen, WM-Stand und Neuigkeiten.",
    points: [],
    href: "/dashboard",
  });

  steps.push({
    id: "enter-results",
    icon: "trophy",
    title: "Hier geht's los: Ergebnis eintragen",
    text: "In der Meisterschaft startest du mit „Ergebnis eintragen“ ins Ergebnis-Center.",
    points: [],
    route: "/championship",
    target: "enter-results",
    href: "/championship",
  });

  steps.push({
    id: "results-event",
    icon: "calendar",
    title: "1. Rennen wählen",
    text: "Alle Rennwochenenden der aktiven Saison stehen als Karten da. Das Rennen antippen, das eingetragen werden soll – das fällige ist hervorgehoben.",
    points: [],
    route: "/admin/results",
    target: "results-event",
  });

  steps.push({
    id: "results-sessions",
    icon: "flag",
    title: "2. Liga wählen",
    text: "Danach die Liga (F1 bis F7) antippen. Oben wechselst du dann mit zwei Knöpfen zwischen Qualifying und Rennen. Der Punkt zeigt den Stand: offen, Entwurf oder veröffentlicht.",
    points: [],
    route: "/admin/results",
    target: "results-sessions",
  });

  steps.push({
    id: "results-screenshots",
    icon: "image",
    title: "3. Screenshots einlesen",
    text: "Die Ergebnis-Bilder aus dem Spiel hier hineinziehen, mit Strg+V einfügen oder auswählen. Die Erkennung liest Positionen, Fahrer, Zeiten und Abstände und füllt Qualifying und Rennen direkt aus.",
    points: [
      "Passt nicht alles auf ein Bild (z. B. P1–14 und P15–20), einfach das nächste dazulegen.",
      "Doppelte Fahrer werden zusammengeführt, unplausible Zeiten markiert.",
    ],
    route: "/admin/results",
    target: "results-screenshots",
  });

  steps.push({
    id: "results-table",
    icon: "table",
    title: "4. Prüfen & korrigieren",
    text: "Hier steht das Ergebnis Zeile für Zeile. Alles lässt sich direkt anpassen.",
    points: [
      "Unbekannte Gamertags antippen und den richtigen Fahrer wählen",
      "Strafen, DNF und schnellste Runde direkt in der Zeile eintragen",
      "Gelbe Hinweise zeigen, was noch nicht stimmt",
    ],
    route: "/admin/results",
    target: "results-table",
  });

  steps.push({
    id: "results-publish",
    icon: "send",
    title: "5. Speichern & veröffentlichen",
    text: "„Entwurf speichern“ sichert den Zwischenstand – den sieht nur das Team. „Veröffentlichen“ macht das Ergebnis für alle sichtbar.",
    points: ["Danach rechnen sich Fahrer-WM, Team-WM und Gesamt-Team-WM automatisch neu."],
    route: "/admin/results",
    target: "results-publish",
  });

  steps.push({
    id: "archive",
    icon: "archive",
    title: "Archiv: alte Saisons",
    text: "Ergebnisse vergangener Saisons kommen hierher – per Screenshot oder als Tabelle. Sie zählen nur für die Statistiken, nicht für WM oder Finanzen.",
    points: ["Fahrer, die nicht mehr registriert sind, einfach mit Namen eintragen."],
    route: "/admin/archiv",
    target: "archive-import",
  });

  if (can(Permission.ManageAdministration)) {
    const adminStops: Array<[string, string, string, string, GuideIcon, Permission]> = [
      ["admin", "/admin", "Administration", "Alle Verwaltungsbereiche auf einen Blick – von hier kommst du überall hin.", "settings", Permission.ManageAdministration],
      ["leagues", "/admin/leagues", "Ligen & Rennzeiten", "F1 bis F6 mit Wochentag, Startzeit und Fristen pflegen.", "flag", Permission.ManageMasterData],
      ["seasons", "/admin/seasons", "Saisons", "Neue Saison anlegen, Ligen zuordnen und abgeschlossene Saisons archivieren.", "calendar", Permission.ManageMasterData],
      ["races", "/admin/races", "Rennen", "Rennwochenenden anlegen – mit Strecke, Datum und Sprint. Die Termine je Liga entstehen automatisch.", "calendar", Permission.ManageMasterData],
      ["drivers", "/admin/drivers", "Fahrer", "Startnummer, Liga und Team zuordnen. Wer sich mit Discord-Rolle anmeldet, wird automatisch angelegt.", "users", Permission.ManageMasterData],
      ["users", "/admin/users", "Benutzer & Rollen", "Rollen kommen aus dem FRL-Discord. Hier siehst du alle Konten und kannst sie prüfen oder sperren.", "shield", Permission.ManageUsers],
      ["finance", "/admin/finance", "Finanzsystem", "Teamkonten, Preisgelder und Regeln. Abrechnungen nach Rennen und Saison laufen hierüber.", "table", Permission.ManageFinance],
      ["announcements", "/admin/announcements", "Kommunikation", "Ankündigungen an alle schicken – in der App, per Push und auf Discord.", "send", Permission.ManageAdministration],
      ["automation", "/admin/automation", "Automationen", "Erinnerungen, Discord-Posts und E-Mails, die von selbst laufen.", "settings", Permission.ManageAutomation],
      ["maintenance", "/admin/wartung", "Wartungsmodus", "Die App für Updates sperren – das Team kommt weiter rein, alle anderen sehen eine Hinweisseite.", "shield", Permission.ManageMaintenance],
      ["design", "/admin/design", "Design & Branding", "Farben, Logo und Hintergründe der App anpassen.", "image", Permission.ManageBranding],
    ];
    for (const [id, href, title, text, icon, permission] of adminStops) {
      if (!can(permission)) continue;
      steps.push({ id: `admin-${id}`, icon, title, text, points: [], href });
    }
  }

  steps.push({
    id: "done",
    icon: "check",
    title: "Alles klar!",
    text: "Das war die Tour für das Team. Du kannst sie jederzeit in deinem Profil neu starten.",
    points: [],
  });

  return steps;
}
