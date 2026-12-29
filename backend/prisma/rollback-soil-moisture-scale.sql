-- Undoes 20261229110000_fix_soil_moisture_scale. Run by hand, never automatically, with the
-- stroyplant container stopped. Readings taken after the fix (never in the backup) are untouched.
BEGIN;
UPDATE "Reading"
SET "soilMoisturePercent" = (SELECT b."originalSoilMoisturePercent" FROM "SoilMoistureScaleBackup" b WHERE b."readingId" = "Reading"."id")
WHERE "id" IN (SELECT "readingId" FROM "SoilMoistureScaleBackup");
UPDATE "RawSensorLog"
SET "soilMoistureCalibrated" = (SELECT b."originalSoilMoisturePercent" FROM "SoilMoistureScaleBackup" b WHERE b."readingId" = "RawSensorLog"."readingId")
WHERE "readingId" IN (SELECT "readingId" FROM "SoilMoistureScaleBackup");
COMMIT;
