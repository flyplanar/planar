import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batteryDrainPerHour } from './battery.ts';

const minute = 60_000;

test('batteryDrainPerHour estimates percent points over valid non-charging time', () => {
  const samples = [
    { t: 0, level: 1, charging: false },
    { t: 15 * minute, level: 0.99, charging: false },
    { t: 30 * minute, level: 0.98, charging: false },
    { t: 45 * minute, level: 0.97, charging: false },
    { t: 60 * minute, level: 0.96, charging: false },
  ];
  assert.ok(Math.abs((batteryDrainPerHour(samples) ?? 0) - 4) < 1e-9);
});

test('batteryDrainPerHour skips charging and long gaps and needs enough observations', () => {
  assert.equal(
    batteryDrainPerHour([
      { t: 0, level: 0.7, charging: false },
      { t: 20 * minute, level: 0.8, charging: true },
      { t: 40 * minute, level: 0.75, charging: false },
      { t: 2 * 60 * minute, level: 0.7, charging: false },
    ]),
    null,
  );
  assert.equal(batteryDrainPerHour([{ t: 0, level: 0.5, charging: false }]), null);
});

test('batteryDrainPerHour tolerates flat samples and ignores invalid readings', () => {
  assert.equal(
    batteryDrainPerHour([
      { t: 0, level: 0.5, charging: false },
      { t: 10 * minute, level: Number.NaN, charging: false },
      { t: 10 * minute, level: 0.5, charging: false },
      { t: 20 * minute, level: 0.5, charging: false },
    ]),
    0,
  );
});
