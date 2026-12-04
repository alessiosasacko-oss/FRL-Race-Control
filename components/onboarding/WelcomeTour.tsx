"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Loader2, X } from "lucide-react";
import type { GuideStep } from "@/lib/onboarding/guide";
import { guideIcons } from "./guide-icons";

/** Fired by "Tutorial starten" buttons to replay the tour. */
export const OPEN_GUIDE_EVENT = "frl:open-guide";

type WelcomeTourProps = {
  firstName: string;
  steps: GuideStep[];
};

type Box = { top: number; left: number; width: number; height: number };
type Placement = "right" | "above" | "below" | "overlay" | "center";

const GAP = 14; // between highlighted menu entry and bubble
const EDGE = 12; // minimum distance to the screen edge
const PAD = 6; // spotlight padding around the menu entry

/** Query parameter set after a brand-new account accepted the privacy policy. */
export const TOUR_START_PARAM = "tour";

/** Opens the tour once if the URL asks for it, then removes the marker from the URL. */
function consumeStartParam(): boolean {
  const url = new URL(window.location.href);
  if (url.searchParams.get(TOUR_START_PARAM) !== "1") return false;
  url.searchParams.delete(TOUR_START_PARAM);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  return true;
}

function visible(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement)) return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/**
 * What a step points at: an element on the page (data-tour), otherwise its menu
 * entry – sidebar on desktop, bottom bar or top bar on phones, else "Mehr".
 */
function findPageElement(target: string): HTMLElement | null {
  return Array.from(document.querySelectorAll(`[data-tour="${target}"]`)).find(visible) ?? null;
}

function findTarget(step: GuideStep): { element: HTMLElement; viaMore: boolean } | null {
  if (step.target) {
    const element = findPageElement(step.target);
    if (element) return { element, viaMore: false };
  }
  const href = step.href;
  if (!href) return null;
  for (const area of [".app-sidebar", ".app-mobile-nav", ".app-topbar"]) {
    const direct = Array.from(document.querySelectorAll(`${area} a[href="${href}"]`)).find(visible);
    if (direct) return { element: direct, viaMore: false };
  }
  const more = document.querySelector('.app-mobile-nav [data-tour="more"]');
  return visible(more) ? { element: more, viaMore: true } : null;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Guided tour through the app: dims the screen, highlights one menu entry (or,
 * in the staff tour, one part of a page it opens) after another and explains
 * it in a bubble next to it. Opens by itself right after
 * a new account signed up (see lib/privacy/actions.ts), otherwise only via
 * the "Tour starten" button in the profile (OPEN_GUIDE_EVENT).
 */
export default function WelcomeTour({ firstName, steps }: WelcomeTourProps) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [target, setTarget] = useState<{ box: Box; viaMore: boolean } | null>(null);
  const [bubble, setBubble] = useState<{ width: number; height: number } | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  // True while the tour opens another page or waits for its element to appear.
  const [waiting, setWaiting] = useState(false);
  // Only very slow page loads show a small spinner; normal ones just fade over.
  const [slow, setSlow] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const bubbleRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    // New account: let the page settle first, then start.
    const timer = consumeStartParam() ? window.setTimeout(() => setOpen(true), 700) : null;
    const replay = () => {
      setIndex(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_GUIDE_EVENT, replay);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener(OPEN_GUIDE_EVENT, replay);
    };
  }, []);

  const last = index === steps.length - 1;
  const next = useCallback(() => {
    if (last) close();
    else setIndex((value) => Math.min(value + 1, steps.length - 1));
  }, [close, last, steps.length]);
  const back = useCallback(() => setIndex((value) => Math.max(value - 1, 0)), []);

  const step = steps[index];

  // Open the step's page if needed, then find and measure what it points at.
  useLayoutEffect(() => {
    if (!open || !step) return;
    if (step.route && pathname !== step.route) {
      setWaiting(true);
      setTarget(null);
      router.push(step.route);
      return; // runs again once the new page is shown (pathname changes)
    }

    let frame = 0;
    let element: HTMLElement | null = null;
    let viaMore = false;
    const measure = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      if (!element || !element.isConnected) {
        setTarget(null);
        return;
      }
      const rect = element.getBoundingClientRect();
      // Only the visible part of tall elements (e.g. the results table) is highlighted.
      const top = Math.max(rect.top - PAD, EDGE / 2);
      const bottom = Math.min(rect.bottom + PAD, window.innerHeight - EDGE / 2);
      setTarget({
        box: { top, left: rect.left - PAD, width: rect.width + PAD * 2, height: Math.max(bottom - top, 24) },
        viaMore,
      });
    };
    const attach = (found: { element: HTMLElement; viaMore: boolean } | null) => {
      element = found?.element ?? null;
      viaMore = found?.viaMore ?? false;
      if (element) {
        const tall = element.getBoundingClientRect().height > window.innerHeight * 0.5;
        element.scrollIntoView({ block: tall ? "start" : "center", behavior: "smooth" });
      }
      measure();
      setWaiting(false);
    };

    // Elements on a freshly opened page can take a moment to render.
    const startedAt = Date.now();
    let poll = 0;
    const tryFind = () => {
      // Menu entries are always there; page elements may still be rendering.
      const timedOut = Date.now() - startedAt > 4000;
      if (!step.target || timedOut || findPageElement(step.target)) {
        attach(findTarget(step));
        return;
      }
      setWaiting(true);
      poll = window.setTimeout(tryFind, 150);
    };
    tryFind();

    // Re-measure once the smooth scroll has settled, and on every resize/scroll.
    const settle = window.setTimeout(measure, 450);
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      window.clearTimeout(poll);
      window.clearTimeout(settle);
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [open, step, pathname, router]);

  useEffect(() => {
    if (!waiting) {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), 1500);
    return () => window.clearTimeout(timer);
  }, [waiting]);

  // Measure the bubble so it can be placed next to the menu entry.
  useLayoutEffect(() => {
    if (!open || !bubbleRef.current) return;
    const rect = bubbleRef.current.getBoundingClientRect();
    setBubble((current) =>
      current && Math.abs(current.width - rect.width) < 1 && Math.abs(current.height - rect.height) < 1
        ? current
        : { width: rect.width, height: rect.height },
    );
  });

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      else if (event.key === "ArrowRight") next();
      else if (event.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close, next, back]);

  useEffect(() => {
    if (open) primaryRef.current?.focus({ preventScroll: true });
  }, [open, index]);

  if (!open || !step) return null;

  const Icon = guideIcons[step.icon];
  const title = step.id === "welcome" && firstName ? `Hey ${firstName}!` : step.title;
  const text = step.id === "welcome" && firstName ? `${step.title}. ${step.text}` : step.text;
  const box = target?.box ?? null;

  // Where the bubble goes: right of the sidebar, above the bottom bar, or centred.
  let placement: Placement = "center";
  let position: React.CSSProperties = {};
  let arrow: React.CSSProperties | null = null;
  if (box && bubble && viewport.width > 0) {
    const centerX = box.left + box.width / 2;
    const centerY = box.top + box.height / 2;
    const spaceAbove = box.top - EDGE;
    const spaceBelow = viewport.height - (box.top + box.height) - EDGE;
    const left = clamp(centerX - bubble.width / 2, EDGE, viewport.width - bubble.width - EDGE);
    if (viewport.width - (box.left + box.width) >= bubble.width + GAP + EDGE) {
      placement = "right";
      const top = clamp(centerY - 32, EDGE, viewport.height - bubble.height - EDGE);
      position = { top, left: box.left + box.width + GAP };
      arrow = { top: clamp(centerY - top - 6, 16, bubble.height - 28), left: -6 };
    } else if (Math.max(spaceAbove, spaceBelow) >= bubble.height + GAP) {
      placement = spaceBelow >= bubble.height + GAP && (spaceBelow >= spaceAbove || centerY < viewport.height / 2) ? "below" : "above";
      const top =
        placement === "above"
          ? Math.max(EDGE, box.top - GAP - bubble.height)
          : Math.min(viewport.height - bubble.height - EDGE, box.top + box.height + GAP);
      position = { top, left };
      arrow =
        placement === "above"
          ? { bottom: -6, left: clamp(centerX - left - 6, 16, bubble.width - 28) }
          : { top: -6, left: clamp(centerX - left - 6, 16, bubble.width - 28) };
    } else {
      // Large element (e.g. a table): the bubble sits on top of it at the bottom edge.
      placement = "overlay";
      position = { top: viewport.height - bubble.height - EDGE, left };
    }
  }
  const centered = placement === "center";

  return (
    <div className="fixed inset-0 z-[105]" role="presentation">
      {/* Blocks the page while the tour runs; the spotlight cuts the highlighted entry out. */}
      {box ? (
        <>
          <div className="absolute inset-0" />
          <div
            aria-hidden="true"
            className="guide-spotlight pointer-events-none absolute rounded-xl ring-2 ring-[var(--color-primary)]"
            style={{ top: box.top, left: box.left, width: box.width, height: box.height }}
          />
        </>
      ) : (
        <div className="guide-backdrop absolute inset-0 bg-black/72" />
      )}
      {waiting && slow ? (
        <Loader2
          aria-label="Lädt"
          size={22}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 animate-spin text-slate-300"
        />
      ) : null}

      <div
        ref={bubbleRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        className={`guide-bubble absolute w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-white/12 bg-[var(--color-card)] text-white shadow-[0_24px_60px_-12px_rgba(0,0,0,0.8)] ${
          centered ? "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 sm:w-[26rem]" : ""
        }`}
        style={{
          ...position,
          // First pass: measure the bubble before it is placed next to the element.
          visibility: waiting || (box && !bubble) ? "hidden" : "visible",
        }}
      >
        {arrow ? (
          <span
            aria-hidden="true"
            className="absolute size-3 rotate-45 border-white/12 bg-[var(--color-card)]"
            style={{
              ...arrow,
              borderLeftWidth: placement === "right" || placement === "below" ? 1 : 0,
              borderTopWidth: placement === "below" ? 1 : 0,
              borderBottomWidth: placement === "right" || placement === "above" ? 1 : 0,
              borderRightWidth: placement === "above" ? 1 : 0,
            }}
          />
        ) : null}

        <div key={step.id} className="guide-step relative p-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--color-primary)_18%,transparent)] text-[var(--color-primary)]">
              <Icon size={20} strokeWidth={2.2} />
            </span>
            <p className="flex-1 text-xs font-bold tabular-nums text-slate-400">
              {index + 1} von {steps.length}
            </p>
            <button
              type="button"
              onClick={close}
              aria-label="Tour beenden"
              className="-mr-2 -mt-1 flex size-10 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <X size={18} />
            </button>
          </div>

          <h2 id="guide-title" className="mt-4 text-xl font-black leading-tight tracking-[-0.01em]">
            {title}
          </h2>
          {target?.viaMore ? (
            <p className="mt-1.5 text-xs font-semibold text-[var(--color-primary)]">Zu finden unter „Mehr“</p>
          ) : null}
          <p className="mt-2 text-sm leading-6 text-slate-300">{text}</p>
          {step.points.length > 0 ? (
            <ul className="mt-3 space-y-1.5">
              {step.points.map((point) => (
                <li key={point} className="flex gap-2.5 text-sm leading-6 text-slate-300">
                  <span aria-hidden="true" className="mt-[0.65rem] h-0.5 w-2.5 shrink-0 rounded-full bg-[var(--color-primary)]" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-5 flex items-center gap-2">
            <div className="flex flex-1 gap-1" aria-hidden="true">
              {steps.map((item, position) => (
                <span
                  key={item.id}
                  className={`h-1 flex-1 rounded-full transition-colors duration-300 ${
                    position <= index ? "bg-[var(--color-primary)]" : "bg-white/12"
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2">
            {last ? (
              <span />
            ) : (
              <button
                type="button"
                onClick={close}
                className="min-h-11 rounded-xl px-2 text-sm font-semibold text-slate-400 transition hover:text-white"
              >
                Überspringen
              </button>
            )}
            <div className="ml-auto flex items-center gap-2">
              {index > 0 ? (
                <button
                  type="button"
                  onClick={back}
                  aria-label="Zurück"
                  className="flex size-11 items-center justify-center rounded-xl border border-white/12 text-slate-200 transition hover:bg-white/8"
                >
                  <ArrowLeft size={18} />
                </button>
              ) : null}
              <button
                ref={primaryRef}
                type="button"
                onClick={next}
                className="flex min-h-11 items-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 text-sm font-bold text-white transition hover:brightness-110"
              >
                {last ? "Los geht's" : index === 0 ? "Tour starten" : "Weiter"}
                {last ? null : <ArrowRight size={17} />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
