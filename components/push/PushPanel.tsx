"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { BellRing, BellOff, Send, Smartphone } from "lucide-react";
import { removePushSubscriptionAction, savePushSubscriptionAction, sendTestPushAction } from "@/lib/push/actions";

type Status = "loading" | "unsupported" | "ios-install" | "not-configured" | "denied" | "off" | "on";

function keyToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = `${base64Url}${"=".repeat((4 - (base64Url.length % 4)) % 4)}`.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Turn push messages on/off for this device and send a test. */
export default function PushPanel({ publicKey }: { publicKey: string | null }) {
  const [status, setStatus] = useState<Status>("loading");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const refresh = useCallback(async () => {
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!supported) {
      setStatus(isIos() && !isStandalone() ? "ios-install" : "unsupported");
      return;
    }
    if (!publicKey) {
      setStatus("not-configured");
      return;
    }
    if (Notification.permission === "denied") {
      setStatus("denied");
      return;
    }
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    setStatus(subscription ? "on" : "off");
  }, [publicKey]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const enable = () => startTransition(async () => {
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        setMessage({ ok: false, text: "Ohne Erlaubnis kann die App keine Benachrichtigungen schicken." });
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = (await registration.pushManager.getSubscription())
        ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey ?? "") });
      const json = subscription.toJSON();
      const result = await savePushSubscriptionAction({ endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth, userAgent: navigator.userAgent.slice(0, 300) });
      if (!result.ok) await subscription.unsubscribe().catch(() => undefined);
      setMessage({ ok: result.ok, text: result.message });
      await refresh();
    } catch {
      setMessage({ ok: false, text: "Aktivieren hat nicht geklappt. Lade die Seite neu und versuche es noch einmal." });
    }
  });

  const disable = () => startTransition(async () => {
    setMessage(null);
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
      await removePushSubscriptionAction(subscription.endpoint);
      await subscription.unsubscribe().catch(() => undefined);
    }
    setMessage({ ok: true, text: "Push-Benachrichtigungen sind auf diesem Gerät aus." });
    await refresh();
  });

  const test = () => startTransition(async () => {
    setMessage(null);
    const result = await sendTestPushAction();
    setMessage({ ok: result.ok, text: result.message });
  });

  return (
    <section className="master-card min-w-0">
      <div className="flex items-start gap-3">
        <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${status === "on" ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-800 text-slate-300"}`}><Smartphone size={22} /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-white">Push-Benachrichtigungen aufs Handy</h2>
          <p className="mt-1 text-sm text-slate-400">Ergebnisse, neue Rennen, Rennerinnerungen, Strafpunkte und Ankündigungen kommen als Push – auch wenn die App zu ist. Welche Arten kommen, richtet sich nach deiner Auswahl bei den In-App-Benachrichtigungen; die Ruhezeiten gelten auch hier.</p>
        </div>
      </div>

      <div className="mt-5 space-y-3">
        {status === "loading" ? <p className="text-sm text-slate-400">Prüfe dieses Gerät …</p> : null}
        {status === "ios-install" ? (
          <p className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100">Auf dem iPhone geht Push nur mit der installierten App: In Safari auf <b>Teilen → Zum Home-Bildschirm</b> tippen, die App vom Home-Bildschirm öffnen und hier aktivieren (ab iOS 16.4).</p>
        ) : null}
        {status === "unsupported" ? <p className="rounded-xl border border-slate-700 p-3 text-sm text-slate-300">Dieser Browser unterstützt keine Push-Benachrichtigungen. Nutze Chrome, Edge, Firefox oder die installierte App.</p> : null}
        {status === "not-configured" ? <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">Push ist auf dem Server noch nicht eingerichtet. Ein Admin muss die Push-Schlüssel bei Vercel eintragen.</p> : null}
        {status === "denied" ? <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">Benachrichtigungen sind für diese Seite blockiert. Erlaube sie in den Browser- bzw. Handy-Einstellungen und lade die Seite neu.</p> : null}

        {status === "off" ? (
          <button type="button" onClick={enable} disabled={pending} className="wizard-primary-button min-h-12 w-full"><BellRing size={18} />{pending ? "Einen Moment …" : "Push auf diesem Gerät aktivieren"}</button>
        ) : null}
        {status === "on" ? (
          <>
            <p className="flex items-center gap-2 text-sm font-bold text-emerald-300"><BellRing size={16} />Aktiv auf diesem Gerät</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={test} disabled={pending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-blue-500/40 px-4 text-sm font-bold text-blue-200 hover:bg-blue-500/10 disabled:opacity-60"><Send size={16} />Test-Push senden</button>
              <button type="button" onClick={disable} disabled={pending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 text-sm font-bold text-slate-300 hover:bg-slate-800 disabled:opacity-60"><BellOff size={16} />Auf diesem Gerät ausschalten</button>
            </div>
          </>
        ) : null}
        {message ? <p role="status" className={`text-sm font-semibold ${message.ok ? "text-emerald-300" : "text-rose-300"}`}>{message.text}</p> : null}
      </div>
    </section>
  );
}
