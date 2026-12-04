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
  | "wallet"
  | "upload"
  | "shield"
  | "smartphone"
  | "bell"
  | "check";

export type GuideStep = {
  id: string;
  icon: GuideIcon;
  title: string;
  text: string;
  points: string[];
  /** Page this step explains (Anleitung page) – the tour points at its menu entry. */
  href?: string;
  hrefLabel?: string;
};

/** Steps that only exist inside the welcome tour, not on the Anleitung page. */
export const TOUR_ONLY_STEPS = new Set(["welcome", "done"]);

export function roleSummary(roles: readonly Role[]): string {
  const labels = roles.map((role) => roleLabels[role]).filter(Boolean);
  return labels.length > 0 ? labels.join(", ") : "Mitglied";
}

/**
 * Builds the guide for the given Discord roles. Every step only describes
 * what this person can actually open, so a driver never reads about admin tools.
 */
export function buildGuide(roles: readonly Role[]): GuideStep[] {
  const can = (permission: Permission) => hasPermission(roles, permission);
  const steps: GuideStep[] = [];

  steps.push({
    id: "welcome",
    icon: "flag",
    title: "Willkommen in der FRL Race Control",
    text: "Hier läuft alles rund um die F1 Realistic League zusammen. In ein paar Schritten siehst du, was du hier machen kannst – dauert keine Minute.",
    points: [
      `Deine Rolle: ${roleSummary(roles)}`,
      "Was du siehst und bearbeiten darfst, kommt automatisch aus deinen Rollen im FRL-Discord.",
    ],
  });

  steps.push({
    id: "dashboard",
    icon: "home",
    title: "Dein Dashboard",
    text: "Deine persönliche Startseite. Hier siehst du auf einen Blick, was gerade wichtig ist.",
    points: [
      "Nächstes Rennen mit Countdown und Startzeit",
      "Deine WM-Position, Punkte und dein letztes Ergebnis",
      "Kacheln lassen sich anordnen, so wie es für dich passt",
    ],
    href: "/dashboard",
    hrefLabel: "Zum Dashboard",
  });

  if (can(Permission.ViewMasterData)) {
    steps.push({
      id: "calendar",
      icon: "calendar",
      title: "Rennkalender",
      text: "Alle Rennwochenenden der Saison in der richtigen Reihenfolge – mit Strecke und Startzeit jeder Liga.",
      points: [
        "Tippe auf ein Rennen für alle Details",
        "Du siehst sofort, welches Wochenende als Nächstes ansteht",
      ],
      href: "/calendar",
      hrefLabel: "Zum Kalender",
    });
  }

  if (can(Permission.ViewChampionship)) {
    steps.push({
      id: "championship",
      icon: "trophy",
      title: "Meisterschaft & Ergebnisse",
      text: "Fahrer- und Team-WM jeder Liga von F1 bis F6. Sobald ein Ergebnis veröffentlicht ist, rechnen sich die Tabellen von selbst neu.",
      points: [
        "Gesamt-Team-WM über alle Ligen zusammen",
        "Unter Ergebnisse: Qualifying und Rennen jedes Wochenendes",
        "Strafen und Korrekturen sind direkt eingerechnet",
      ],
      href: "/championship",
      hrefLabel: "Zur Meisterschaft",
    });

    steps.push({
      id: "statistics",
      icon: "chart",
      title: "Statistiken",
      text: "Die Geschichte der Liga in Zahlen – auch aus den vergangenen Saisons.",
      points: [
        "Siege, Podien, Poles und Quoten pro Fahrer",
        "Weltmeister, TCWM-Sieger und Siege pro Nation",
        "Ewige Rangliste, filterbar nach Liga und Saison",
      ],
      href: "/statistiken",
      hrefLabel: "Zu den Statistiken",
    });
  }

  steps.push({
    id: "notifications",
    icon: "bell",
    title: "Benachrichtigungen",
    text: "Hier landet alles, was dich betrifft – auch wenn du gerade nicht in der App bist.",
    points: [
      "Neue Ergebnisse, Strafen und Ankündigungen der Liga",
      "Erinnerungen vor dem nächsten Rennen",
    ],
    href: "/notifications",
    hrefLabel: "Zu den Benachrichtigungen",
  });

  if (can(Permission.ViewMasterData)) {
    steps.push({
      id: "paddock",
      icon: "users",
      title: "Fahrer & Teams",
      text: "Wer fährt wo? Das komplette Fahrerfeld und alle Teams mit ihrer Besetzung.",
      points: [
        "Startnummern, Nationen und Teamzuordnung",
        "Jedes Team mit seinen Fahrern von F1 bis F6",
      ],
      href: "/drivers",
      hrefLabel: "Zum Fahrerfeld",
    });
  }

  if (can(Permission.ViewFinance) && !can(Permission.ManageFinance)) {
    steps.push({
      id: "finance",
      icon: "wallet",
      title: "Teamfinanzen",
      text: "Als Teamchef siehst du das Konto deines Teams.",
      points: [
        "Aktueller Kontostand",
        "Jede Buchung nachvollziehbar im Journal",
      ],
      href: "/finance",
      hrefLabel: "Zu den Finanzen",
    });
  }

  if (can(Permission.ManageResults)) {
    steps.push({
      id: "results-center",
      icon: "upload",
      title: "Ergebnis-Center",
      text: "Hier trägst du Qualifying und Rennen ein. Am schnellsten geht es mit Screenshots aus dem Spiel.",
      points: [
        "Screenshots per Drag & Drop oder Strg+V einfügen – die Tabelle füllt sich selbst",
        "Alles prüfen, unbekannte Gamertags einem Fahrer zuordnen, dann veröffentlichen",
        "Alte Saisons kommen über das Archiv dazu",
      ],
      href: "/admin/results",
      hrefLabel: "Zum Ergebnis-Center",
    });
  }

  if (can(Permission.ManageAdministration)) {
    steps.push({
      id: "admin",
      icon: "shield",
      title: "Administration",
      text: "Alle Werkzeuge, um die Liga zu führen, findest du im Bereich Administration.",
      points: [
        "Ligen, Saisons, Rennen und Strecken pflegen",
        "Benutzer & Rollen, Fahrer und Teams verwalten",
        "Finanzsystem, Ankündigungen, Automationen und Wartungsmodus",
      ],
      href: "/admin",
      hrefLabel: "Zur Administration",
    });
  }

  steps.push({
    id: "setup",
    icon: "smartphone",
    title: "Profil, Push & App",
    text: "Drei kleine Dinge, damit du nichts verpasst.",
    points: [
      "In den Einstellungen Push-Benachrichtigungen einschalten",
      "iPhone: in Safari auf Teilen → Zum Home-Bildschirm – dann läuft die App wie eine echte App",
      "Im Profil siehst du deine Karriere-Zahlen und kannst dein Bild ändern",
    ],
    href: "/settings",
    hrefLabel: "Zu den Einstellungen",
  });

  steps.push({
    id: "done",
    icon: "check",
    title: "Alles bereit",
    text: "Das war's schon. Viel Erfolg auf der Strecke!",
    points: ["Die Tour und alles zum Nachlesen findest du jederzeit hier unter „Anleitung“ – oder im Profil."],
    href: "/anleitung",
  });

  return steps;
}
