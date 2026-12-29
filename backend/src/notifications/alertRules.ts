import type { AlertKind } from '@prisma/client';

// Decides which phone alerts to send for one pot. Pure on purpose: the database and the network
// live in checker.ts and ntfy.ts.

// Same "low" threshold as the dashboard badge (frontend/src/lib/format.ts, LOW_TANK_THRESHOLD).
const TANK_LOW_PERCENT = 20;
const TANK_EMPTY_PERCENT = 5;
// The level must climb this far above a threshold before the alert can fire again, so a level
// hovering around the threshold doesn't notify in a loop.
const TANK_REARM_MARGIN = 5;
// Consecutive readings that must agree, so a single odd reading never notifies.
export const TANK_READINGS_REQUIRED = 2;

// Far longer than the app's 10-minute "offline" badge: isolated failed reads are normal on real
// pots, and after several failures the poller only retries once an hour.
export const OFFLINE_AFTER_MS = 6 * 3600_000;
// After a server outage every pot looks silent. Give the poller time to reach them again first.
export const STARTUP_GRACE_MS = 2 * 3600_000;

export interface PotState {
  name: string;
  /** Latest known tank levels, newest first. */
  tankLevels: number[];
  lastReadingAt: Date | null;
  activeAlerts: ReadonlySet<AlertKind>;
}

export interface PhoneMessage {
  title: string;
  message: string;
  /** ntfy scale: 3 = default, 4 = high. */
  priority: 3 | 4;
}

export interface AlertChange {
  message: PhoneMessage | null;
  /** Alerts to remember once the message is sent. */
  raise: AlertKind[];
  clear: AlertKind[];
}

function tankChanges({ name, tankLevels, activeAlerts }: PotState): AlertChange[] {
  const levels = tankLevels.slice(0, TANK_READINGS_REQUIRED);
  if (levels.length < TANK_READINGS_REQUIRED) return [];
  const highest = Math.max(...levels);
  const lowest = Math.min(...levels);
  const current = Math.round(levels[0]);

  if (highest <= TANK_EMPTY_PERCENT) {
    if (activeAlerts.has('TANK_EMPTY')) return [];
    return [
      {
        message: {
          title: `${name} : réservoir vide`,
          message: `Il reste ${current} % d'eau. Le pot ne peut plus arroser la plante tant qu'il n'est pas rempli.`,
          priority: 4,
        },
        // Also marks "low" as announced: it would be a redundant second alert.
        raise: ['TANK_EMPTY', 'TANK_LOW'],
        clear: [],
      },
    ];
  }

  const changes: AlertChange[] = [];
  if (highest < TANK_LOW_PERCENT && !activeAlerts.has('TANK_LOW')) {
    changes.push({
      message: { title: `${name} : réservoir bas`, message: `Il reste ${current} % d'eau. Pense à le remplir.`, priority: 3 },
      raise: ['TANK_LOW'],
      clear: [],
    });
  }

  const clear: AlertKind[] = [];
  if (activeAlerts.has('TANK_EMPTY') && lowest >= TANK_EMPTY_PERCENT + TANK_REARM_MARGIN) clear.push('TANK_EMPTY');
  if (activeAlerts.has('TANK_LOW') && lowest >= TANK_LOW_PERCENT + TANK_REARM_MARGIN) clear.push('TANK_LOW');
  if (clear.length > 0) changes.push({ message: null, raise: [], clear });
  return changes;
}

function offlineChanges({ name, lastReadingAt, activeAlerts }: PotState, now: Date, startedAt: Date): AlertChange[] {
  // Never read since it was added: visible in the app already, and there is no silence to measure.
  if (!lastReadingAt) return [];
  const silentMs = now.getTime() - lastReadingAt.getTime();

  if (silentMs < OFFLINE_AFTER_MS) {
    if (!activeAlerts.has('OFFLINE')) return [];
    return [
      {
        message: { title: `${name} répond à nouveau`, message: 'Les mesures ont repris.', priority: 3 },
        raise: [],
        clear: ['OFFLINE'],
      },
    ];
  }

  if (activeAlerts.has('OFFLINE') || now.getTime() - startedAt.getTime() < STARTUP_GRACE_MS) return [];
  return [
    {
      message: {
        title: `${name} ne répond plus`,
        message: `Aucune mesure depuis ${Math.floor(silentMs / 3600_000)} h. Vérifie ses piles et le Bluetooth du serveur.`,
        priority: 4,
      },
      raise: ['OFFLINE'],
      clear: [],
    },
  ];
}

export function computeAlertChanges(pot: PotState, now: Date, startedAt: Date): AlertChange[] {
  return [...tankChanges(pot), ...offlineChanges(pot, now, startedAt)];
}
