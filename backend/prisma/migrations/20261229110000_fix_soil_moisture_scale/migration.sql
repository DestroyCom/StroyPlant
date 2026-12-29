-- Soil moisture scale fix (docs/superpowers/specs/2026-12-29-soil-moisture-scale-fix.md).
-- Between the 2026-09-02 deploy and this one, Reading.soilMoisturePercent held fa05 / 10 (a raw ADC
-- value) instead of fa09 (the calibrated %). Converts those rows with the relation measured on 5201
-- paired production readings: calibrated = 0.248 * raw - 16.3, clamped to 0-100.

-- Explicit transaction: a power cut in the middle must never leave a half-converted history.
BEGIN;

-- CreateTable
CREATE TABLE "SoilMoistureScaleBackup" (
    "readingId" INTEGER NOT NULL PRIMARY KEY,
    "originalSoilMoisturePercent" REAL NOT NULL
);

-- Only rows provably on the wrong scale: real pots (id = MAC address), after the faulty commit, and
-- either equal to their own logged raw value / 10 (polls) or with no logged raw value (live samples).
INSERT INTO "SoilMoistureScaleBackup" ("readingId", "originalSoilMoisturePercent")
SELECT r."id", r."soilMoisturePercent"
FROM "Reading" r
JOIN "Device" d ON d."id" = r."deviceId"
LEFT JOIN "RawSensorLog" l ON l."readingId" = r."id"
WHERE d."kind" = 'PARROT_POT'
  AND d."id" LIKE '__:__:__:__:__:__'
  AND r."soilMoisturePercent" IS NOT NULL
  AND r."timestamp" >= 1788303965000 -- 2026-09-01T23:06:05Z
  AND (
    ABS(l."soilMoistureRaw" - r."soilMoisturePercent" * 10) < 0.01
    OR (r."source" = 'LIVE' AND l."soilMoistureRaw" IS NULL)
  );

UPDATE "Reading"
SET "soilMoisturePercent" = MIN(100, MAX(0, ROUND("soilMoisturePercent" * 10 * 0.248 - 16.3, 1)))
WHERE "id" IN (SELECT "readingId" FROM "SoilMoistureScaleBackup");

-- RawSensorLog keeps its own copy of the calibrated value; soilMoistureRaw itself is left untouched.
UPDATE "RawSensorLog"
SET "soilMoistureCalibrated" = (SELECT r."soilMoisturePercent" FROM "Reading" r WHERE r."id" = "RawSensorLog"."readingId")
WHERE "readingId" IN (SELECT "readingId" FROM "SoilMoistureScaleBackup");

COMMIT;
