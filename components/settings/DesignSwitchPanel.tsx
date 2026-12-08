import { Palette } from "lucide-react";
import { setAppDesignAction } from "@/lib/design/app-design-actions";
import type { AppDesign } from "@/lib/design/app-design";

const options: Array<{ value: AppDesign; title: string; text: string; preview: string }> = [
  { value: "klassisch", title: "Klassisch", text: "Das bisherige Design der App.", preview: "linear-gradient(135deg,#0b0b0e 0%,#141419 60%,#e10600 60.5%,#e10600 64%,#141419 64.5%)" },
  { value: "remake", title: "Remake (Beta)", text: "Die neu gebaute App: Streckenbilder, Fahrerbilder, Teamfarben und Head-to-Head. Wird Bereich für Bereich fertig.", preview: "radial-gradient(70% 60% at 75% 70%,#00d8ff 0%,transparent 70%),linear-gradient(160deg,#03135c,#0a3fd6 50%,#17181d 90%)" },
];

/** Einstellungen → Design: switch between the classic and the new look (stored per browser). */
export default function DesignSwitchPanel({ current, locked = false, special = null }: { current: AppDesign; locked?: boolean; special?: string | null }) {
  return (
    <section id="design" aria-labelledby="design-title" className="master-card scroll-mt-24">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-rose-500/15 p-3 text-rose-300"><Palette size={22} aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 id="design-title" className="text-xl font-semibold text-white">Design</h2>
          <p className="mt-1 text-sm text-slate-400">{locked ? "Das Design ist gerade von der Liga für alle festgelegt." : "Probier das Remake aus. Du kannst jederzeit zurück – alle Funktionen bleiben gleich."}</p>
          {special ? <p className="mt-1 text-sm text-amber-200">Spezial-Design aktiv: {special}</p> : null}
        </div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {options.map((option) => {
          const active = option.value === current;
          return (
            <form key={option.value} action={setAppDesignAction}>
              <input type="hidden" name="design" value={option.value} />
              <input type="hidden" name="back" value="/settings#design" />
              <button
                type="submit"
                disabled={locked}
                aria-pressed={active}
                className={`flex w-full min-h-11 flex-col overflow-hidden rounded-xl border text-left transition ${active ? "border-[var(--color-primary)] ring-2 ring-[var(--color-primary)]/40" : "border-slate-700 hover:border-slate-500"} ${locked && !active ? "opacity-50" : ""}`}
              >
                <span aria-hidden="true" className="block h-20 w-full" style={{ background: option.preview }} />
                <span className="block p-3">
                  <span className="flex items-center justify-between gap-2 font-semibold text-white">
                    {option.title}
                    {active ? <span className="rounded-full bg-[var(--color-primary)] px-2 py-0.5 text-xs text-white">Aktiv</span> : null}
                  </span>
                  <span className="mt-1 block text-sm text-slate-400">{option.text}</span>
                </span>
              </button>
            </form>
          );
        })}
      </div>
    </section>
  );
}
