import { prisma } from '../db/client.js';
import { log } from '../logger.js';
import { type AlertChange, computeAlertChanges, TANK_READINGS_REQUIRED } from './alertRules.js';
import { type NtfyTarget, sendNtfy } from './ntfy.js';
import { getNtfyTarget } from './settings.js';

const CHECK_INTERVAL_MS = 5 * 60_000;

async function applyChange(deviceId: string, { message, raise, clear }: AlertChange, target: NtfyTarget): Promise<void> {
  // Send first, remember second: if the send throws, nothing is recorded and the next check retries.
  if (message) {
    await sendNtfy(target, message);
    log({ direction: 'INFO', label: `Phone alert sent: ${message.title}`, deviceId, result: 'OK' });
  }
  await prisma.$transaction([
    prisma.activeAlert.deleteMany({ where: { deviceId, kind: { in: clear } } }),
    ...raise.map((kind) =>
      prisma.activeAlert.upsert({ where: { deviceId_kind: { deviceId, kind } }, create: { deviceId, kind }, update: {} }),
    ),
  ]);
}

export async function checkAlerts(startedAt: Date, now = new Date()): Promise<void> {
  const target = await getNtfyTarget();
  if (!target) return;

  const pots = await prisma.device.findMany({ where: { kind: 'PARROT_POT', name: { not: null } }, include: { activeAlerts: true } });
  for (const pot of pots) {
    try {
      const [lastReading, tankReadings] = await Promise.all([
        // A reading rather than Device.lastSeenAt: a pot can still be advertising while every read fails.
        prisma.reading.findFirst({ where: { deviceId: pot.id }, orderBy: { timestamp: 'desc' }, select: { timestamp: true } }),
        prisma.reading.findMany({
          where: { deviceId: pot.id, waterTankLevelPercent: { not: null } },
          orderBy: { timestamp: 'desc' },
          take: TANK_READINGS_REQUIRED,
          select: { waterTankLevelPercent: true },
        }),
      ]);
      const state = {
        name: pot.name ?? pot.id,
        tankLevels: tankReadings.flatMap(({ waterTankLevelPercent }) => waterTankLevelPercent ?? []),
        lastReadingAt: lastReading?.timestamp ?? null,
        activeAlerts: new Set(pot.activeAlerts.map(({ kind }) => kind)),
      };
      for (const change of computeAlertChanges(state, now, startedAt)) await applyChange(pot.id, change, target);
    } catch (error) {
      log({
        direction: 'INFO',
        label: 'Phone alert check failed, will retry at the next check',
        deviceId: pot.id,
        result: 'ERROR',
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

export function startAlertChecker(intervalMs = CHECK_INTERVAL_MS): void {
  const startedAt = new Date();
  setInterval(() => {
    checkAlerts(startedAt).catch((error) => {
      log({
        direction: 'INFO',
        label: 'Phone alert check failed',
        result: 'ERROR',
        detail: error instanceof Error ? error.message : String(error),
      });
    });
  }, intervalMs);
}
