import { DiscordChannelPurpose } from "@/domain/enums";
import { writeSystemAudit } from "@/lib/audit/system";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { channelForPurpose, DiscordPostError, discordPostMessages, postImageToDiscord } from "@/lib/discord/post-image";
import { getGlobalTeamGraphicData } from "@/lib/graphics/global-team-graphic";
import { mediaCaption, mediaFileName, mediaItem } from "@/lib/graphics/media-package";
import { renderResultGraphicPng } from "@/lib/graphics/result-graphic-renderer";
import { getResultGraphicRenderData } from "@/lib/graphics/result-graphic-service";
import { renderRltResultGraphic } from "@/lib/rlt/frl/result-media";
import { selfOrigin } from "@/lib/http/self-origin";

export const runtime = "nodejs";
export const maxDuration = 60;

const renderErrors: Record<string, string> = {
  RESULT_GRAPHIC_UNSUPPORTED_GLYPH: "Ein Name enthält ein Zeichen, das die Grafik nicht darstellen kann.",
  RESULT_GRAPHIC_SESSION_NOT_FOUND: "Die Session ist noch nicht veröffentlicht.",
  RESULT_GRAPHIC_NOT_PUBLISHED: "Die Session ist noch nicht veröffentlicht.",
  RESULT_GRAPHIC_NO_RESULTS: "Keine Ergebnisse vorhanden.",
  RESULT_GRAPHIC_GRID_MISSING: "Für die Startaufstellung fehlen Startplätze.",
  RESULT_GRAPHIC_FASTEST_MISSING: "Keine schnellste Runde eingetragen.",
  RESULT_GRAPHIC_HIGHLIGHT_MISSING: "Die benötigten Plätze sind nicht vollständig.",
};

/** Renders ONE graphic and posts it with the bot. The panel calls this once per graphic. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  if (!hasPermission(user.roles, Permission.ManageResults)) return Response.json({ message: "Keine Berechtigung." }, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && origin !== selfOrigin(request)) return Response.json({ message: "Ungültige Anfrage." }, { status: 403 });
  const body = await request.json().catch(() => null) as { raceId?: unknown; leagueId?: unknown; type?: unknown } | null;
  const raceId = Number(body?.raceId);
  const global = body?.type === "GLOBAL_TCWM";
  const leagueId = global ? null : Number(body?.leagueId);
  const item = global ? null : mediaItem(String(body?.type ?? ""));
  if (!Number.isSafeInteger(raceId) || raceId <= 0 || (!global && (!item || !Number.isSafeInteger(leagueId) || leagueId! <= 0))) {
    return Response.json({ message: "Ungültige Grafikdaten." }, { status: 400 });
  }
  try {
    const purpose = global ? DiscordChannelPurpose.TeamStandings : item!.purpose;
    const channel = await channelForPurpose(purpose, leagueId);
    if (!channel) throw new DiscordPostError("CHANNEL_MISSING");
    let png: Buffer, fileName: string, caption: string;
    if (global) {
      const { data, state } = await getGlobalTeamGraphicData(raceId);
      if (!state.complete) {
        const open = state.leagues.filter((league) => !league.done).map((league) => league.code).join(", ");
        return Response.json({ message: `Die Gesamt-TCWM kann erst veröffentlicht werden, wenn alle Ligen fertig sind (offen: ${open}).` }, { status: 409 });
      }
      png = await renderResultGraphicPng(data);
      fileName = mediaFileName({ leagueCode: "FRL", round: data.round ?? 0, type: "GLOBAL_TCWM" });
      caption = mediaCaption({ leagueCode: "FRL", raceName: data.raceName, round: data.round ?? 0, label: "Gesamt-TCWM" });
    } else {
      const data = await getResultGraphicRenderData({ raceId, leagueId: leagueId!, type: item!.type });
      // Same picture as in the app: RLT theme where it has a layout, otherwise the app design.
      png = (await renderRltResultGraphic({ raceId, leagueId: leagueId!, type: item!.type }))?.png ?? await renderResultGraphicPng(data);
      fileName = mediaFileName({ leagueCode: data.leagueCode, round: data.round ?? 0, type: item!.type });
      caption = mediaCaption({ leagueCode: data.leagueCode, raceName: data.raceName, round: data.round ?? 0, label: item!.label });
    }
    const posted = await postImageToDiscord({ channelId: channel.channelId, content: caption, fileName, png });
    await writeSystemAudit(getPrismaClient(), {
      actorId: user.id, action: "RESULT_MEDIA_DISCORD_POSTED", entityType: "Race", entityId: raceId,
      metadata: { leagueId, type: global ? "GLOBAL_TCWM" : item!.type, channelId: channel.channelId, messageId: posted.messageId },
    });
    return Response.json({ ok: true, channelName: channel.channelName ?? null });
  } catch (error: unknown) {
    if (error instanceof DiscordPostError) return Response.json({ message: discordPostMessages[error.code] }, { status: 422 });
    const code = error instanceof Error ? error.message : "";
    console.error("[result-media] Discord post failed.", { raceId, leagueId, errorName: code || "UnknownError" });
    return Response.json({ message: renderErrors[code] ?? "Die Grafik konnte nicht gesendet werden." }, { status: 422 });
  }
}
