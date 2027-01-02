/**
 * The public origin of this app for a request. Behind a proxy (Google Cloud Run, Coolify, …)
 * `request.url` is the internal address, so the forwarded protocol and host win when present.
 * Used by same-origin checks on upload routes.
 */
export function selfOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host")?.trim() || url.host;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || url.protocol.replace(/:$/, "");
  return `${proto}://${host}`;
}
