# Soil moisture scale fix: `fa09`, not `fa05 / 10` (2026-12-29)

Supersedes the soil-moisture half of `2026-09-02-parrot-fa07-led-state-not-moisture.md`. That
document's other conclusions (`fa07` is an LED state, temperature is `fa0a`) still hold.

## What was wrong

Since 2026-09-02, `Reading.soilMoisturePercent` was `fa05 / 10`, on the assumption that `fa05` was a
percentage times 10. It is the raw 11-bit ADC value of the probe (`PARROT_OFFICIAL_BLE_SPEC.md`:
`raw × 3.3 / 2047` volts). The decompiled name `UUID_LIVE_SOIL_PERCENT_VWC` is misleading, and a raw
304 reading as a "plausible 30.4 %" hid the mistake. The calibrated value is `fa09`
(`UUID_LIVE_VMC_VALUE`, float32 LE), one of the three characteristics the official app subscribes to.

## Evidence

From 2026-07-31 to 2026-09-01 `fa09` was stored under the wrong name (`airTempCalibrated`) next to raw
`fa05`, which gives 5201 paired production readings on the two pots with a plant at the time:

| Pot | Pairs | Raw range | Slope | Intercept | Correlation |
|---|---|---|---|---|---|
| white | 2355 | 153–226 | 0.2485 | −16.52 | 0.99994 |
| brick | 2846 | 191–314 | 0.2476 | −16.01 | 0.99993 |

Hence `calibrated = 0.248 × fa05 − 16.3`. Independent check: the pots raise their own "dry soil" flag at
raw 193 and 195, i.e. 31.8 % and 31.9 %, which is the 32 % threshold configured on them.

**Not verified on the third pot (8733)**: its 136 paired readings were all taken with the probe in the
air (`fa09` = 0). Its converted history assumes it behaves like the other two. New readings do not
depend on the formula, since they come straight from `fa09`.

## Consequences of the bug

Displayed values were too low (19.5 % for a real 32 %), so healthy pots were judged too dry and the
scheduler watered 8733 seven times in October and November at about 63 % estimated moisture.

## Fix

- `node-ble` (polls and live mode) and `noble-bridge` read `fa09`. `fa05` stays in `RawSensorLog` only.
- Migration `20261229110000_fix_soil_moisture_scale` converts the existing history once, at the first
  start after the deploy, in a single transaction. It rewrites `Reading.soilMoisturePercent` and
  `RawSensorLog.soilMoistureCalibrated` for Parrot Pot rows since 2026-09-01T23:06Z whose value is
  exactly raw / 10, plus live samples (no raw value logged). Everything else is left alone, including
  `soilMoistureRaw`.
- Originals are kept in `SoilMoistureScaleBackup`; `backend/prisma/rollback-soil-moisture-scale.sql`
  restores them (by hand, container stopped).

## Left out

Parrot Pot `temperatureC` rows from before 2026-09-02 actually hold `fa09`, i.e. moisture. Not touched.
Not tested on real hardware: after the deploy, compare the displayed moisture with the official app.
