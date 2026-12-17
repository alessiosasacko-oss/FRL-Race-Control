import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { activateUploadedTheme, createThemeUploadUrl, deactivateUploadedTheme } from "@/lib/rlt/frl/theme-store";

export const runtime = "nodejs";
export const maxDuration = 60;

const MESSAGES: Record<string, string> = {
  RLT_STORAGE_NOT_CONFIGURED: "Der Speicher ist nicht eingerichtet.",
  RLT_THEME_NO_DESCRIPTION: "In der Zip fehlt theme_description.json – ist das ein RLT-Theme?",
  RLT_THEME_NO_LAYOUTS: "In der Zip fehlt der Ordner layouts.",
  RLT_ZIP_INVALID: "Die Datei ist keine gültige Zip.",
  RLT_ZIP_UNSAFE_PATH: "Die Zip enthält unzulässige Pfade.",
  RLT_ZIP_TOO_LARGE: "Die Zip ist zu groß.",
  RLT_ZIP_UNSUPPORTED: "Die Zip ist mit einem nicht unterstützten Verfahren gepackt.",
  RLT_THEME_DOWNLOAD_FAILED: "Die hochgeladene Datei wurde nicht gefunden. Bitte erneut hochladen.",
};

/**
 * Upload of a licensed RLT theme (private storage, never in the repository).
 * { action: "upload-url" } → signed URL for the browser upload,
 * { action: "activate", objectPath } → check and activate, { action: "deactivate" }.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  if (!hasPermission(user.roles, Permission.ManageResults)) return Response.json({ message: "Keine Berechtigung." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { action?: string; objectPath?: string } | null;
  try {
    if (body?.action === "upload-url") return Response.json(await createThemeUploadUrl());
    if (body?.action === "activate" && typeof body.objectPath === "string") {
      return Response.json({ theme: await activateUploadedTheme(body.objectPath, user.displayName || String(user.id)) });
    }
    if (body?.action === "deactivate") {
      await deactivateUploadedTheme();
      return Response.json({ ok: true });
    }
    return Response.json({ message: "Unbekannte Aktion." }, { status: 400 });
  } catch (error: unknown) {
    const code = error instanceof Error ? error.message : "UnknownError";
    console.error("[rlt-theme] Action failed.", { action: body?.action, code });
    return Response.json({ message: MESSAGES[code] ?? "Das hat nicht geklappt. Bitte erneut versuchen." }, { status: 422 });
  }
}
