"use client";

import { Megaphone, Sparkles } from "lucide-react";
import { useState } from "react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import { publishAppLookAction, type PublishLookState } from "@/lib/design/app-design-actions";
import { APP_SPECIALS, appSpecialInfo, type AppSpecial } from "@/lib/design/app-look";

const initial: PublishLookState = { status: "idle", message: "" };

const designs = [
  { value: "klassisch", title: "Klassisch", preview: "linear-gradient(135deg,#0b0b0e 0%,#141419 60%,#e10600 60.5%,#e10600 64%,#141419 64.5%)" },
  { value: "remake", title: "Remake", preview: "radial-gradient(70% 60% at 75% 70%,#00d8ff 0%,transparent 70%),linear-gradient(160deg,#03135c,#0a3fd6 50%,#17181d 90%)" },
] as const;

/** Admin → Design: publish the app design for all members, optionally fixed, plus a seasonal special design. */
export default function AppLookPanel({
  current,
}: {
  current: { defaultDesign: "klassisch" | "remake"; lockDesign: boolean; special: AppSpecial; specialFrom: string; specialUntil: string; activeNow: string | null };
}) {
  const [state, publish, publishing] = useActionState(publishAppLookAction, initial);
  const [special, setSpecial] = useState<AppSpecial>(current.special);
  const [design, setDesign] = useState(current.defaultDesign);

  return (
    <section id="app-design" aria-labelledby="app-look-title" className="master-card scroll-mt-24">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-sky-500/15 p-3 text-sky-300"><Megaphone size={22} aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 id="app-look-title" className="text-xl font-semibold text-white">App-Design für alle</h2>
          <p className="mt-1 text-sm text-slate-400">
            Lege fest, welches Design alle Mitglieder sehen, und schalte Spezial-Designs wie Weihnachten mit Zeitraum.
            {current.activeNow ? <> Gerade aktiv: <strong className="text-white">{current.activeNow}</strong>.</> : null}
          </p>
        </div>
      </div>

      <form action={publish} className="mt-5 space-y-6">
        <fieldset>
          <legend className="text-sm font-black uppercase tracking-[0.1em] text-slate-300">Standard-Design</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {designs.map((option) => (
              <label key={option.value} className={`flex min-h-11 cursor-pointer flex-col overflow-hidden rounded-xl border transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white ${design === option.value ? "border-[var(--color-primary)] ring-2 ring-[var(--color-primary)]/40" : "border-slate-700 hover:border-slate-500"}`}>
                <input type="radio" name="defaultDesign" value={option.value} checked={design === option.value} onChange={() => setDesign(option.value)} className="sr-only" />
                <span aria-hidden="true" className="block h-16 w-full" style={{ background: option.preview }} />
                <span className="block p-3 font-semibold text-white">{option.title}</span>
              </label>
            ))}
          </div>
          <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
            <input type="checkbox" name="lockDesign" defaultChecked={current.lockDesign} className="mt-1 size-5 shrink-0 accent-[var(--color-primary)]" />
            <span className="text-sm text-slate-300"><strong className="text-white">Für alle festlegen.</strong> Mitglieder können dann nicht selbst umschalten. Ohne Haken ist es nur der Standard für alle, die noch nichts gewählt haben.</span>
          </label>
        </fieldset>

        <fieldset>
          <legend className="flex items-center gap-2 text-sm font-black uppercase tracking-[0.1em] text-slate-300"><Sparkles size={15} aria-hidden="true" /> Spezial-Design</legend>
          <p className="mt-1 text-xs text-slate-500">Färbt die App in Saisonfarben und legt einen leichten Effekt darüber (z. B. Schneefall). Gilt für beide Designs. Wer „Bewegung reduzieren“ eingestellt hat, sieht keinen Effekt.</p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {APP_SPECIALS.map((key) => {
              const info = key === "NONE" ? null : appSpecialInfo[key];
              return (
                <label key={key} className={`flex min-h-11 cursor-pointer flex-col overflow-hidden rounded-xl border transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white ${special === key ? "border-[var(--color-primary)] ring-2 ring-[var(--color-primary)]/40" : "border-slate-700 hover:border-slate-500"}`}>
                  <input type="radio" name="special" value={key} checked={special === key} onChange={() => setSpecial(key)} className="sr-only" />
                  <span aria-hidden="true" className="block h-14 w-full" style={{ background: info?.preview ?? "repeating-linear-gradient(135deg,#16171b 0 10px,#1d1e23 10px 20px)" }} />
                  <span className="block p-2.5">
                    <span className="block text-sm font-semibold text-white">{info?.label ?? "Keins"}</span>
                    {info ? <span className="mt-0.5 block text-xs leading-4 text-slate-400">{info.text}</span> : null}
                  </span>
                </label>
              );
            })}
          </div>
          {special !== "NONE" ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:max-w-xl">
              <label className="master-label">Ab (optional)<input type="datetime-local" name="specialFrom" defaultValue={current.specialFrom} className="form-control mt-1.5 min-h-11" /></label>
              <label className="master-label">Bis (optional)<input type="datetime-local" name="specialUntil" defaultValue={current.specialUntil} className="form-control mt-1.5 min-h-11" /></label>
              <p className="text-xs text-slate-500 sm:col-span-2">Deutsche Zeit. Leer lassen = sofort an bzw. bis du es wieder ausschaltest.</p>
            </div>
          ) : null}
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={publishing} className="wizard-primary-button min-h-11"><Megaphone size={16} aria-hidden="true" /> {publishing ? "Veröffentlicht …" : "Für alle veröffentlichen"}</button>
          <FormMessage state={state} />
        </div>
      </form>
    </section>
  );
}
