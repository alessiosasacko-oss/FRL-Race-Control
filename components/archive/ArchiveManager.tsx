"use client";

import { memo, useActionState, useDeferredValue, useMemo, useState } from "react";
import { Archive, Link2, Search, Trash2, UserRound, Wand2 } from "lucide-react";
import { autoLinkArchiveAction, deleteArchiveSeasonAction, linkArchiveDriverAction, type ArchiveActionState } from "@/lib/archive/actions";
import type { ArchiveOverview } from "@/lib/archive/archive";
import CountrySelect from "@/components/ui/CountrySelect";
import DriverPicker, { searchKey } from "./DriverPicker";

const initialState: ArchiveActionState = { status: "idle", message: "" };
/** Rows shown at once – each row has its own pickers, so hundreds at a time freeze phones and iPads. */
const PAGE = 30;

function Status({ state }: { state: ArchiveActionState }) {
  if (state.status === "idle") return null;
  return <p role="status" className={`text-xs font-semibold ${state.status === "error" ? "text-rose-300" : "text-emerald-300"}`}>{state.message}</p>;
}

function SeasonRow({ season }: { season: ArchiveOverview["seasons"][number] }) {
  const [state, action, pending] = useActionState(deleteArchiveSeasonAction, initialState);
  const [confirming, setConfirming] = useState(false);
  const results = season.races.reduce((sum, race) => sum + race.results, 0);
  return (
    <li className="rounded-xl border border-slate-800 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-black text-white">{season.name} · {season.leagueCode}</p>
          <p className="text-xs text-slate-400">{season.races.length} Rennen · {results} Ergebnisse{season.startsOn ? ` · ${germanDate(season.startsOn)} – ${germanDate(season.endsOn ?? season.startsOn)}` : ""}</p>
        </div>
        <form action={action} className="flex items-center gap-2">
          <input type="hidden" name="seasonId" value={season.id} />
          {confirming ? (
            <>
              <button type="button" onClick={() => setConfirming(false)} className="min-h-10 rounded-lg border border-slate-700 px-3 text-xs font-bold text-slate-300">Abbrechen</button>
              <button disabled={pending} className="min-h-10 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white disabled:opacity-60">{pending ? "Löscht …" : "Wirklich löschen"}</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} aria-label={`${season.name} ${season.leagueCode} löschen`} className="grid size-10 place-items-center rounded-lg text-slate-500 hover:bg-rose-500/10 hover:text-rose-300"><Trash2 size={16} /></button>
          )}
        </form>
      </div>
      {season.races.length ? (
        <p className="mt-2 text-xs leading-5 text-slate-500">{season.races.map((race) => `R${race.round} ${race.name}${race.date ? ` (${germanDate(race.date)})` : ""}`).join(" · ")}</p>
      ) : null}
      <Status state={state} />
    </li>
  );
}

// memo: typing in the search box must not re-render every row.
const NameRow = memo(function NameRow({ person, drivers, users }: { person: ArchiveOverview["names"][number]; drivers: ArchiveOverview["drivers"]; users: ArchiveOverview["users"] }) {
  const [state, action, pending] = useActionState(linkArchiveDriverAction, initialState);
  const [driverId, setDriverId] = useState(person.driverId ? String(person.driverId) : "");
  const [touched, setTouched] = useState(false);
  const changed = touched || driverId !== (person.driverId ? String(person.driverId) : "");
  return (
    <li className="rounded-xl border border-slate-800 p-3">
      <form action={action} onChange={() => setTouched(true)} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_auto] sm:items-center">
        <input type="hidden" name="driverKey" value={person.driverKey} />
        <div className="min-w-0">
          <p className="truncate font-bold text-white">{person.name}</p>
          <p className="text-xs text-slate-400">{person.results} Ergebnisse · {person.linkedName ? `verknüpft mit ${person.linkedName}` : "ehemaliger Fahrer (nur Name)"}</p>
        </div>
        <DriverPicker drivers={drivers} users={users} value={driverId} onChange={(value) => { setDriverId(value); setTouched(true); }} label={`App-Fahrer für ${person.name} suchen`} />
        {/* Nation for the nation statistics (app drivers use their profile country). */}
        <div onClick={() => setTouched(true)} className={driverId ? "opacity-50" : undefined} title={driverId ? "Bei App-Fahrern zählt das Land aus dem Profil" : "Nation des ehemaligen Fahrers"}>
          <CountrySelect name="countryCode" defaultValue={person.countryCode} required={false} className="form-control min-h-11 w-full" />
        </div>
        <button disabled={!changed || pending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-blue-500/40 px-3 text-sm font-bold text-blue-200 hover:bg-blue-500/10 disabled:opacity-40"><Link2 size={15} />{pending ? "…" : "Speichern"}</button>
      </form>
      <Status state={state} />
    </li>
  );
});

function AutoLink() {
  const [state, action, pending] = useActionState(autoLinkArchiveAction, initialState);
  return (
    <form action={action} className="space-y-2">
      <button disabled={pending} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-blue-500/40 px-4 text-sm font-bold text-blue-200 hover:bg-blue-500/10 disabled:opacity-60 sm:w-auto">
        <Wand2 size={16} />{pending ? "Prüft …" : "Automatisch zuordnen"}
      </button>
      <p className="text-xs text-slate-500">Verknüpft jeden Namen, der genau einem App-Fahrer entspricht – auch wenn dort ein Liga-Kürzel wie „F2“ oder „Reserve“ dahintersteht.</p>
      <Status state={state} />
    </form>
  );
}

export default function ArchiveManager({ overview }: { overview: ArchiveOverview }) {
  const [limit, setLimit] = useState(PAGE);
  const [search, setSearch] = useState("");
  // The list filters a moment behind the keyboard, so typing stays smooth.
  const deferredSearch = useDeferredValue(search);
  const unlinked = overview.names.filter((person) => person.driverId === null).length;
  // Search keys once, not on every keystroke.
  const indexed = useMemo(
    () => overview.names.map((person) => ({ person, key: `${searchKey(person.name)}|${person.linkedName ? searchKey(person.linkedName) : ""}` })),
    [overview.names],
  );
  const found = useMemo(() => {
    const key = searchKey(deferredSearch);
    if (!key) return overview.names;
    return indexed.filter((entry) => entry.key.includes(key)).map((entry) => entry.person);
  }, [indexed, overview.names, deferredSearch]);
  const names = found.slice(0, limit);
  const more = found.length - names.length;
  return (
    <div className="grid min-w-0 gap-6 xl:grid-cols-2">
      <section className="master-card min-w-0 space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-black text-white"><Archive size={19} />Archivierte Saisons</h2>
        {overview.seasons.length ? (
          <ul className="space-y-2">{overview.seasons.map((season) => <SeasonRow key={season.id} season={season} />)}</ul>
        ) : (
          <p className="text-sm text-slate-400">Noch keine alten Saisons importiert.</p>
        )}
      </section>
      <section className="master-card min-w-0 space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-black text-white"><UserRound size={19} />Fahrer zuordnen</h2>
        <p className="text-sm text-slate-400">
          Fahrer ohne Konto bleiben einfach unter ihrem Namen in der Statistik. Ist jemand heute noch in der App (oder hieß früher anders), hier verknüpfen – dann zählen alte und neue Ergebnisse zusammen.
          {unlinked ? ` ${unlinked} Namen sind nicht verknüpft.` : ""}
        </p>
        {unlinked ? <AutoLink /> : null}
        {overview.names.length ? (
          <label className="relative block">
            <span className="sr-only">Fahrer im Archiv suchen</span>
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setLimit(PAGE);
              }}
              placeholder="Fahrer suchen (Name im Archiv oder App-Fahrer) …"
              className="form-control min-h-11 w-full pl-9 normal-case tracking-normal"
            />
          </label>
        ) : null}
        {deferredSearch.trim() ? (
          <p className="text-xs text-slate-400">
            {found.length} Treffer für „{deferredSearch.trim()}“{more > 0 ? ` – die ersten ${names.length} werden gezeigt` : ""}
          </p>
        ) : null}
        {names.length ? (
          <ul className="space-y-2">{names.map((person) => <NameRow key={person.driverKey} person={person} drivers={overview.drivers} users={overview.users} />)}</ul>
        ) : (
          <p className="text-sm text-slate-400">{deferredSearch.trim() ? "Kein Name gefunden." : "Noch keine Namen im Archiv."}</p>
        )}
        {more > 0 ? (
          <button type="button" onClick={() => setLimit((value) => value + PAGE)} className="wizard-secondary-button min-h-11 w-full">
            {Math.min(PAGE, more)} weitere zeigen ({more} übrig)
          </button>
        ) : null}
      </section>
    </div>
  );
}

function germanDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year}`;
}
