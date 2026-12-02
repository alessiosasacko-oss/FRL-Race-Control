"use client";

import { useState } from "react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import {
  createDriverAction,
  updateDriverAction,
} from "@/lib/master-data/actions";
import {
  initialMasterDataActionState,
  type DriverFormOptions,
  type DriverItem,
} from "@/lib/master-data/types";
import { DriverLineupStatus } from "@/domain";
import CountrySelect from "@/components/ui/CountrySelect";
import ActionMessage from "./ActionMessage";

type DriverFormProps = {
  options: DriverFormOptions;
  driver?: DriverItem;
};

export default function DriverForm({
  options,
  driver,
}: DriverFormProps) {
  const action = driver
    ? updateDriverAction.bind(null, driver.id)
    : createDriverAction;
  const [state, formAction, pending] = useActionState(
    action,
    initialMasterDataActionState,
  );
  const assignment = driver?.assignment;
  const availableUsers = options.users.filter(
    (user) => user.driverId === null || user.driverId === driver?.id,
  );
  const assignmentOptionsAvailable =
    options.seasons.length > 0 && options.leagues.length > 0;
  // A new driver normally races somewhere: season, league and team are open right away.
  const [hasAssignment, setHasAssignment] = useState(
    Boolean(assignment) || (!driver && assignmentOptionsAvailable),
  );

  return (
    <form action={formAction} className="min-w-0 space-y-4 overflow-x-hidden">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="master-label">
          Name
          <input
            name="name"
            defaultValue={driver?.name ?? ""}
            required
            maxLength={160}
            className="form-control mt-2"
          />
        </label>
        <label className="master-label">
          Startnummer
          <input
            type="number"
            name="number"
            defaultValue={driver?.number ?? ""}
            min={1}
            max={999}
            required
            className="form-control mt-2"
          />
        </label>
        <label className="master-label">
          Land
          <CountrySelect defaultValue={driver?.countryCode ?? "DE"} />
        </label>
        <label className={`flex min-h-12 items-center gap-3 rounded-xl border px-4 text-sm font-semibold sm:col-span-2 ${hasAssignment ? "border-blue-500/40 bg-blue-500/10 text-blue-100" : "border-slate-700 text-slate-300"}`}>
          <input
            type="checkbox"
            name="hasAssignment"
            checked={hasAssignment}
            onChange={(event) => setHasAssignment(event.target.checked)}
            disabled={!assignmentOptionsAvailable}
            className="h-5 w-5 accent-blue-600"
          />
          Saison, Liga und Team zuordnen
          {!hasAssignment && assignmentOptionsAvailable ? <span className="ml-auto text-xs font-normal text-slate-400">anhaken zum Auswählen</span> : null}
        </label>
        <label className={`master-label ${hasAssignment ? "" : "opacity-50"}`}>
          Saison
          <select
            name="seasonId"
            defaultValue={assignment?.season.id ?? (driver ? "" : options.seasons[0]?.id ?? "")}
            disabled={!hasAssignment}
            className="form-control mt-2"
          >
            <option value="">Keine aktuelle Saisonzuordnung</option>
            {options.seasons.map((season) => (
              <option key={season.id} value={season.id}>
                {season.name}
              </option>
            ))}
          </select>
        </label>
        <label className={`master-label ${hasAssignment ? "" : "opacity-50"}`}>
          Liga
          <select
            name="leagueId"
            defaultValue={assignment?.league.id ?? driver?.league?.id ?? ""}
            disabled={!hasAssignment}
            className="form-control mt-2"
          >
            {options.leagues.map((league) => (
              <option key={league.id} value={league.id}>
                {league.code} · {league.name}
              </option>
            ))}
          </select>
        </label>
        <label className={`master-label ${hasAssignment ? "" : "opacity-50"}`}>
          Team
          <select
            name="organizationId"
            defaultValue={assignment?.organization?.id ?? driver?.team?.id ?? ""}
            disabled={!hasAssignment}
            className="form-control mt-2"
          >
            <option value="">Kein Team</option>
            {options.organizations.map((organization) => (
              <option key={organization.id} value={organization.id}>
                {organization.name}
              </option>
            ))}
          </select>
        </label>
        <label className={`master-label ${hasAssignment ? "" : "opacity-50"}`}>
          Fahrerstatus
          <select
            name="lineupStatus"
            defaultValue={assignment?.lineupStatus ?? DriverLineupStatus.Primary}
            disabled={!hasAssignment}
            className="form-control mt-2"
          >
            <option value={DriverLineupStatus.Primary}>Stammfahrer</option>
            <option value={DriverLineupStatus.Substitute}>Ersatzfahrer</option>
          </select>
        </label>
        <label className="master-label sm:col-span-2">
          Discord-Benutzer
          <select
            name="userId"
            defaultValue={driver?.userId ?? ""}
            className="form-control mt-2"
          >
            <option value="">Nicht verknüpft</option>
            {availableUsers.map((user) => (
              <option key={user.id} value={user.id}>
                {user.displayName}
                {user.discordId ? ` · ${user.discordId}` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!assignmentOptionsAvailable ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
          Es sind gerade keine aktiven Saisons oder FRL-Ligen verfügbar. Das globale Fahrerprofil kann trotzdem gespeichert werden.
        </p>
      ) : null}
      <label className="flex min-h-11 items-center gap-3 text-sm text-slate-300">
        <input
          type="checkbox"
          name="active"
          defaultChecked={driver?.active ?? true}
          className="h-4 w-4 accent-blue-600"
        />
        Fahrer aktiv
      </label>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <ActionMessage state={state} />
        <button disabled={pending} className="wizard-primary-button min-h-11 w-full sm:w-auto">
          {pending
            ? "Speichert…"
            : driver
              ? "Fahrer speichern"
              : "Fahrer erstellen"}
        </button>
      </div>
    </form>
  );
}
