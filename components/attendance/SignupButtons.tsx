"use client";

import { useActionState, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { setMyAttendanceAction, type AttendanceActionState } from "@/lib/attendance/actions";
import type { AttendanceState } from "@/lib/attendance/view";

const initial: AttendanceActionState = { status: "idle", message: "" };

/** Driver: "Dabei" saves right away; "Nicht dabei" asks for an optional reason first. */
export default function SignupButtons({ scheduleId, status, reason, open }: { scheduleId: number; status: AttendanceState; reason: string | null; open: boolean }) {
  const [state, action, pending] = useActionState(setMyAttendanceAction, initial);
  const [declining, setDeclining] = useState(false);

  if (!open) {
    return <p className="text-sm text-[var(--color-text-muted)]">Rennen läuft oder ist vorbei – Änderungen nur noch über deinen Teamchef.</p>;
  }

  return (
    <div className="grid gap-2">
      <form action={action} className="grid grid-cols-2 gap-2">
        <input type="hidden" name="scheduleId" value={scheduleId} />
        <button
          name="status"
          value="REGISTERED"
          disabled={pending}
          aria-pressed={status === "REGISTERED"}
          className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border text-sm font-black transition ${status === "REGISTERED" ? "border-emerald-400 bg-emerald-500 text-white" : "border-[var(--color-border)] bg-[var(--color-card)] hover:border-emerald-400"}`}
        >
          {pending ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}
          Dabei
        </button>
        <button
          type="button"
          onClick={() => setDeclining((value) => !value)}
          disabled={pending}
          aria-pressed={status === "DECLINED"}
          aria-expanded={declining}
          className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border text-sm font-black transition ${status === "DECLINED" ? "border-rose-400 bg-rose-500 text-white" : "border-[var(--color-border)] bg-[var(--color-card)] hover:border-rose-400"}`}
        >
          <X size={18} aria-hidden="true" />
          Nicht dabei
        </button>
      </form>

      {declining ? (
        <form action={action} onSubmit={() => setDeclining(false)} className="grid gap-2 rounded-xl border border-rose-500/40 bg-rose-500/5 p-3">
          <input type="hidden" name="scheduleId" value={scheduleId} />
          <input type="hidden" name="status" value="DECLINED" />
          <label className="grid gap-1 text-sm font-bold">
            Grund (optional, sieht nur dein Teamchef)
            <input name="reason" defaultValue={reason ?? ""} maxLength={300} placeholder="z. B. Urlaub, Arbeit …" className="form-control min-h-11" />
          </label>
          <button disabled={pending} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-rose-500 text-sm font-black text-white">
            {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
            Absagen
          </button>
        </form>
      ) : null}

      {state.status !== "idle" ? (
        <p role="status" className={`text-sm ${state.status === "error" ? "text-rose-300" : "text-emerald-300"}`}>
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
