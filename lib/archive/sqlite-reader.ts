/**
 * Minimal read-only SQLite reader (file format 3) for importing league databases
 * in the browser – no WebAssembly, no extra package. It reads ordinary rowid
 * tables (including overflow pages); indexes and WITHOUT ROWID tables are ignored.
 * Spec: https://www.sqlite.org/fileformat2.html
 */

export type SqliteValue = number | string | null | Uint8Array;
export type SqliteRow = Record<string, SqliteValue>;

export class SqliteFormatError extends Error {}

const MAGIC = "SQLite format 3\u0000";

type Table = { name: string; rootPage: number; columns: string[]; rowidColumn: string | null };

function columnsFromSql(sql: string): { columns: string[]; rowidColumn: string | null } {
  const open = sql.indexOf("(");
  const close = sql.lastIndexOf(")");
  if (open < 0 || close <= open) return { columns: [], rowidColumn: null };
  const body = sql.slice(open + 1, close);
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = "";
  for (const char of body) {
    if (quote) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`" || char === "[") {
      quote = char === "[" ? "]" : char;
      current += char;
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current);
  const columns: string[] = [];
  let rowidColumn: string | null = null;
  for (const part of parts) {
    const text = part.trim();
    if (/^(constraint|primary|foreign|unique|check)\b/i.test(text)) continue;
    const match = /^(?:"((?:[^"]|"")+)"|`([^`]+)`|\[([^\]]+)\]|([^\s(]+))\s*([\s\S]*)$/.exec(text);
    if (!match) continue;
    const name = (match[1]?.replace(/""/g, '"') ?? match[2] ?? match[3] ?? match[4]).trim();
    columns.push(name);
    // "Id INTEGER … PRIMARY KEY" is stored as the rowid, the record holds NULL.
    if (/^integer\b/i.test(match[5]) && /\bprimary\s+key\b/i.test(match[5]) && !/\bdesc\b/i.test(match[5])) rowidColumn = name;
  }
  return { columns, rowidColumn };
}

export class SqliteDatabase {
  private readonly view: DataView;
  private readonly pageSize: number;
  private readonly usable: number;
  private readonly decoder = new TextDecoder("utf-8");
  private readonly tables = new Map<string, Table>();

  constructor(private readonly bytes: Uint8Array) {
    if (bytes.length < 100 || new TextDecoder("latin1").decode(bytes.subarray(0, 16)) !== MAGIC) {
      throw new SqliteFormatError("Das ist keine SQLite-Datenbank.");
    }
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = this.view.getUint16(16);
    this.pageSize = size === 1 ? 65536 : size;
    this.usable = this.pageSize - bytes[20];
    if (this.view.getUint32(56) !== 1) throw new SqliteFormatError("Nur UTF-8-Datenbanken werden unterstützt.");
    for (const row of this.readTree(1, ["type", "name", "tbl_name", "rootpage", "sql"], null)) {
      if (row.type !== "table" || typeof row.name !== "string" || typeof row.sql !== "string" || typeof row.rootpage !== "number") continue;
      if (/without\s+rowid/i.test(row.sql) || row.rootpage < 1) continue;
      this.tables.set(row.name.toLowerCase(), { name: row.name, rootPage: row.rootpage, ...columnsFromSql(row.sql) });
    }
  }

  tableNames(): string[] {
    return [...this.tables.values()].map((table) => table.name);
  }

  hasTable(name: string): boolean {
    return this.tables.has(name.toLowerCase());
  }

  /** All rows of a table, keyed by column name (columns added later read as NULL in old rows). */
  rows(name: string): SqliteRow[] {
    const table = this.tables.get(name.toLowerCase());
    if (!table) throw new SqliteFormatError(`Tabelle ${name} fehlt.`);
    return this.readTree(table.rootPage, table.columns, table.rowidColumn);
  }

  private pageOffset(page: number): number {
    const offset = (page - 1) * this.pageSize;
    if (page < 1 || offset >= this.bytes.length) throw new SqliteFormatError("Die Datenbank ist beschädigt (Seite fehlt).");
    return offset;
  }

  private varint(position: number): [bigint, number] {
    let value = BigInt(0);
    for (let index = 0; index < 8; index++) {
      const byte = this.bytes[position + index];
      value = (value << BigInt(7)) | BigInt(byte & 0x7f);
      if (byte < 0x80) return [value, index + 1];
    }
    return [(value << BigInt(8)) | BigInt(this.bytes[position + 8]), 9];
  }

  private readTree(rootPage: number, columns: readonly string[], rowidColumn: string | null): SqliteRow[] {
    const rows: SqliteRow[] = [];
    const stack = [rootPage];
    const seen = new Set<number>();
    while (stack.length) {
      const page = stack.pop()!;
      if (seen.has(page)) throw new SqliteFormatError("Die Datenbank ist beschädigt (Schleife).");
      seen.add(page);
      const base = this.pageOffset(page);
      const header = page === 1 ? base + 100 : base;
      const type = this.bytes[header];
      const cellCount = this.view.getUint16(header + 3);
      if (type === 0x05) {
        // Interior table page: children in order, right-most child last (stack → push reversed).
        const children: number[] = [];
        for (let index = 0; index < cellCount; index++) {
          const cell = base + this.view.getUint16(header + 12 + index * 2);
          children.push(this.view.getUint32(cell));
        }
        children.push(this.view.getUint32(header + 8));
        for (let index = children.length - 1; index >= 0; index--) stack.push(children[index]);
      } else if (type === 0x0d) {
        for (let index = 0; index < cellCount; index++) {
          const cell = base + this.view.getUint16(header + 8 + index * 2);
          rows.push(this.readLeafCell(cell, columns, rowidColumn));
        }
      } else {
        throw new SqliteFormatError("Die Datenbank ist beschädigt (unbekannte Seite).");
      }
    }
    return rows;
  }

  private payload(cell: number, size: number, headerLength: number): Uint8Array {
    const start = cell + headerLength;
    const maxLocal = this.usable - 35;
    if (size <= maxLocal) return this.bytes.subarray(start, start + size);
    const minLocal = Math.floor(((this.usable - 12) * 32) / 255) - 23;
    let local = minLocal + ((size - minLocal) % (this.usable - 4));
    if (local > maxLocal) local = minLocal;
    const out = new Uint8Array(size);
    out.set(this.bytes.subarray(start, start + local), 0);
    let written = local;
    let next = this.view.getUint32(start + local);
    let guard = 0;
    while (written < size && next) {
      if (++guard > 1_000_000) throw new SqliteFormatError("Die Datenbank ist beschädigt (Überlauf).");
      const offset = this.pageOffset(next);
      const chunk = Math.min(this.usable - 4, size - written);
      out.set(this.bytes.subarray(offset + 4, offset + 4 + chunk), written);
      written += chunk;
      next = this.view.getUint32(offset);
    }
    return out;
  }

  private readLeafCell(cell: number, columns: readonly string[], rowidColumn: string | null): SqliteRow {
    const [size, sizeLength] = this.varint(cell);
    const [rowid, rowidLength] = this.varint(cell + sizeLength);
    const record = this.payload(cell, Number(size), sizeLength + rowidLength);
    const view = new DataView(record.buffer, record.byteOffset, record.byteLength);
    const readVarint = (position: number): [number, number] => {
      let value = 0;
      for (let index = 0; index < 8; index++) {
        const byte = record[position + index];
        value = value * 128 + (byte & 0x7f);
        if (byte < 0x80) return [value, index + 1];
      }
      return [value * 256 + record[position + 8], 9];
    };
    const [headerSize, headerSizeLength] = readVarint(0);
    const types: number[] = [];
    for (let position = headerSizeLength; position < headerSize; ) {
      const [type, length] = readVarint(position);
      types.push(type);
      position += length;
    }
    const row: SqliteRow = {};
    let offset = headerSize;
    columns.forEach((column, index) => {
      const type = types[index];
      let value: SqliteValue = null;
      if (type === undefined || type === 0) value = null;
      else if (type >= 1 && type <= 6) {
        const length = [0, 1, 2, 3, 4, 6, 8][type];
        let big = BigInt(0);
        for (let byte = 0; byte < length; byte++) big = (big << BigInt(8)) | BigInt(record[offset + byte]);
        value = Number(BigInt.asIntN(length * 8, big));
        offset += length;
      } else if (type === 7) {
        value = view.getFloat64(offset);
        offset += 8;
      } else if (type === 8 || type === 9) value = type - 8;
      else if (type >= 12) {
        const length = Math.floor((type - (type % 2 ? 13 : 12)) / 2);
        const slice = record.subarray(offset, offset + length);
        value = type % 2 ? this.decoder.decode(slice) : slice;
        offset += length;
      }
      row[column] = value;
    });
    if (rowidColumn && (row[rowidColumn] === null || row[rowidColumn] === undefined)) row[rowidColumn] = Number(rowid);
    return row;
  }
}
