/**
 * After an update the server only has the new JavaScript files. A page that
 * was opened before the update (e.g. the app left open overnight) then asks
 * for old files and breaks – the screen turns white. Such errors are
 * recognised here; the page reloads once and gets the new version.
 */

const RELOAD_KEY = "frl:stale-build-reload";
const RELOAD_WINDOW_MS = 60_000;

export function isStaleBuildError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  return /ChunkLoadError|Loading (CSS )?chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to find Server Action|unexpected response was received from the server/i.test(text);
}

/** Reloads once per minute at most, so a real outage does not loop. Returns whether it reloads. */
export function reloadForNewBuild(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_WINDOW_MS) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // Storage blocked: still reload once, the browser keeps no loop going without it.
  }
  window.location.reload();
  return true;
}
