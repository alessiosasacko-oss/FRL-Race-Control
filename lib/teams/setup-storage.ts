import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";

/**
 * Team setup screenshots live in a PRIVATE bucket and are only ever shown via
 * short-lived signed URLs, so a leaked link stops working after an hour.
 */
export const SETUP_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
const SIGNED_URL_SECONDS = 60 * 60;

export class TeamSetupStorageError extends Error {
  constructor(public readonly code: string, options?: ErrorOptions) {
    super(code, options);
    this.name = "TeamSetupStorageError";
  }
}

let cachedClient: SupabaseClient | undefined;
let cachedKey = "";
let bucketReady: Promise<void> | undefined;

function config() {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_TEAM_SETUP_BUCKET?.trim() || "team-setups";
  if (!url || !serviceRoleKey) {
    throw new TeamSetupStorageError("SETUP_STORAGE_NOT_CONFIGURED");
  }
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
    bucketReady = undefined;
  }
  return cachedClient;
}

/** Creates the private bucket on first use, so no manual Supabase setup is needed. */
async function ensureBucket(): Promise<void> {
  const { bucket } = config();
  bucketReady ??= (async () => {
    const existing = await client().storage.getBucket(bucket);
    if (existing.data) return;
    const created = await client().storage.createBucket(bucket, {
      public: false,
      fileSizeLimit: SETUP_IMAGE_MAX_BYTES,
      allowedMimeTypes: ["image/webp"],
    });
    if (created.error && !/already exists/i.test(created.error.message)) {
      throw new TeamSetupStorageError("SETUP_BUCKET_UNAVAILABLE", { cause: created.error });
    }
  })().catch((error: unknown) => {
    bucketReady = undefined;
    throw error;
  });
  return bucketReady;
}

function hasImageSignature(bytes: Uint8Array): boolean {
  const ascii = (start: number, end: number) =>
    new TextDecoder("ascii").decode(bytes.slice(start, end));
  const png = bytes.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value);
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const webp = bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  return png || jpeg || webp;
}

export async function uploadTeamSetupImage(organizationId: number, file: File) {
  if (file.size <= 0 || file.size > SETUP_IMAGE_MAX_BYTES) {
    throw new TeamSetupStorageError("INVALID_SETUP_IMAGE_SIZE");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length !== file.size || !hasImageSignature(bytes)) {
    throw new TeamSetupStorageError("INVALID_SETUP_IMAGE");
  }

  let output: Buffer;
  try {
    output = await sharp(bytes, { failOn: "error", limitInputPixels: 60_000_000 })
      .rotate()
      .resize({ width: 2560, height: 2560, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86, effort: 4 })
      .toBuffer();
  } catch (error: unknown) {
    throw new TeamSetupStorageError("SETUP_IMAGE_PROCESSING_FAILED", { cause: error });
  }

  await ensureBucket();
  const { bucket } = config();
  const path = `team-setups/${organizationId}/${crypto.randomUUID()}.webp`;
  const { error } = await client().storage.from(bucket).upload(path, output, {
    cacheControl: "3600",
    contentType: "image/webp",
    upsert: false,
  });
  if (error) throw new TeamSetupStorageError("SETUP_IMAGE_UPLOAD_FAILED", { cause: error });
  const [url] = await signedSetupImageUrls([path]);
  return { path, url: url ?? null };
}

export async function signedSetupImageUrls(paths: readonly string[]): Promise<Array<string | null>> {
  if (paths.length === 0) return [];
  try {
    const { bucket } = config();
    const { data, error } = await client().storage
      .from(bucket)
      .createSignedUrls([...paths], SIGNED_URL_SECONDS);
    if (error || !data) return paths.map(() => null);
    const byPath = new Map<string, string | null>(
      data.map((item: { path: string | null; signedUrl: string | null }) => [
        item.path ?? "",
        item.signedUrl ?? null,
      ]),
    );
    return paths.map((path) => byPath.get(path) ?? null);
  } catch {
    return paths.map(() => null);
  }
}

/** Best effort: a missing file must never block saving or deleting a setup. */
export async function removeSetupImages(paths: readonly string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    const { bucket } = config();
    await client().storage.from(bucket).remove([...paths]);
  } catch {
    // ignored on purpose
  }
}
