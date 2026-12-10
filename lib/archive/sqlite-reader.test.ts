import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { SqliteDatabase, SqliteFormatError } from "./sqlite-reader";

// node:sqlite builds real files to read back (Node ≥ 22; the app itself does not need it).
const require = createRequire(import.meta.url);
type Db = { exec(sql: string): void; prepare(sql: string): { run(...values: unknown[]): void }; close(): void };
let DatabaseSync: (new (file: string) => Db) | null = null;
try {
  DatabaseSync = (require("node:sqlite") as { DatabaseSync: new (file: string) => Db }).DatabaseSync;
} catch {
  DatabaseSync = null;
}

function build(setup: (db: Db) => void): Uint8Array {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sqlite-reader-")), "test.db");
  const db = new DatabaseSync!(file);
  setup(db);
  db.close();
  return new Uint8Array(fs.readFileSync(file));
}

test("reads rows, types, rowid aliases, overflow pages and later added columns", { skip: !DatabaseSync }, () => {
  const long = "Ü".repeat(6000);
  const bytes = build((db) => {
    db.exec(`CREATE TABLE "Drivers" ("Id" INTEGER NOT NULL CONSTRAINT "PK_Drivers" PRIMARY KEY AUTOINCREMENT, "Name" TEXT NULL, "Points" REAL NOT NULL, "Big" INTEGER NOT NULL, "Blob" BLOB NULL)`);
    const insert = db.prepare(`INSERT INTO "Drivers" ("Name", "Points", "Big", "Blob") VALUES (?, ?, ?, ?)`);
    for (let index = 0; index < 600; index++) insert.run(`Fahrer ${index}`, index / 4, -index * 1_000_003, null);
    insert.run(long, 12.5, -9_007_199_254_740, new Uint8Array([1, 2, 3]));
    db.exec(`ALTER TABLE "Drivers" ADD "Team" TEXT NULL`);
    db.exec(`UPDATE "Drivers" SET "Team" = 'Ferrari' WHERE "Id" = 2`);
  });
  const reader = new SqliteDatabase(bytes);
  assert.ok(reader.hasTable("drivers"));
  const rows = reader.rows("Drivers");
  assert.equal(rows.length, 601);
  assert.deepEqual({ ...rows[1], Blob: null }, { Id: 2, Name: "Fahrer 1", Points: 0.25, Big: -1_000_003, Blob: null, Team: "Ferrari" });
  assert.equal(rows[0].Team, null);
  const last = rows[600];
  assert.equal(last.Name, long);
  assert.equal(last.Points, 12.5);
  assert.equal(last.Big, -9_007_199_254_740);
  assert.deepEqual([...(last.Blob as Uint8Array)], [1, 2, 3]);
});

test("rejects files that are not SQLite", () => {
  assert.throws(() => new SqliteDatabase(new TextEncoder().encode("hello world".repeat(20))), SqliteFormatError);
});
