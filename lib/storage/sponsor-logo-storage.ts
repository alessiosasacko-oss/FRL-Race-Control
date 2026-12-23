import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";

/** Sponsor pictures live next to the team logos (same bucket) under `sponsors/<sponsorId>/`. */

export const SPONSOR_LOGO_MAX_BYTES = 8 * 1024 * 1024;
const SPONSOR_LOGO_MAX_EDGE = 900;
const ALLOWED_TYPES = ["image/png", "image/webp", "image/jpeg", "image/gif", "image/avif"];

export class SponsorLogoError extends Error {
  constructor(public readonly code: "SPONSOR_LOGO_INVALID" | "SPONSOR_LOGO_TOO_LARGE" | "SPONSOR_LOGO_STORAGE" | "SPONSOR_LOGO_UPLOAD_FAILED") {
    super(code);
    this.name = "SponsorLogoError";
  }
}

let cachedClient: SupabaseClient | undefined;

function config() {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_TEAM_LOGO_BUCKET?.trim() || "team-logos";
  if (!url || !serviceRoleKey) throw new SponsorLogoError("SPONSOR_LOGO_STORAGE");
  return { url, serviceRoleKey, bucket };
}

function client(): SupabaseClient {
  const storage = config();
  cachedClient ??= createClient(storage.url, storage.serviceRoleKey, { auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false } });
  return cachedClient;
}

/** True when the form really carries a picture (an empty file input sends a 0-byte file). */
export function hasSponsorLogo(value: FormDataEntryValue | null): value is File {
  return typeof value === "object" && value !== null && "size" in value && value.size > 0;
}

/** Cuts away empty borders and stores the picture as WebP; returns its public URL. */
export async function uploadSponsorLogo(file: File, sponsorId: number): Promise<string> {
  if (file.size > SPONSOR_LOGO_MAX_BYTES) throw new SponsorLogoError("SPONSOR_LOGO_TOO_LARGE");
  if (!ALLOWED_TYPES.includes(file.type.toLowerCase())) throw new SponsorLogoError("SPONSOR_LOGO_INVALID");
  let output: Buffer;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const source = sharp(bytes, { failOn: "error", limitInputPixels: 60_000_000, animated: false }).rotate();
    const metadata = await source.metadata();
    if (!metadata.width || !metadata.height) throw new SponsorLogoError("SPONSOR_LOGO_INVALID");
    let trimmed: Buffer;
    try {
      trimmed = await source.clone().trim({ threshold: 10 }).png().toBuffer();
    } catch {
      trimmed = await source.clone().png().toBuffer();
    }
    output = await sharp(trimmed)
      .resize({ width: SPONSOR_LOGO_MAX_EDGE, height: SPONSOR_LOGO_MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 88, alphaQuality: 100, effort: 5 })
      .toBuffer();
  } catch (error: unknown) {
    if (error instanceof SponsorLogoError) throw error;
    throw new SponsorLogoError("SPONSOR_LOGO_INVALID");
  }
  const storage = config();
  const path = `sponsors/${sponsorId}/${crypto.randomUUID()}.webp`;
  const bucket = client().storage.from(storage.bucket);
  const upload = await bucket.upload(path, output, { cacheControl: "31536000", contentType: "image/webp", upsert: false });
  if (upload.error) throw new SponsorLogoError("SPONSOR_LOGO_UPLOAD_FAILED");
  return bucket.getPublicUrl(path).data.publicUrl;
}

/** Removes an earlier picture of this sponsor (only files under its own folder). */
export async function removeSponsorLogo(logoUrl: string | null, sponsorId: number): Promise<void> {
  if (!logoUrl) return;
  try {
    const storage = config();
    const parsed = new URL(logoUrl);
    const base = `/storage/v1/object/public/${encodeURIComponent(storage.bucket)}/`;
    if (parsed.origin !== new URL(storage.url).origin || !parsed.pathname.startsWith(base)) return;
    const path = decodeURIComponent(parsed.pathname.slice(base.length));
    if (!path.startsWith(`sponsors/${sponsorId}/`) || path.includes("..")) return;
    await client().storage.from(storage.bucket).remove([path]);
  } catch {
    // An old picture that cannot be removed only costs storage.
  }
}
