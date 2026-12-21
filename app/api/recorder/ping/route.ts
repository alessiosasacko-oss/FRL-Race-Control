import { recorderCaller } from "@/lib/recorder/keys";
import { LATEST_RECORDER_VERSION } from "@/lib/recorder/release";

export const runtime = "nodejs";

/** The recorder checks its key: who is connected, and whether a newer recorder exists. */
export async function GET(request: Request) {
  const caller = await recorderCaller(request);
  if (!caller) return Response.json({ message: "Schlüssel ungültig oder gesperrt. Bitte in der FRL-App unter „FRL Recorder“ einen neuen erstellen." }, { status: 401 });
  return Response.json({ ok: true, name: caller.displayName, device: caller.label, latestVersion: LATEST_RECORDER_VERSION });
}
