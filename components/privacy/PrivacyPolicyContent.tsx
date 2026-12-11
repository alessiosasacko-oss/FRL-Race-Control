import { IMPRINT } from "@/lib/legal/imprint";
import { PRIVACY_UPDATED_LABEL } from "@/lib/privacy/policy";
import { AUDIT_RETENTION_YEARS } from "@/lib/privacy/retention";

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
        <li>Wann du diese Datenschutzerklärung zur Kenntnis genommen hast</li>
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
    title: "6. Rechtsgrundlagen",
    body: (
      <>
        <p>
          Die Datenschutzerklärung musst du nur zur Kenntnis nehmen – für die normale Nutzung der App brauchen wir
          keine Einwilligung. Wir stützen die Verarbeitung auf:
        </p>
        <ul>
          <li>
            Art. 6 Abs. 1 lit. b DSGVO – deine Teilnahme an der Liga: Konto, Rollen, Fahrerprofil, Ergebnisse,
            Strafen, Statistiken und Teamfinanzen.
          </li>
          <li>
            Art. 6 Abs. 1 lit. f DSGVO – unser berechtigtes Interesse an einem sicheren und nachvollziehbaren
            Liga-Betrieb: Server-Logs, Änderungsprotokolle, das Archiv früherer Saisons und Ergebnisgrafiken im
            FRL-Discord.
          </li>
          <li>
            Art. 6 Abs. 1 lit. a DSGVO – deine Einwilligung, aber nur für freiwillige Zusatzfunktionen:
            Push-Benachrichtigungen und E-Mail-Benachrichtigungen. Du schaltest sie selbst ein und kannst sie in den
            Einstellungen jederzeit wieder ausschalten (Widerruf).
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "7. Dienste, die wir dafür nutzen",
    body: (
      <>
        <ul>
          <li>Discord (USA) – Anmeldung und Abgleich der Server-Rollen</li>
          <li>
            Vercel (USA) – Betrieb der App (Hosting). Bei jedem Aufruf verarbeitet Vercel technisch nötige Daten wie
            IP-Adresse, Zeitpunkt, aufgerufene Seite und Browser-Kennung (Server-Logfiles).
          </li>
          <li>Supabase – Datenbank und Speicher für Bilder; die Datenbank liegt in der EU (Irland)</li>
          <li>
            Google Gemini (USA) und Mistral AI (Frankreich), bei Bedarf auch Anthropic (USA) – lesen
            Ergebnis-Screenshots aus, wenn das Liga-Team sie hochlädt. Die Bilder enthalten Gamertags und
            Rundenzeiten.
          </li>
          <li>Push-Dienste von Apple, Google oder Mozilla – nur wenn du Push-Benachrichtigungen einschaltest</li>
          <li>
            GMX (1&amp;1 Mail &amp; Media GmbH, Deutschland) – E-Mail-Versand, nur wenn du E-Mail-Benachrichtigungen
            nutzt
          </li>
        </ul>
        <p>
          Einige dieser Anbieter sitzen in den USA, dorthin können Daten übertragen werden. Das geschieht auf Grundlage
          des EU-US Data Privacy Framework (Angemessenheitsbeschluss der EU-Kommission, Art. 45 DSGVO), soweit der
          Anbieter danach zertifiziert ist, sonst auf Grundlage der EU-Standardvertragsklauseln (Art. 46 Abs. 2 lit. c
          DSGVO).
        </p>
      </>
    ),
  },
  {
    title: "8. Cookies und lokaler Speicher",
    body: (
      <p>
        Wir setzen nur technisch nötige Cookies: ein Anmelde-Cookie (gültig 30 Tage) und ein Cookie, das sich merkt,
        dass du diese Datenschutzerklärung gesehen hast. Im Speicher deines Browsers merken wir uns Kleinigkeiten wie
        ein bereits gesehenes Tutorial. Dafür ist keine Einwilligung nötig (§ 25 Abs. 2 TDDDG). Es gibt kein Tracking,
        keine Werbung und keine Analyse-Tools.
      </p>
    ),
  },
  {
    title: "9. Wie lange wir Daten speichern",
    body: (
      <ul>
        <li>Dein Konto bleibt bestehen, solange du in der Liga aktiv bist.</li>
        <li>
          Rennergebnisse und Statistiken gehören zur Geschichte der Liga und bleiben auch danach im Archiv. Auf Wunsch
          löschen wir dein Konto; Ergebnisse bleiben dann nur noch mit deinem Fahrernamen erhalten, ohne Verbindung zu
          deinem Discord-Konto.
        </li>
        <li>
          Änderungsprotokolle (wer wann Ergebnisse, Strafen oder Finanzen geändert hat) werden nach {AUDIT_RETENTION_YEARS}{" "}
          Jahren automatisch gelöscht.
        </li>
        <li>Server-Logfiles bei Vercel werden nur kurz aufbewahrt – je nach Tarif zwischen einer Stunde und einem Tag.</li>
        <li>Die Geräte-Adresse für Push-Benachrichtigungen löschen wir, sobald du Push ausschaltest.</li>
      </ul>
    ),
  },
  {
    title: "10. Deine Rechte",
    body: (
      <>
        <p>
          Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und
          Datenübertragbarkeit. Einer Verarbeitung auf Grundlage unseres berechtigten Interesses kannst du
          widersprechen (Art. 21 DSGVO). Eine Einwilligung für Push- oder E-Mail-Benachrichtigungen kannst du jederzeit
          in den Einstellungen widerrufen – die App kannst du danach ganz normal weiter nutzen.
        </p>
        <p>
          Schreib uns dafür per E-Mail an{" "}
          <a href={`mailto:${IMPRINT.email}`} className="break-all font-semibold text-white underline underline-offset-2">{IMPRINT.email}</a>{" "}
          oder im FRL-Discord. Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren.
        </p>
      </>
    ),
  },
  {
    title: "11. Änderungen",
    body: (
      <p>
        Ändert sich diese Datenschutzerklärung, zeigen wir dir die neue Fassung beim nächsten Öffnen der App, damit du
        sie zur Kenntnis nehmen kannst.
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
