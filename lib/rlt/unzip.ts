import { inflateRawSync } from "node:zlib";

export type ZipEntry = { name: string; data: Buffer };

const MAX_FILES = 5_000;
const MAX_TOTAL = 400 * 1024 * 1024;

/**
 * Reads a ZIP archive (stored or deflated entries) via its central directory.
 * Paths are normalised; entries that would leave the target folder are refused.
 */
export function readZip(archive: Buffer): ZipEntry[] {
  let end = -1;
  for (let offset = archive.length - 22; offset >= Math.max(0, archive.length - 65_557); offset--) {
    if (archive.readUInt32LE(offset) === 0x06054b50) { end = offset; break; }
  }
  if (end < 0) throw new Error("RLT_ZIP_INVALID");
  const count = archive.readUInt16LE(end + 10);
  let pointer = archive.readUInt32LE(end + 16);
  if (count > MAX_FILES) throw new Error("RLT_ZIP_TOO_MANY_FILES");
  const entries: ZipEntry[] = [];
  let total = 0;
  for (let index = 0; index < count; index++) {
    if (archive.readUInt32LE(pointer) !== 0x02014b50) throw new Error("RLT_ZIP_INVALID");
    const flags = archive.readUInt16LE(pointer + 8);
    const method = archive.readUInt16LE(pointer + 10);
    const compressedSize = archive.readUInt32LE(pointer + 20);
    const size = archive.readUInt32LE(pointer + 24);
    const nameLength = archive.readUInt16LE(pointer + 28);
    const extraLength = archive.readUInt16LE(pointer + 30);
    const commentLength = archive.readUInt16LE(pointer + 32);
    const localOffset = archive.readUInt32LE(pointer + 42);
    const rawName = archive.subarray(pointer + 46, pointer + 46 + nameLength);
    const name = (flags & 0x800 ? rawName.toString("utf8") : rawName.toString("latin1")).replace(/\\/g, "/");
    pointer += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith("/")) continue;
    const parts = name.split("/").filter((part) => part && part !== ".");
    if (!parts.length || parts.some((part) => part === "..") || name.startsWith("/") || /^[a-z]:/i.test(name)) throw new Error("RLT_ZIP_UNSAFE_PATH");
    if (parts[0] === "__MACOSX" || parts[parts.length - 1] === ".DS_Store") continue;
    total += size;
    if (total > MAX_TOTAL) throw new Error("RLT_ZIP_TOO_LARGE");
    if (archive.readUInt32LE(localOffset) !== 0x04034b50) throw new Error("RLT_ZIP_INVALID");
    const dataStart = localOffset + 30 + archive.readUInt16LE(localOffset + 26) + archive.readUInt16LE(localOffset + 28);
    const raw = archive.subarray(dataStart, dataStart + compressedSize);
    let data: Buffer;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = inflateRawSync(raw, { maxOutputLength: Math.max(1, size) });
    else throw new Error("RLT_ZIP_UNSUPPORTED");
    entries.push({ name: parts.join("/"), data });
  }
  return entries;
}

/** Folder inside the archive that holds `theme_description.json` ("" when it is at the top). */
export function themeRoot(entries: ZipEntry[]): string | null {
  const description = entries
    .map((entry) => entry.name)
    .filter((name) => name.split("/").pop()?.toLowerCase() === "theme_description.json")
    .sort((a, b) => a.split("/").length - b.split("/").length)[0];
  if (description === undefined) return null;
  const parts = description.split("/");
  return parts.slice(0, -1).join("/");
}
