"use client";

import { Save } from "lucide-react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import {
  saveTeamDiscordRoleAction,
  type TeamSetupActionState,
} from "@/lib/teams/setup-actions";

const initialState: TeamSetupActionState = { status: "idle", message: "" };

export default function TeamDiscordRoleForm({
  organizationId,
  currentRoleId,
  roles,
}: {
  organizationId: number;
  currentRoleId: string | null;
  roles: Array<{ id: string; name: string }> | null;
}) {
  const [state, action, pending] = useActionState(saveTeamDiscordRoleAction, initialState);
  const currentKnown = !currentRoleId || roles?.some((role) => role.id === currentRoleId);

  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <input type="hidden" name="organizationId" value={organizationId} />
      <label className="master-label">
        Discord-Rolle mit Zugriff
        {roles ? (
          <select name="discordRoleId" defaultValue={currentRoleId ?? ""} className="form-control mt-2">
            <option value="">Keine – nur Team-Zuordnung in der App</option>
            {!currentKnown && currentRoleId ? (
              <option value={currentRoleId}>Unbekannte Rolle ({currentRoleId})</option>
            ) : null}
            {roles.map((role) => (
              <option key={role.id} value={role.id}>{role.name}</option>
            ))}
          </select>
        ) : (
          <input
            name="discordRoleId"
            defaultValue={currentRoleId ?? ""}
            inputMode="numeric"
            placeholder="Rollen-ID (Discord → Rolle → ID kopieren)"
            className="form-control mt-2"
          />
        )}
      </label>
      <button type="submit" disabled={pending} className="wizard-secondary-button">
        <Save size={16} /> Speichern
      </button>
      <div className="sm:col-span-2"><FormMessage state={state} /></div>
    </form>
  );
}
