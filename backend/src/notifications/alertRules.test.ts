import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AlertKind } from '@prisma/client';
import { computeAlertChanges, type PotState } from './alertRules.js';

const HOUR = 3600_000;
const now = new Date('2026-12-29T12:00:00Z');
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR);
const upForDays = hoursAgo(72);

function changes(overrides: Partial<Omit<PotState, 'activeAlerts'>> & { active?: AlertKind[] }, startedAt = upForDays) {
  const { active = [], ...rest } = overrides;
  return computeAlertChanges(
    { name: 'Pot blanc', tankLevels: [80, 80], lastReadingAt: hoursAgo(0.2), activeAlerts: new Set(active), ...rest },
    now,
    startedAt,
  );
}

describe('tank alerts', () => {
  it('stays silent for a healthy pot', () => {
    assert.deepEqual(changes({}), []);
  });

  it('announces a low tank once', () => {
    const [change, ...others] = changes({ tankLevels: [18, 19] });
    assert.equal(change.message?.title, 'Pot blanc : réservoir bas');
    assert.deepEqual(change.raise, ['TANK_LOW']);
    assert.equal(others.length, 0);
    assert.deepEqual(changes({ tankLevels: [17, 18], active: ['TANK_LOW'] }), []);
  });

  it('ignores a single odd reading and a pot with only one reading', () => {
    assert.deepEqual(changes({ tankLevels: [0, 80] }), []);
    assert.deepEqual(changes({ tankLevels: [0] }), []);
  });

  it('sends one alert, not two, when the tank is found already empty', () => {
    const result = changes({ tankLevels: [0, 0] });
    assert.equal(result.length, 1);
    assert.equal(result[0].message?.title, 'Pot blanc : réservoir vide');
    assert.deepEqual(result[0].raise, ['TANK_EMPTY', 'TANK_LOW']);
  });

  it('still announces an empty tank after the low alert', () => {
    assert.deepEqual(changes({ tankLevels: [2, 3], active: ['TANK_LOW'] })[0].raise, ['TANK_EMPTY', 'TANK_LOW']);
  });

  it('does not re-arm while the level hovers around the threshold', () => {
    assert.deepEqual(changes({ tankLevels: [21, 22], active: ['TANK_LOW'] }), []);
  });

  it('re-arms silently after a refill', () => {
    assert.deepEqual(changes({ tankLevels: [90, 91], active: ['TANK_LOW', 'TANK_EMPTY'] }), [
      { message: null, raise: [], clear: ['TANK_EMPTY', 'TANK_LOW'] },
    ]);
  });

  it('re-arms the empty alert after a partial refill, so emptying again is announced', () => {
    assert.deepEqual(changes({ tankLevels: [15, 15], active: ['TANK_LOW', 'TANK_EMPTY'] }), [
      { message: null, raise: [], clear: ['TANK_EMPTY'] },
    ]);
  });
});

describe('silent pot alerts', () => {
  it('tolerates a few hours of failed reads', () => {
    assert.deepEqual(changes({ lastReadingAt: hoursAgo(5) }), []);
  });

  it('announces a silent pot once', () => {
    const [change] = changes({ lastReadingAt: hoursAgo(7.5) });
    assert.equal(change.message?.title, 'Pot blanc ne répond plus');
    assert.match(change.message?.message ?? '', /depuis 7 h/);
    assert.deepEqual(changes({ lastReadingAt: hoursAgo(9), active: ['OFFLINE'] }), []);
  });

  it('does not blame the pots right after a server outage', () => {
    assert.deepEqual(changes({ lastReadingAt: hoursAgo(10) }, hoursAgo(1)), []);
    assert.equal(changes({ lastReadingAt: hoursAgo(10) }, hoursAgo(3)).length, 1);
  });

  it('announces the recovery', () => {
    const [change] = changes({ active: ['OFFLINE'] });
    assert.equal(change.message?.title, 'Pot blanc répond à nouveau');
    assert.deepEqual(change.clear, ['OFFLINE']);
  });

  it('ignores a pot that was never read', () => {
    assert.deepEqual(changes({ tankLevels: [], lastReadingAt: null }), []);
  });
});
