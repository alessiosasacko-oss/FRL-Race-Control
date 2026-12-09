"use server";

import { revalidatePath } from "next/cache";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { writeSystemAudit } from "@/lib/audit/system";
import { getPrismaClient } from "@/lib/db/prisma";
import { touchAppDataRevisionSafely } from "@/lib/live/revisions";
import { trackSchema } from "@/lib/tracks/schemas";
import type { TrackActionState } from "@/lib/tracks/types";

function payload(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

function errorState(message: string, fieldErrors?: Record<string, string[]>): TrackActionState {
  return { status: "error", message, fieldErrors };
}

function splitTrack(input: ReturnType<typeof trackSchema.parse>) {
  const {
    layoutAsset, layoutMimeType, desktopHeroAsset, mobileHeroAsset, heroAltText,
    primaryColor, secondaryColor, overlayStrength,
    lightBannerText, useThemeLayoutColor, layoutColor, lineWidth,
    showStartFinish, showSectors, showCornerNumbers,
    ...track
  } = input;
  return {
    track,
    visual: {
      layoutAsset: layoutAsset || null,
      layoutMimeType: layoutMimeType ?? null,
      desktopHeroAsset: desktopHeroAsset || null,
      mobileHeroAsset: mobileHeroAsset || null,
      heroAltText,
      primaryColor,
      secondaryColor,
      overlayStrength,
      lightBannerText,
      useThemeLayoutColor,
      layoutColor,
      lineWidth,
      showStartFinish,
      showSectors,
      showCornerNumbers,
    },
  };
}

async function revalidateTracks(): Promise<void> {
  revalidatePath("/admin/tracks");
  revalidatePath("/admin/races");
  revalidatePath("/calendar");
  revalidatePath("/dashboard");
  await touchAppDataRevisionSafely(getPrismaClient(), ["calendar"]);
}

export async function createTrackAction(_state: TrackActionState, formData: FormData): Promise<TrackActionState> {
  const user = await requirePermission(Permission.ManageBranding);
  const parsed = trackSchema.safeParse(payload(formData));
  if (!parsed.success) return errorState("Bitte prüfe die Streckenangaben.", parsed.error.flatten().fieldErrors as Record<string, string[]>);
  const data = splitTrack(parsed.data);
  try {
    const track = await getPrismaClient().track.create({
      data: { ...data.track, visual: { create: data.visual } },
    });
    await writeSystemAudit(getPrismaClient(), { actorId: user.id, action: "TRACK_CREATED", entityType: "Track", entityId: track.id });
  } catch {
    return errorState("Die Strecke konnte nicht gespeichert werden.");
  }
  await revalidateTracks();
  return { status: "success", message: "Strecke erstellt." };
}

export async function updateTrackAction(id: number, _state: TrackActionState, formData: FormData): Promise<TrackActionState> {
  const user = await requirePermission(Permission.ManageBranding);
  const parsed = trackSchema.safeParse(payload(formData));
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) return errorState("Bitte prüfe die Streckenangaben.");
  const data = splitTrack(parsed.data);
  try {
    await getPrismaClient().track.update({
      where: { id },
      data: { ...data.track, visual: { upsert: { create: data.visual, update: data.visual } } },
    });
    await writeSystemAudit(getPrismaClient(), { actorId: user.id, action: "TRACK_UPDATED", entityType: "Track", entityId: id });
  } catch {
    return errorState("Die Strecke konnte nicht aktualisiert werden.");
  }
  await revalidateTracks();
  return { status: "success", message: "Strecke aktualisiert." };
}

export async function deleteTrackAction(id: number): Promise<void> {
  const user = await requirePermission(Permission.ManageBranding);
  if (!Number.isInteger(id) || id <= 0) return;
  const track = await getPrismaClient().track.findUnique({ where: { id }, select: { _count: { select: { races: true } } } });
  if (!track || track._count.races > 0) return;
  await getPrismaClient().track.delete({ where: { id } });
  await writeSystemAudit(getPrismaClient(), { actorId: user.id, action: "TRACK_DELETED", entityType: "Track", entityId: id });
  await revalidateTracks();
}

export type TrackCatalogState = { status: "idle" | "success" | "error"; message: string };

/** Admin → Strecken: creates the FRL track package and completes matching tracks (never deletes, keeps entered values). */
export async function applyTrackCatalogAction(_state: TrackCatalogState, _formData: FormData): Promise<TrackCatalogState> {
  const user = await requirePermission(Permission.ManageBranding);
  const { planTrackCatalog, catalogNotes, halfDistanceLaps } = await import("@/lib/tracks/catalog");
  const prisma = getPrismaClient();
  const existing = await prisma.track.findMany({
    select: { id: true, name: true, countryCode: true, lengthKm: true, lapCount: true, smStraightModeZones: true, longestStraightM: true, poleSide: true, pitLaneLossSeconds: true, notes: true, visual: { select: { primaryColor: true, secondaryColor: true } } },
  });
  const plan = planTrackCatalog(existing);
  let created = 0;
  let updated = 0;
  const failed: string[] = [];
  for (const item of plan) {
    const entry = item.catalog;
    try {
      if (item.kind === "create") {
        await prisma.track.create({
          data: {
            name: entry.name, countryCode: entry.countryCode, lengthKm: entry.lengthKm, lapCount: halfDistanceLaps(entry), smStraightModeZones: entry.smZones, longestStraightM: entry.longestStraightM, poleSide: entry.poleSide, pitLaneLossSeconds: entry.pitLossS, sectorCount: 3, notes: catalogNotes(entry), active: true,
            visual: { create: { primaryColor: entry.primaryColor, secondaryColor: entry.secondaryColor } },
          },
        });
        created++;
      } else if (item.kind === "update") {
        const track = item.existing;
        await prisma.track.update({
          where: { id: track.id },
          data: {
            ...(item.rename ? { name: entry.name } : {}),
            ...(track.lengthKm == null ? { lengthKm: entry.lengthKm } : {}),
            ...(item.fill.includes("Runden 50 %") ? { lapCount: halfDistanceLaps(entry) } : {}),
            ...(item.fill.includes("SM-Zonen") ? { smStraightModeZones: entry.smZones } : {}),
            ...(item.fill.includes("Längste Gerade") ? { longestStraightM: entry.longestStraightM } : {}),
            ...(item.fill.includes("Pole-Seite") ? { poleSide: entry.poleSide } : {}),
            ...(item.fill.includes("Pitlane-Verlust") ? { pitLaneLossSeconds: entry.pitLossS } : {}),
            ...(item.fill.includes("Infos") ? { notes: catalogNotes(entry) } : {}),
          },
        });
        if (item.fill.includes("Farben")) {
          await prisma.trackVisual.upsert({
            where: { trackId: track.id },
            create: { trackId: track.id, primaryColor: entry.primaryColor, secondaryColor: entry.secondaryColor },
            update: { primaryColor: entry.primaryColor, secondaryColor: entry.secondaryColor },
          });
        }
        updated++;
      }
    } catch {
      failed.push(entry.name);
    }
  }
  await writeSystemAudit(prisma, { actorId: user.id, action: "TRACK_CATALOG_APPLIED", entityType: "Track", entityId: null, metadata: { created, updated, failed } });
  await revalidateTracks();
  if (failed.length) return { status: "error", message: `${created} angelegt, ${updated} ergänzt. Nicht möglich: ${failed.join(", ")}.` };
  return { status: "success", message: created || updated ? `${created} Strecken angelegt, ${updated} ergänzt.` : "Alle Strecken sind schon vollständig." };
}
