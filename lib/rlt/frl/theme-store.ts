import "server-only";

import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parseLenientJson } from "../json";
import { readZip, themeRoot } from "../unzip";

/**
 * Licensed RLT themes (e.g. Dark373's F1 2026 Theme) are uploaded by an admin and kept
 * in a private Supabase bucket – never in the public repository. The server downloads
 * the active archive once per instance and unpacks it into the temp folder.
 */
const BUCKET = process.env.SUPABASE_RLT_THEME_BUCKET?.trim() || "rlt-themes";
const META = "active.json";

export type ActiveRltTheme = {
  themeId: string;
  name: string;
  author: string;
  version: string;
  objectPath: string;
  checksum: string;
  size: number;
  uploadedAt: string;
  uploadedBy: string;
  /** Credit shown next to the graphics in the app, as agreed with the author. */
  credit: string;
};

let cached: SupabaseClient | null = null;
function storage() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error("RLT_STORAGE_NOT_CONFIGURED");
  cached ??= createClient(url, key, { auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false } });
  return cached.storage;
}

async function ensureBucket() {
  const client = storage();
  const { data } = await client.getBucket(BUCKET);
  if (data) {
    if (data.public) await client.updateBucket(BUCKET, { public: false });
    return;
  }
  const { error } = await client.createBucket(BUCKET, { public: false });
  if (error && !/exists/i.test(error.message)) throw new Error("RLT_STORAGE_BUCKET_FAILED", { cause: error });
}

/** One-time upload address for the browser; the archive goes straight to the private bucket. */
export async function createThemeUploadUrl() {
  await ensureBucket();
  const objectPath = `uploads/${new Date().toISOString().replace(/[:.]/g, "-")}.zip`;
  const { data, error } = await storage().from(BUCKET).createSignedUploadUrl(objectPath, { upsert: true });
  if (error || !data) throw new Error("RLT_UPLOAD_URL_FAILED", { cause: error });
  return { objectPath, signedUrl: data.signedUrl };
}

async function download(objectPath: string) {
  const { data, error } = await storage().from(BUCKET).download(objectPath);
  if (error || !data) throw new Error("RLT_THEME_DOWNLOAD_FAILED", { cause: error });
  return Buffer.from(await data.arrayBuffer());
}

/** Checks an uploaded archive and makes it the active theme. */
export async function activateUploadedTheme(objectPath: string, uploadedBy: string): Promise<ActiveRltTheme> {
  if (!/^uploads\/[\w-]+\.zip$/.test(objectPath)) throw new Error("RLT_THEME_INVALID_PATH");
  const archive = await download(objectPath);
  const entries = readZip(archive);
  const root = themeRoot(entries);
  if (root === null) throw new Error("RLT_THEME_NO_DESCRIPTION");
  const descriptionEntry = entries.find((entry) => entry.name === (root ? `${root}/theme_description.json` : "theme_description.json"));
  const description = parseLenientJson(descriptionEntry!.data.toString("utf8")) as Record<string, unknown>;
  if (!entries.some((entry) => entry.name.startsWith(root ? `${root}/layouts/` : "layouts/"))) throw new Error("RLT_THEME_NO_LAYOUTS");
  const author = String(description.Author ?? "");
  const name = String(description.Name ?? "RLT-Theme");
  const meta: ActiveRltTheme = {
    themeId: String(description.ThemeId ?? name),
    name, author,
    version: String(description.Version ?? ""),
    objectPath,
    checksum: createHash("sha256").update(archive).digest("hex"),
    size: archive.length,
    uploadedAt: new Date().toISOString(),
    uploadedBy,
    credit: author ? `Grafik-Theme „${name}“ von ${author}, genutzt mit Erlaubnis des Autors.` : `Grafik-Theme „${name}“.`,
  };
  const { error } = await storage().from(BUCKET).upload(META, Buffer.from(JSON.stringify(meta, null, 2)), { contentType: "application/json", upsert: true, cacheControl: "0" });
  if (error) throw new Error("RLT_THEME_SAVE_FAILED", { cause: error });
  return meta;
}

/** Back to the bundled (GPL) theme. The archive stays in the bucket. */
export async function deactivateUploadedTheme() {
  await storage().from(BUCKET).remove([META]);
}

export async function getActiveThemeMeta(): Promise<ActiveRltTheme | null> {
  try {
    const { data, error } = await storage().from(BUCKET).download(META);
    if (error || !data) return null;
    return JSON.parse(await data.text()) as ActiveRltTheme;
  } catch {
    return null;
  }
}

const unpacking = new Map<string, Promise<string>>();

/** Folder of the active uploaded theme on this server instance, or null for the bundled theme. */
export async function activeUploadedThemeDir(): Promise<{ dir: string; meta: ActiveRltTheme } | null> {
  const meta = await getActiveThemeMeta();
  if (!meta) return null;
  const base = path.join(os.tmpdir(), "frl-rlt-themes", meta.checksum.slice(0, 16));
  const pending = unpacking.get(base) ?? (async () => {
    const marker = path.join(base, ".complete");
    if (!existsSync(marker)) {
      await rm(base, { recursive: true, force: true });
      const entries = readZip(await download(meta.objectPath));
      for (const entry of entries) {
        const target = path.join(base, entry.name);
        if (!target.startsWith(base + path.sep)) throw new Error("RLT_ZIP_UNSAFE_PATH");
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, entry.data);
      }
      await writeFile(marker, meta.checksum);
    }
    const root = themeRoot(readZipIndex(base));
    return root ? path.join(base, root) : base;
  })();
  unpacking.set(base, pending);
  try {
    return { dir: await pending, meta };
  } catch (error) {
    unpacking.delete(base);
    throw error;
  }
}

/** Finds the theme root inside an unpacked folder. */
function readZipIndex(base: string) {
  const out: Array<{ name: string; data: Buffer }> = [];
  const walk = (dir: string, prefix: string, depth: number) => {
    if (depth > 3 || !existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(path.join(dir, entry.name), `${prefix}${entry.name}/`, depth + 1);
      else if (entry.name.toLowerCase() === "theme_description.json") out.push({ name: `${prefix}${entry.name}`, data: Buffer.alloc(0) });
    }
  };
  walk(base, "", 0);
  return out;
}
