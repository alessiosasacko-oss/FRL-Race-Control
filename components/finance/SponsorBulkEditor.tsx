"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronDown, Copy, Crown, ListPlus, Loader2, Plus, Save, Star, Trash2, TriangleAlert } from "lucide-react";
import { saveSponsorsBulkAction } from "@/lib/finance/sponsor-actions";
import SponsorGoalEditor, { goalPayload, type GoalRow } from "./SponsorGoalEditor";
import SponsorLogoPicker, { uploadSponsorImage } from "./SponsorLogoPicker";
import SponsorTargetEditor, { emptyTarget, targetPayload, type TargetDraft } from "./SponsorTargetEditor";

const fieldClass = "form-control mt-2 min-h-11 w-full";

type Team = { id: number; name: string; color: string };
type League = { id: number; code: string };
type Tier = "MAIN" | "SECONDARY";

type Row = {
  key: string;
  name: string;
  tier: Tier;
  organizationId: string;
  notes: string;
  file: File | null;
  target: TargetDraft;
  goals: GoalRow[];
  state: "draft" | "saved" | "error";
  message: string | null;
  sponsorId: number | null;
};

let counter = 0;
function newRow(tier: Tier, name = ""): Row {
  counter += 1;
  return { key: `r${Date.now()}${counter}`, name, tier, organizationId: "", notes: "", file: null, target: { ...emptyTarget, kind: tier === "MAIN" ? "TCWM_POSITION" : "" }, goals: [], state: "draft", message: null, sponsorId: null };
}

/** Big page to add many sponsors at once: picture, tier, team, season target and bonuses per row. */
export default function SponsorBulkEditor({ seasonId, seasonName, teams, leagues, existingNames }: { seasonId: number; seasonName: string; teams: Team[]; leagues: League[]; existingNames: string[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => [newRow("MAIN")]);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<{ ok: boolean; text: string } | null>(null);
  const [quick, setQuick] = useState("");
  const [quickTier, setQuickTier] = useState<Tier>("SECONDARY");

  const pending = rows.filter((row) => row.state !== "saved");
  const rivals = useMemo(() => [...new Set([...existingNames, ...rows.map((row) => row.name.trim()).filter(Boolean)])], [existingNames, rows]);
  const taken = useMemo(() => new Set(existingNames.map((name) => name.toLowerCase())), [existingNames]);
  const update = (key: string, patch: Partial<Row>) => setRows((current) => current.map((row) => row.key === key ? { ...row, ...patch, ...(row.state === "error" ? { state: "draft" as const, message: null } : {}) } : row));

  function addFromList() {
    const names = quick.split(/\n|;/).map((name) => name.trim()).filter((name) => name.length >= 2);
    if (names.length === 0) return;
    setRows((current) => [...current.filter((row) => row.name.trim() || row.state === "saved"), ...names.map((name) => newRow(quickTier, name))]);
    setQuick("");
  }

  async function saveAll() {
    if (busy || pending.length === 0) return;
    setBusy(true);
    setSummary(null);
    try {
      const result = await saveSponsorsBulkAction(seasonId, pending.map((row) => ({
        name: row.name,
        tier: row.tier,
        notes: row.notes,
        organizationId: row.organizationId ? Number(row.organizationId) : null,
        target: targetPayload(row.target),
        goals: goalPayload(row.goals),
      })));
      const outcome = new Map(result.rows.map((entry) => [pending[entry.index]?.key, entry]));
      let pictureErrors = 0;
      const next: Row[] = [];
      for (const row of rows) {
        const entry = outcome.get(row.key);
        if (!entry) { next.push(row); continue; }
        if (!entry.sponsorId) { next.push({ ...row, state: "error", message: entry.error }); continue; }
        let message: string | null = null;
        if (row.file) {
          try {
            await uploadSponsorImage(entry.sponsorId, row.file);
          } catch (problem: unknown) {
            pictureErrors += 1;
            message = `Angelegt, aber das Bild fehlt: ${problem instanceof Error ? problem.message : "Upload fehlgeschlagen"}. Du kannst es in der Übersicht nachreichen.`;
          }
        }
        next.push({ ...row, state: "saved", sponsorId: entry.sponsorId, message });
      }
      setRows(next);
      const failed = next.filter((row) => row.state === "error").length;
      setSummary({ ok: failed === 0 && pictureErrors === 0, text: result.message + (pictureErrors ? ` ${pictureErrors} Bild(er) konnten nicht gespeichert werden.` : "") });
      if (result.rows.length > 0 && failed === 0 && pictureErrors === 0) {
        router.push(`/admin/sponsoren?seasonId=${seasonId}`);
        router.refresh();
      }
    } catch {
      setSummary({ ok: false, text: "Speichern hat nicht geklappt. Bitte noch einmal versuchen." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-0 space-y-5 pb-6">
      <section className="master-card min-w-0 space-y-3">
        <h2 className="flex items-center gap-2 text-base font-black text-white"><ListPlus size={18} className="text-sky-300" />Viele Namen auf einmal</h2>
        <p className="text-sm text-slate-400">Eine Zeile pro Sponsor einfügen – daraus werden fertige Zeilen, die du unten ergänzt.</p>
        <textarea value={quick} onChange={(event) => setQuick(event.target.value)} rows={3} placeholder={"Nintendo\nDomino´s Pizza\nDell"} className="form-control min-h-24 w-full" aria-label="Sponsorennamen, einer pro Zeile" />
        <div className="flex flex-wrap items-center gap-2">
          <TierToggle tier={quickTier} onChange={setQuickTier} />
          <button type="button" onClick={addFromList} disabled={!quick.trim()} className="wizard-secondary-button min-h-11 px-4"><Plus size={16} />Zeilen anlegen</button>
        </div>
      </section>

      <ol className="space-y-4">
        {rows.map((row, index) => {
          const duplicate = row.name.trim() && taken.has(row.name.trim().toLowerCase()) && row.state !== "saved";
          return (
            <li key={row.key} className={`min-w-0 overflow-hidden rounded-2xl border bg-[var(--color-card)] ${row.state === "saved" ? "border-emerald-500/40" : row.state === "error" ? "border-rose-500/50" : row.tier === "MAIN" ? "border-amber-500/30" : "border-slate-800"}`}>
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-2">
                <p className="min-w-0 truncate text-sm font-black text-slate-300">{index + 1}. {row.name.trim() || "Neuer Sponsor"}</p>
                <div className="flex shrink-0 gap-1.5">
                  {row.state === "saved" ? <span className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-emerald-300"><CheckCircle2 size={16} />Angelegt</span> : (
                    <>
                      <button type="button" onClick={() => setRows((current) => { const copy = { ...newRow(row.tier), target: { ...row.target }, goals: row.goals.map((goal) => ({ ...goal })), organizationId: "" }; const at = current.findIndex((item) => item.key === row.key); return [...current.slice(0, at + 1), copy, ...current.slice(at + 1)]; })} aria-label="Zeile kopieren" title="Kopieren (Ziel & Beträge übernehmen)" className="grid size-11 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800"><Copy size={15} /></button>
                      <button type="button" onClick={() => setRows((current) => current.length > 1 ? current.filter((item) => item.key !== row.key) : [newRow("MAIN")])} aria-label="Zeile entfernen" className="grid size-11 place-items-center rounded-xl border border-slate-700 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"><Trash2 size={15} /></button>
                    </>
                  )}
                </div>
              </div>

              <fieldset disabled={row.state === "saved"} className="grid min-w-0 gap-4 p-4 lg:grid-cols-[13rem_minmax(0,1fr)]">
                <div className="min-w-0">
                  <p className="master-label">Bild</p>
                  <div className="mt-2 max-w-[16rem] lg:max-w-none">
                    <SponsorLogoPicker name={row.name} file={row.file} onFile={(file) => update(row.key, { file })} logoUrl={null} compact />
                  </div>
                </div>

                <div className="min-w-0 space-y-4">
                  <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,14rem)]">
                    <label className="master-label min-w-0">Name
                      <input value={row.name} onChange={(event) => update(row.key, { name: event.target.value })} required minLength={2} maxLength={120} placeholder="z. B. Nintendo" className={fieldClass} />
                      {duplicate ? <span className="mt-1 block text-xs font-normal text-amber-300">Gibt es schon – wird beim Speichern abgelehnt.</span> : null}
                    </label>
                    <div className="min-w-0"><p className="master-label">Art</p><div className="mt-2"><TierToggle tier={row.tier} onChange={(tier) => update(row.key, { tier })} /></div></div>
                    <label className="master-label min-w-0 md:col-span-2 xl:col-span-1">Team in {seasonName}
                      <select value={row.organizationId} onChange={(event) => update(row.key, { organizationId: event.target.value })} className={fieldClass}>
                        <option value="">Noch frei</option>
                        {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                      </select>
                    </label>
                  </div>

                  <div><p className="master-label">Saisonziel</p><div className="mt-2"><SponsorTargetEditor target={row.target} onChange={(target) => update(row.key, { target })} rivals={rivals.filter((name) => name !== row.name.trim())} /></div></div>

                  <details className="group rounded-2xl border border-slate-800" open={row.goals.length > 0}>
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-bold text-slate-300">Prämien pro Ergebnis (optional){row.goals.length ? ` · ${row.goals.length}` : ""}<ChevronDown size={16} className="transition group-open:rotate-180" /></summary>
                    <div className="border-t border-slate-800 p-3">
                      <SponsorGoalEditor goals={row.goals} onChange={(goals) => update(row.key, { goals })} leagues={leagues} compact />
                    </div>
                  </details>

                  <label className="master-label block">Notiz (optional)<input value={row.notes} onChange={(event) => update(row.key, { notes: event.target.value })} maxLength={500} className={fieldClass} /></label>
                </div>
              </fieldset>
              {row.message ? <p className={`flex items-start gap-2 border-t px-4 py-2 text-sm ${row.state === "error" ? "border-rose-500/30 text-rose-300" : "border-amber-500/30 text-amber-300"}`} role="alert"><TriangleAlert size={16} className="mt-0.5 shrink-0" />{row.message}</p> : null}
            </li>
          );
        })}
      </ol>

      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={() => setRows((current) => [...current, newRow("MAIN")])} className="wizard-secondary-button min-h-11"><Crown size={16} />Hauptsponsor-Zeile</button>
        <button type="button" onClick={() => setRows((current) => [...current, newRow("SECONDARY")])} className="wizard-secondary-button min-h-11"><Star size={16} />Nebensponsor-Zeile</button>
      </div>

      <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 rounded-2xl border border-slate-700 bg-[var(--color-card)]/95 p-2.5 shadow-2xl backdrop-blur lg:bottom-[4.5rem] lg:p-3">
        {summary ? <p className={`mb-2 text-sm font-bold ${summary.ok ? "text-emerald-300" : "text-amber-300"}`} role="status">{summary.text}</p> : null}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 sm:flex sm:justify-between">
          <Link href={`/admin/sponsoren?seasonId=${seasonId}`} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-700 px-3 text-sm font-bold text-slate-300 hover:bg-slate-800 sm:px-4">Übersicht</Link>
          <button type="button" onClick={() => void saveAll()} disabled={busy || pending.length === 0} className="wizard-primary-button min-h-11 min-w-0 px-4 sm:px-5">
            {busy ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}
            {pending.length === 0 ? "Alles gespeichert" : `${pending.length} Sponsor${pending.length === 1 ? "" : "en"} anlegen`}
          </button>
        </div>
      </div>
    </div>
  );
}

function TierToggle({ tier, onChange }: { tier: Tier; onChange: (tier: Tier) => void }) {
  return (
    <div className="inline-grid grid-cols-2 gap-1 rounded-xl border border-slate-700 p-1">
      {([["MAIN", "Haupt", Crown], ["SECONDARY", "Neben", Star]] as const).map(([value, label, Icon]) => (
        <button key={value} type="button" onClick={() => onChange(value)} aria-pressed={tier === value} className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-bold ${tier === value ? "bg-amber-500/15 text-amber-200" : "text-slate-400 hover:bg-slate-800"}`}><Icon size={14} />{label}</button>
      ))}
    </div>
  );
}
