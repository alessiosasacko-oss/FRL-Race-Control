import { after } from "next/server";

/**
 * Work that should not slow down the response. On Vercel and a normal Node server it runs via
 * `after()` once the response is sent. On hosts that throttle the CPU after a response
 * (Google Cloud Run with request-based billing, `INLINE_BACKGROUND_WORK=true`) it runs inline
 * instead, so it actually finishes – the caller then waits a little longer.
 */
export async function afterResponse(task: () => Promise<void>): Promise<void> {
  if (process.env.INLINE_BACKGROUND_WORK === "true") {
    await task();
    return;
  }
  after(task);
}
