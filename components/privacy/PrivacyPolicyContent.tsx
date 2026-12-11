import { IMPRINT } from "@/lib/legal/imprint";
import { PRIVACY_UPDATED_LABEL } from "@/lib/privacy/policy";

type Section = { title: string; body: React.ReactNode };

const sections: Section[] = [
  {
    title: "1. Wer ist verantwortlich?",
    body: (
      <>
        <p>
          Verantwortlich für die FRL Race Control ist {IMPRINT.name}, {IMPRINT.street}, {IMPRINT.city}, E-Mail:{" "}
          <a href={`mailto:${IMPRINT.email}`} className="break-all font-semibold text-white underline underline-offset-2">{IMPRINT.email}</a>. Die App ist ein privates, nicht-kommerzielles
          Angebot für Mitglieder der F1 Realistic League (FRL).
        </p>
        <p>
          Erreichbar sind wir per E-Mail oder über den FRL-Discord-Server – per Ticket oder per Nachricht an die
          Liga-Leitung.
        </p>
      </>
    ),
  },
  {
    title: "2. Welche Daten wir von Discord bekommen",
    body: (
      <>
        <p>Angemeldet wird ausschließlich mit Discord. Dabei erhalten wir von Discord:</p>
        <ul>
          <li>deine Discord-ID, deinen Benutzernamen und Anzeigenamen</li>
          <li>dein Discord-Profilbild</li>
          <li>die E-Mail-Adresse deines Discord-Kontos</li>
        </ul>
        <p>Über den Bot der Liga lesen wir außerdem vom FRL-Discord-Server:</p>
        <ul>
          <li>ob du Mitglied des Servers bist</li>
          <li>deinen Namen auf dem Server (Nickname)</li>
          <li>deine Rollen auf dem Server, z. B. Fahrer, Liga (F1–F6), Teamchef oder Staff</li>
        </ul>
        <p>
          Wir lesen keine Nachrichten, keine Freundesliste und nichts von anderen Servern. Wir können in deinem
          Namen nichts auf Discord schreiben.
        </p>
      </>
    ),
  },
  {
    title: "3. Wofür wir die Daten nutzen",
    body: (
      <ul>
        <li>Anmeldung und Schutz deines Kontos</li>
        <li>Deine Rechte in der App – sie richten sich nach deinen Discord-Rollen</li>
        <li>Dein Fahrerprofil automatisch anlegen und der richtigen Liga und dem richtigen Team zuordnen</li>
        <li>Ergebnisse, WM-Stände, Statistiken und Teamfinanzen der Liga führen</li>
        <li>Benachrichtigungen, wenn du sie einschaltest (in der App, per Push oder E-Mail)</li>
      </ul>
    ),
  },
  {
    title: "4. Was in der App über dich gespeichert wird",
    body: (
      <ul>
        <li>Fahrerprofil: Name, Startnummer, Nation, Liga, Team und Profilbild</li>
        <li>Rennergebnisse, Strafen, Statistiken und Karriere-Zahlen</li>
        <li>Deine Einstellungen, z. B. Design und Benachrichtigungen</li>
        <li>Bei Push-Benachrichtigungen: die technische Adresse deines Geräts beim Push-Dienst</li>
        <li>Protokolle, wer wann Ergebnisse, Strafen oder Finanzen geändert hat</li>
        <li>Wann du dieser Datenschutzerklärung zugestimmt hast</li>
      </ul>
    ),
  },
  {
    title: "5. Wer deine Daten sieht",
    body: (
      <p>
        Fahrerprofile, Ergebnisse, Tabellen und Statistiken sehen alle angemeldeten Mitglieder der Liga.
        Ergebnisgrafiken und Ankündigungen können im FRL-Discord veröffentlicht werden. Was nur für die
        Liga-Organisation gedacht ist – etwa Teamfinanzen, Verwaltung oder Protokolle –, sehen nur die Personen
        mit der passenden Rolle. Wir verkaufen keine Daten und geben sie nicht für Werbung weiter.
      </p>
    ),
  },
  {
    title: "6. Rechtsgrundlage",
    body: (
      <p>
        Wir verarbeiten deine Daten auf Grundlage deiner Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), zur
        Durchführung deiner Teilnahme an der Liga (Art. 6 Abs. 1 lit. b DSGVO) und aus unserem berechtigten
        Interesse an einem geordneten und sicheren Liga-Betrieb (Art. 6 Abs. 1 lit. f DSGVO).
      </p>
    ),
  },
  {
    title: "7. Dienste, die wir dafür nutzen",
    body: (
      <ul>
        <li>Discord – Anmeldung und Abgleich der Server-Rollen</li>
        <li>Vercel – Betrieb der App (Hosting); Server auch in den USA</li>
        <li>Supabase – Datenbank und Speicher für Bilder</li>
        <li>
          Google (Gemini) – liest Ergebnis-Screenshots aus, wenn das Liga-Team sie hochlädt. Die Bilder enthalten
          Gamertags und Rundenzeiten.
        </li>
        <li>Push-Dienste von Apple, Google oder Mozilla – nur wenn du Push-Benachrichtigungen einschaltest</li>
        <li>Ein E-Mail-Versanddienst – nur wenn E-Mail-Benachrichtigungen genutzt werden</li>
      </ul>
    ),
  },
  {
    title: "8. Cookies und lokaler Speicher",
    body: (
      <p>
        Wir setzen nur technisch nötige Cookies: ein Anmelde-Cookie (gültig 30 Tage) und ein Cookie, das deine
        Zustimmung zu dieser Datenschutzerklärung merkt. Im Speicher deines Browsers merken wir uns Kleinigkeiten
        wie ein bereits gesehenes Tutorial. Es gibt kein Tracking, keine Werbung und keine Analyse-Tools.
      </p>
    ),
  },
  {
    title: "9. Wie lange wir Daten speichern",
    body: (
      <p>
        Dein Konto bleibt bestehen, solange du in der Liga aktiv bist. Rennergebnisse und Statistiken gehören zur
        Geschichte der Liga und bleiben auch danach im Archiv. Auf Wunsch löschen wir dein Konto; Ergebnisse
        bleiben dann nur noch mit deinem Fahrernamen erhalten, ohne Verbindung zu deinem Discord-Konto.
      </p>
    ),
  },
  {
    title: "10. Deine Rechte",
    body: (
      <>
        <p>
          Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung,
          Datenübertragbarkeit und Widerspruch. Deine Einwilligung kannst du jederzeit widerrufen – dann kannst du
          die App allerdings nicht mehr nutzen. Schreib uns dafür im FRL-Discord.
        </p>
        <p>Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren.</p>
      </>
    ),
  },
  {
    title: "11. Änderungen",
    body: (
      <p>
        Ändert sich diese Datenschutzerklärung, bitten wir dich beim nächsten Öffnen der App, ihr erneut zuzustimmen.
      </p>
    ),
  },
];

export default function PrivacyPolicyContent() {
  return (
    <div className="privacy-text space-y-7 text-[0.95rem] leading-7 text-slate-300">
      {sections.map((section) => (
        <section key={section.title} className="space-y-2.5">
          <h2 className="text-lg font-bold text-white">{section.title}</h2>
          {section.body}
        </section>
      ))}
      <p className="text-sm text-slate-500">Stand: {PRIVACY_UPDATED_LABEL}</p>
    </div>
  );
}
