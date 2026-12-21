import type { Metadata } from "next";
import { Download, Gauge } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import RecorderKeys from "@/components/recorder/RecorderKeys";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { LATEST_RECORDER_VERSION, RECORDER_DOWNLOADS, recorderDownloadUrl } from "@/lib/recorder/release";
import type { RecordedSession } from "@/lib/recorder/session";

export const metadata: Metadata = { title: "FRL Recorder" };
export const dynamic = "force-dynamic";

const dateTime = (value: Date) => new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" }).format(value);

const GAME_SETTINGS: Array<[string, string]> = [
  ["UDP Telemetry", "On"],
  ["UDP Broadcast Mode", "Am selben PC: Off · PS5/Xbox/anderer PC: On – dann ist keine IP nötig"],
  ["UDP IP Address", "Nicht ändern (Standard 127.0.0.1)"],
  ["UDP Port", "20777 (Standard)"],
  ["UDP Format", "2026 (F1 26 / F1 25 mit 2026 Season Pack), sonst 2025"],
  ["Your Telemetry", "Public (Pflicht in der FRL)"],
  ["Show Online IDs", "On – sonst stehen andere Fahrer nur als „Player“ drin"],
];

export default async function RecorderPage() {
  const user = await requirePermission(Permission.ViewRaceControl);
  const prisma = getPrismaClient();
  const [keys, uploads] = await Promise.all([
    prisma.recorderKey.findMany({
      where: { userId: user.id, revokedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, label: true, tokenPrefix: true, createdAt: true, lastUsedAt: true },
    }),
    prisma.recorderUpload.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      take: 20,
      select: { id: true, summary: true, updatedAt: true, carCount: true, source: true, key: { select: { label: true } } },
    }),
  ]);

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader
          title="FRL Recorder"
          eyebrow="Ergebnisse direkt aus dem Spiel"
          icon={Gauge}
          subtitle="Der Recorder empfängt die Telemetrie von F1 25/26 und schickt nach jedem Qualifying und Rennen das fertige Ergebnis an die App – keine Screenshots mehr. Jeder Fahrer kann aufnehmen, auf PC, PlayStation und Xbox."
        />

        <section className="surface-panel min-w-0 p-4 sm:p-6" aria-labelledby="recorder-download">
          <h2 id="recorder-download" className="text-lg font-black text-white">1. Recorder herunterladen</h2>
          <p className="mt-1 text-sm text-slate-400">Version {LATEST_RECORDER_VERSION}. Am PC läuft er neben dem Spiel; bei PS5 und Xbox auf einem PC, Mac oder Raspberry Pi im selben WLAN.</p>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {RECORDER_DOWNLOADS.map((item) => (
              <li key={item.id}>
                <a href={recorderDownloadUrl(item.file)} className="wizard-secondary-button min-h-12 w-full justify-start" rel="noopener">
                  <Download size={17} />
                  <span className="min-w-0 text-left leading-tight">
                    <span className="block truncate">{item.label}</span>
                    <span className="block truncate text-xs font-normal text-slate-400">{item.note}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-4 space-y-1 text-xs leading-5 text-slate-400">
            <p><strong className="text-slate-300">Windows:</strong> Installer starten. Warnt Windows („Der Computer wurde geschützt“), weil die App nicht signiert ist: „Weitere Informationen“ → „Trotzdem ausführen“. Danach liegt „FRL Recorder“ im Startmenü. Beim ersten Start fragt die Windows-Firewall – „Zugriff zulassen“ (private Netzwerke), sonst kommen PS5/Xbox-Daten nicht an.</p>
            <p><strong className="text-slate-300">Mac:</strong> DMG öffnen, „FRL Recorder“ in „Programme“ ziehen. Beim ersten Start Rechtsklick → „Öffnen“ (oder Systemeinstellungen → Datenschutz &amp; Sicherheit → „Dennoch öffnen“). Eingehende Verbindungen erlauben.</p>
            <p><strong className="text-slate-300">Linux / Raspberry Pi:</strong> <code className="font-mono">chmod +x frl-recorder-linux-*</code>, dann starten – die Oberfläche öffnet sich im Browser. Ohne Bildschirm: <code className="font-mono">--no-browser --ui 0.0.0.0:20780</code>, dann im Netz unter Port 20780 erreichbar.</p>
          </div>
        </section>

        <section className="surface-panel min-w-0 p-4 sm:p-6" aria-labelledby="recorder-key">
          <h2 id="recorder-key" className="text-lg font-black text-white">2. Schlüssel erstellen und im Recorder einfügen</h2>
          <p className="mt-1 mb-4 text-sm text-slate-400">Der Schlüssel verbindet den Recorder mit deinem Konto. Einer pro Gerät.</p>
          <RecorderKeys keys={keys.map((key) => ({ id: key.id, label: key.label, prefix: key.tokenPrefix, createdAt: key.createdAt.toISOString(), lastUsedAt: key.lastUsedAt?.toISOString() ?? null }))} />
        </section>

        <section className="surface-panel min-w-0 p-4 sm:p-6" aria-labelledby="recorder-game">
          <h2 id="recorder-game" className="text-lg font-black text-white">3. Im Spiel einstellen</h2>
          <p className="mt-1 text-sm text-slate-400">Im Spiel → Einstellungen → Telemetrie-Einstellungen. Eine IP muss niemand eintragen:</p>
          <dl className="mt-4 grid gap-2 sm:grid-cols-2">
            {GAME_SETTINGS.map(([name, value]) => (
              <div key={name} className="min-w-0 rounded-xl border border-slate-800 px-3 py-2">
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">{name}</dt>
                <dd className="mt-0.5 break-words text-sm text-white">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs leading-5 text-slate-400">Klappt Broadcast im eigenen WLAN nicht (manche Router blocken es), Broadcast aus und die IP eintragen, die der Recorder unter „Broadcast geht nicht?“ anzeigt. Danach einfach fahren: Am Ende von Qualifying und Rennen schickt der Recorder das Ergebnis automatisch. Die Stewards übernehmen es im Ergebnis-Center und veröffentlichen es wie bisher.</p>
        </section>

        <section className="surface-panel min-w-0 p-4 sm:p-6" aria-labelledby="recorder-uploads">
          <h2 id="recorder-uploads" className="text-lg font-black text-white">Meine Aufnahmen</h2>
          {uploads.length ? (
            <ul className="mt-3 divide-y divide-slate-800 rounded-2xl border border-slate-800">
              {uploads.map((upload) => {
                const summary = upload.summary as unknown as RecordedSession;
                return (
                  <li key={upload.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
                    <span className="font-semibold text-white">{summary.sessionLabel} · {summary.trackName}</span>
                    <span className="text-xs text-slate-400">{dateTime(upload.updatedAt)} · {upload.carCount} Fahrer · {upload.key.label}{upload.source === "live" ? " · ohne Endergebnis" : ""}</span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="mt-2 text-sm text-slate-400">Noch keine Aufnahme gesendet.</p>}
        </section>
      </div>
    </AppLayout>
  );
}
