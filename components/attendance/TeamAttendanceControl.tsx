"use client";

import { useActionState, useState } from "react";
import { Check, CircleHelp, Loader2, X } from "lucide-react";
import { setTeamAttendanceAction, type AttendanceActionState } from "@/lib/attendance/actions";
import type { AttendanceState } from "@/lib/attendance/view";

const initial: AttendanceActionState = { status: "idle", message: "" };

const buttons: Array<{ value: AttendanceState; label: string; icon: typeof Check; active: string }> = [
  { value: "REGISTERED", label: "Dabei", icon: Check, active: "border-emerald-400 bg-emerald-500 text-white" },
  { value: "DECLINED", label: "Abgesagt", icon: X, active: "border-rose-400 bg-rose-500 text-white" },
  { value: "NO_RESPONSE", label: "Offen", icon: CircleHelp, active: "border-slate-400 bg-slate-600 text-white" },
];

/** Team principal: set a driver's answer (e.g. after a message on Discord). */
export default function TeamAttendanceControl({
  organizationId,
  scheduleId,
  driverId,
  driverName,
  status,
}: {
  organizationId: number;
  scheduleId: number;
  driverId: number;
  driverName: string;
  status: AttendanceState;
}) {
  const [state, action, pending] = useActionState(setTeamAttendanceAction, initial);
  const [declining, setDeclining] = useState(false);
  const hidden = (
    <>
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="scheduleId" value={scheduleId} />
      <input type="hidden" name="driverId" value={driverId} />
    </>
  );

  return (
    <div className="grid gap-2">
      <form action={action} className="flex gap-1.5" aria-label={`Anmeldung von ${driverName} setzen`}>
        {hidden}
        {buttons.map((button) => {
          const Icon = button.icon;
          const current = status === button.value;
          const common = `grid size-11 place-items-center rounded-xl border transition ${current ? button.active : "border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"}`;
          return button.value === "DECLINED" ? (
            <button key={button.value} type="button" onClick={() => setDeclining((value) => !value)} disabled={pending} aria-pressed={current} aria-label={`${driverName}: ${button.label}`} title={button.label} className={common}>
              <Icon size={17} aria-hidden="true" />
            </button>
          ) : (
            <button key={button.value} name="status" value={button.value} disabled={pending} aria-pressed={current} aria-label={`${driverName}: ${button.label}`} title={button.label} className={common}>
              {pending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Icon size={17} aria-hidden="true" />}
            </button>
          );
        })}
      </form>
      {declining ? (
        <form action={action} onSubmit={() => setDeclining(false)} className="flex gap-1.5">
          {hidden}
          <input type="hidden" name="status" value="DECLINED" />
          <input name="reason" maxLength={300} placeholder="Grund (optional)" aria-label={`Grund für Absage von ${driverName}`} className="form-control min-h-11 min-w-0 flex-1" />
          <button disabled={pending} className="min-h-11 shrink-0 rounded-xl bg-rose-500 px-3 text-sm font-black text-white">
            Absagen
          </button>
        </form>
      ) : null}
      {state.status === "error" ? <p role="alert" className="text-xs text-rose-300">{state.message}</p> : null}
    </div>
  );
}
