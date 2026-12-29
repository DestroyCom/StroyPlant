import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

// Runs the real SQL files: this migration rewrites real sensor history, so both the row selection
// and the rollback are checked against the actual schema.
const PRISMA_DIR = new URL('../../prisma/', import.meta.url);
const FIX = '20261229110000_fix_soil_moisture_scale';
const migrationSql = (name: string) => readFileSync(new URL(`migrations/${name}/migration.sql`, PRISMA_DIR), 'utf8');

const POT = 'AA:BB:CC:DD:EE:01';
const AFTER = Date.parse('2026-10-15T12:00:00Z');
const BEFORE = Date.parse('2026-08-15T12:00:00Z');

function seededDb() {
  const db = new DatabaseSync(':memory:');
  for (const name of readdirSync(new URL('migrations/', PRISMA_DIR)).sort()) {
    if (/^\d/.test(name) && name < FIX) db.exec(migrationSql(name));
  }
  db.exec(`INSERT INTO "Device" ("id", "kind", "name", "lastSeenAt") VALUES
    ('${POT}', 'PARROT_POT', 'pot', ${AFTER}),
    ('MOCK-POT-NORMAL', 'PARROT_POT', 'mock', ${AFTER}),
    ('AA:BB:CC:DD:EE:02', 'XIAOMI_LYWSD03MMC', 'xiaomi', ${AFTER})`);
  const add = (id: number, device: string, source: string, at: number, moisture: number | null, raw?: number | null) => {
    db.prepare(`INSERT INTO "Reading" ("id", "deviceId", "source", "timestamp", "soilMoisturePercent") VALUES (?, ?, ?, ?, ?)`).run(
      id,
      device,
      source,
      at,
      moisture,
    );
    if (raw !== undefined) {
      db.prepare(`INSERT INTO "RawSensorLog" ("readingId", "soilMoistureRaw", "soilMoistureCalibrated") VALUES (?, ?, ?)`).run(
        id,
        raw,
        moisture,
      );
    }
  };
  add(1, POT, 'POLL', AFTER, 19.5, 195); // wrong scale -> 32.1
  add(2, POT, 'LIVE', AFTER, 21.2, null); // live sample, no raw logged -> 36.3
  add(3, POT, 'LIVE', AFTER, 31.7); // live sample, no raw log row at all -> 62.3
  add(4, POT, 'POLL', AFTER, 5.5, 55); // probe in the air -> clamped to 0
  add(5, POT, 'POLL', AFTER, 100, 1000); // clamped to 100
  add(6, POT, 'POLL', BEFORE, 20, 200); // before the faulty commit
  add(7, POT, 'POLL', AFTER, 45, 247); // already on the right scale
  add(8, POT, 'POLL', AFTER, null, null); // nothing read
  add(9, 'MOCK-POT-NORMAL', 'LIVE', AFTER, 40);
  add(10, 'AA:BB:CC:DD:EE:02', 'POLL', AFTER, null);
  return db;
}

const moistures = (db: DatabaseSync) =>
  db
    .prepare(`SELECT "soilMoisturePercent" AS v FROM "Reading" ORDER BY "id"`)
    .all()
    .map((row) => row.v);
const logs = (db: DatabaseSync) =>
  db
    .prepare(`SELECT "soilMoistureRaw" AS raw, "soilMoistureCalibrated" AS cal FROM "RawSensorLog" ORDER BY "readingId"`)
    .all()
    .map((r) => [r.raw, r.cal]);

test('converts only the readings stored on the wrong soil moisture scale', () => {
  const db = seededDb();
  db.exec(migrationSql(FIX));
  assert.deepEqual(moistures(db), [32.1, 36.3, 62.3, 0, 100, 20, 45, null, 40, null]);
  assert.deepEqual(logs(db), [
    [195, 32.1],
    [null, 36.3],
    [55, 0],
    [1000, 100],
    [200, 20],
    [247, 45],
    [null, null],
  ]);
});

test('the rollback script restores every original value exactly', () => {
  const db = seededDb();
  const before = { moistures: moistures(db), logs: logs(db) };
  db.exec(migrationSql(FIX));
  db.exec(readFileSync(new URL('rollback-soil-moisture-scale.sql', PRISMA_DIR), 'utf8'));
  assert.deepEqual({ moistures: moistures(db), logs: logs(db) }, before);
});
