import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import {
  TEAM_LOGO_MAX_EDGE,
  TEAM_LOGO_THUMB_EDGE,
  TeamLogoImageError,
  validateTeamLogoFile,
} from "./team-logo-image";

export class TeamLogoStorageError extends Error {
  constructor(public readonly code: string, options?: ErrorOptions) {
    super(code, options);
    this.name = "TeamLogoStorageError";
  }
}

let cachedClient: SupabaseClient | undefined;
let cachedKey = "";

function config() {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_TEAM_LOGO_BUCKET?.trim() || "team-logos";
  if (!url || !serviceRoleKey) throw new TeamLogoStorageError("TEAM_LOGO_STORAGE_NOT_CONFIGURED");
  return { url, serviceRoleKey, bucket };
}

function client(): SupabaseClient {
  const storage = config();
  const key = `${storage.url}:${storage.serviceRoleKey}`;
  if (!cachedClient || cachedKey !== key) {
    cachedClient = createClient(storage.url, storage.serviceRoleKey, {
      auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
    });
    cachedKey = key;
  }
  return cachedClient;
}

async function processLogo(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  validateTeamLogoFile(file.name, file.type, file.size, bytes);
  try {
    const source = sharp(bytes, { failOn: "error", limitInputPixels: 40_000_000 }).rotate();
    const metadata = await source.metadata();
    if (!metadata.width || !metadata.height || metadata.width > 10_000 || metadata.height > 10_000) {
      throw new TeamLogoImageError("INVALID_TEAM_LOGO_DIMENSIONS");
    }
    const original = await source
      .clone()
      .resize({ width: TEAM_LOGO_MAX_EDGE, height: TEAM_LOGO_MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 88, alphaQuality: 100, effort: 5 })
      .toBuffer();
    const thumbnail = await source
      .clone()
      .resize({ width: TEAM_LOGO_THUMB_EDGE, height: TEAM_LOGO_THUMB_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84, alphaQuality: 100, effort: 5 })
      .toBuffer();
    return { original, thumbnail };
  } catch (error: unknown) {
    if (error instanceof TeamLogoImageError) throw error;
    throw new TeamLogoImageError("TEAM_LOGO_PROCESSING_FAILED");
  }
}

export async function uploadTeamLogo(file: File, organizationId: number) {
  const { original, thumbnail } = await processLogo(file);
  const storage = config();
  const uuid = crypto.randomUUID();
  const storagePath = `${organizationId}/${uuid}.webp`;
  const thumbnailPath = `${organizationId}/${uuid}-thumb.webp`;
  const bucket = client().storage.from(storage.bucket);

  const originalUpload = await bucket.upload(storagePath, original, {
    cacheControl: "31536000",
    contentType: "image/webp",
    upsert: false,
  });
  if (originalUpload.error) throw new TeamLogoStorageError("TEAM_LOGO_UPLOAD_FAILED", { cause: originalUpload.error });

  const thumbnailUpload = await bucket.upload(thumbnailPath, thumbnail, {
    cacheControl: "31536000",
    contentType: "image/webp",
    upsert: false,
  });
  if (thumbnailUpload.error) {
    await bucket.remove([storagePath]);
    throw new TeamLogoStorageError("TEAM_LOGO_UPLOAD_FAILED", { cause: thumbnailUpload.error });
  }

  return {
    logoUrl: bucket.getPublicUrl(storagePath).data.publicUrl,
    storagePath,
    thumbnailPath,
  };
}

export function ownedTeamLogoPaths(logoUrl: string | null, organizationId: number): string[] {
  if (!logoUrl) return [];
  const storage = config();
  try {
    const parsed = new URL(logoUrl);
    const expectedOrigin = new URL(storage.url).origin;
    const prefix = `/storage/v1/object/public/${encodeURIComponent(storage.bucket)}/${organizationId}/`;
    if (parsed.origin !== expectedOrigin || !parsed.pathname.startsWith(prefix)) return [];
    const path = decodeURIComponent(parsed.pathname.slice(`/storage/v1/object/public/${encodeURIComponent(storage.bucket)}/`.length));
    if (!path.startsWith(`${organizationId}/`) || !path.endsWith(".webp") || path.includes("..")) return [];
    return [path, path.replace(/\.webp$/, "-thumb.webp")];
  } catch {
    return [];
  }
}

export async function removeTeamLogoFiles(paths: readonly string[]): Promise<void> {
  const unique = [...new Set(paths)];
  if (unique.length === 0) return;
  const { error } = await client().storage.from(config().bucket).remove(unique);
  if (error) throw new TeamLogoStorageError("TEAM_LOGO_REMOVE_FAILED", { cause: error });
}

/** Bounding box of the clearly visible pixels (alpha above ~15 %), or null when nothing to cut. */
async function opaqueBox(image: sharp.Sharp): Promise<{ left: number; top: number; width: number; height: number } | null> {
  const { data, info } = await image.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * channels + channels - 1] > 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const pad = 2;
  const left = Math.max(0, minX - pad), top = Math.max(0, minY - pad);
  const box = { left, top, width: Math.min(width, maxX + pad + 1) - left, height: Math.min(height, maxY + pad + 1) - top };
  return box.width === width && box.height === height ? null : box;
}

/** Longest edge of a team car picture and of its card-sized copy. */
const TEAM_CAR_MAX_EDGE = 1600;
const TEAM_CAR_THUMB_EDGE = 720;

/**
 * Stores a car picture (from the Discord car channel) next to the team logo:
 * `<organizationId>/car-<uuid>.webp` plus a `-thumb` copy for cards.
 */
export async function uploadTeamCarImage(bytes: Uint8Array, organizationId: number): Promise<string> {
  let original: Buffer;
  let thumbnail: Buffer;
  try {
    const raw = sharp(bytes, { failOn: "error", limitInputPixels: 60_000_000 }).rotate();
    const metadata = await raw.metadata();
    if (!metadata.width || !metadata.height || metadata.width > 12_000 || metadata.height > 12_000) {
      throw new TeamLogoImageError("INVALID_TEAM_CAR_DIMENSIONS");
    }
    // Cut away empty borders, so the car fills its card. With transparency the
    // box is found from the alpha channel (faint shadows and glows don't count),
    // otherwise sharp trims the plain background colour.
    let source = raw;
    try {
      const box = metadata.hasAlpha ? await opaqueBox(raw) : null;
      const trimmed = box
        ? await raw.clone().extract(box).png().toBuffer()
        : await raw.clone().trim({ threshold: 12 }).png().toBuffer();
      source = sharp(trimmed);
    } catch {
      source = raw;
    }
    original = await source.clone()
      .resize({ width: TEAM_CAR_MAX_EDGE, height: TEAM_CAR_MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86, alphaQuality: 100, effort: 5 })
      .toBuffer();
    thumbnail = await source.clone()
      .resize({ width: TEAM_CAR_THUMB_EDGE, height: TEAM_CAR_THUMB_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82, alphaQuality: 100, effort: 5 })
      .toBuffer();
  } catch (error: unknown) {
    if (error instanceof TeamLogoImageError) throw error;
    throw new TeamLogoImageError("TEAM_CAR_PROCESSING_FAILED");
  }
  const storage = config();
  const uuid = crypto.randomUUID();
  const storagePath = `${organizationId}/car-${uuid}.webp`;
  const thumbnailPath = `${organizationId}/car-${uuid}-thumb.webp`;
  const bucket = client().storage.from(storage.bucket);
  const upload = await bucket.upload(storagePath, original, { cacheControl: "31536000", contentType: "image/webp", upsert: false });
  if (upload.error) throw new TeamLogoStorageError("TEAM_CAR_UPLOAD_FAILED", { cause: upload.error });
  const thumbUpload = await bucket.upload(thumbnailPath, thumbnail, { cacheControl: "31536000", contentType: "image/webp", upsert: false });
  if (thumbUpload.error) {
    await bucket.remove([storagePath]);
    throw new TeamLogoStorageError("TEAM_CAR_UPLOAD_FAILED", { cause: thumbUpload.error });
  }
  return bucket.getPublicUrl(storagePath).data.publicUrl;
}
