import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  destinationPoint,
  distanceM,
  initialBearingDeg,
} from '@planar/shared';
import { deadReckon } from './dead-reckoning.ts';
import { filterFixes, initialFilter } from './kalman.ts';
import { annotatePhases, initialPhaseState } from './phases.ts';
import { poisNearRoute, type PoiFeature } from './poi.ts';
import { routeProgress, estimateArrival } from './route.ts';
import { initialSamplingState, SAMPLING, SLOWDOWN_AFTER_MS, stepSampling } from './sampling.ts';
import {
  datelineFixture,
  FIXTURE_EPOCH_MS,
  flightTrace,
  longHaulFixture,
  polarFixture,
  turnFixture,
  turningTrace,
} from './fixtures/scenarios.ts';

const sequence = (phases: readonly string[], minRun = 10): string[] => {
  const runs: Array<{ phase: string; count: number }> = [];
  for (const phase of phases) {
    const last = runs[runs.length - 1];
    if (last?.phase === phase) last.count++;
    else runs.push({ phase, count: 1 });
  }
  return runs.filter((run) => run.count >= minRun).map((run) => run.phase);
};

test('long-haul fixture runs the filtered tracking pipeline through every flight phase', () => {
  const truth = flightTrace(longHaulFixture, { everyS: 5 });
  const filtered = filterFixes(initialFilter(), truth);
  // The simulator has no runway/taxiway geometry, so its fixed-location taxi samples are not
  // suitable Kalman measurements. The filter must reject only this small stationary tail and
  // recover before the track ends.
  assert.ok(filtered.rejected < truth.length * 0.01, `rejected ${filtered.rejected} of ${truth.length}`);
  assert.ok(filtered.accepted.length > truth.length * 0.99);

  const annotated = annotatePhases(initialPhaseState(), filtered.accepted).points;
  assert.deepEqual(
    sequence(annotated.map((point) => point.phase), 5),
    ['taxi', 'takeoff', 'climb', 'cruise', 'descent', 'approach', 'landing', 'taxi'],
  );

  let sampling = initialSamplingState();
  const samplingStates = annotated.map((point) => {
    sampling = stepSampling(sampling, [point]);
    return sampling;
  });
  const profiles = samplingStates.map((state) => state.profile);
  assert.ok(profiles.includes('cruise'), 'long level cruise eventually uses sparse sampling');
  assert.equal(profiles.at(-1), 'dynamic', 'taxi-in keeps full-rate sampling');

  const takeoffIndex = annotated.findIndex((point) => point.phase === 'takeoff');
  const cruiseIndex = profiles.findIndex((profile, index) => profile === 'cruise' && (index === 0 || profiles[index - 1] !== 'cruise'));
  const descentIndex = annotated.findIndex((point) => point.phase === 'descent');
  assert.ok(takeoffIndex >= 0 && descentIndex >= 0 && cruiseIndex >= 0);
  assert.equal(samplingStates[takeoffIndex]!.profile, 'dynamic');
  assert.deepEqual(SAMPLING.dynamic, { accuracy: 'navigation', distanceIntervalM: 0, timeIntervalMs: 1_000 });
  const cruiseState = samplingStates[cruiseIndex]!;
  const cruisePoint = annotated[cruiseIndex]!;
  assert.equal(cruisePoint.phase, 'cruise');
  assert.ok(cruiseState.candidateSince !== null);
  const calmForMs = cruisePoint.t - cruiseState.candidateSince;
  assert.ok(calmForMs >= SLOWDOWN_AFTER_MS && calmForMs < SLOWDOWN_AFTER_MS + 5_000, `cruise slowdown after ${calmForMs} ms`);
  assert.deepEqual(SAMPLING.cruise, { accuracy: 'best', distanceIntervalM: 1_000, timeIntervalMs: 4_000 });
  assert.equal(samplingStates[descentIndex]!.profile, 'dynamic', 'descent restores full-rate sampling immediately');

  const cruiseFix = annotated.find((point) => {
    if (point.phase !== 'cruise') return false;
    const fraction = routeProgress(longHaulFixture.departure, longHaulFixture.arrival, point).fraction;
    return fraction >= 0.495 && fraction <= 0.505;
  })!;
  const cruiseProgress = routeProgress(longHaulFixture.departure, longHaulFixture.arrival, cruiseFix);
  assert.ok(cruiseProgress.fraction > 0.495 && cruiseProgress.fraction < 0.505);
  assert.ok(Math.abs(cruiseProgress.toGoM - cruiseProgress.totalM / 2) < 70_000, `remaining ${cruiseProgress.toGoM}`);
  const eta = estimateArrival(cruiseFix.t, cruiseProgress.toGoM, cruiseFix.groundSpeedMps);
  assert.ok(eta !== null && eta > cruiseFix.t, 'mid-cruise ETA is in the future');
  assert.ok(Math.abs(eta - truth.at(-1)!.t) < 180_000, `ETA differs from simulated arrival by ${Math.round((eta - truth.at(-1)!.t) / 1000)} s`);

  const approachFix = [...annotated].reverse().find((point) => point.phase === 'approach')!;
  const approachProgress = routeProgress(longHaulFixture.departure, longHaulFixture.arrival, approachFix);
  assert.ok(approachProgress.toGoM < cruiseProgress.toGoM && approachProgress.toGoM < 10_000);
  const approachEta = estimateArrival(approachFix.t, approachProgress.toGoM, approachFix.groundSpeedMps);
  assert.ok(approachEta !== null && approachEta > approachFix.t, 'final approach still has a future ETA');
  assert.equal(estimateArrival(annotated.at(-1)!.t, approachProgress.toGoM, annotated.at(-1)!.groundSpeedMps), null, 'taxi speed has no ETA');
});

test('GNSS loss in cruise yields a bounded dead-reckoned position and accepts recovery', () => {
  const trace = flightTrace(longHaulFixture, { fromS: 3_600, toS: 3_900, everyS: 5 });
  const gapStart = 3_700;
  const gapEnd = 3_730;
  const first = trace.filter((point) => (point.t - FIXTURE_EPOCH_MS) / 1000 <= gapStart);
  const second = trace.filter((point) => (point.t - FIXTURE_EPOCH_MS) / 1000 >= gapEnd);
  const before = filterFixes(initialFilter(), first);
  const held = before.state.last!;
  assert.equal((second[0]!.t - held.t) / 1000, 30, 'the first recovery fix is exactly 30 seconds after the last GNSS fix');
  const estimateAt = held.t + 25_000;
  const estimate = deadReckon(held, estimateAt);
  const expected = flightTrace(longHaulFixture, { fromS: (estimateAt - FIXTURE_EPOCH_MS) / 1000, toS: (estimateAt - FIXTURE_EPOCH_MS) / 1000, everyS: 5 })[0]!;
  assert.ok(estimate, 'dead reckoning produces an estimate during the outage');
  assert.ok(distanceM(estimate, expected) < 700, `dead-reckoning error ${distanceM(estimate, expected).toFixed(0)} m`);
  const atRecovery = deadReckon(held, second[0]!.t);
  assert.ok(atRecovery && atRecovery.ageS === 30, 'dead reckoning reaches the 30 second outage boundary');
  assert.ok(distanceM(atRecovery, second[0]!) < 700, `30 second estimate error ${distanceM(atRecovery, second[0]!).toFixed(0)} m`);

  const estimatedFix = {
    ...held,
    t: estimateAt,
    lat: estimate.lat,
    lon: estimate.lon,
    horizontalAccuracyM: estimate.uncertaintyM,
    source: 'estimated' as const,
  };
  const after = filterFixes(before.state, [estimatedFix, ...second]);
  assert.equal(after.rejected, 0);
  assert.equal(after.accepted.length, second.length + 1);
  assert.equal(after.accepted[0]!.source, 'estimated', 'dead-reckoning estimate enters the filter during the outage');
  const recovered = after.accepted.find((point) => point.t === second[0]!.t)!;
  assert.equal(recovered.source, 'gnss');
  assert.ok(distanceM(recovered, second[0]!) < 700, `recovery error ${distanceM(recovered, second[0]!).toFixed(0)} m`);
  assert.equal(after.state.last?.t, second.at(-1)?.t);
});

test('turn fixture keeps the track continuous and POIs on the correct side', () => {
  const trace = turningTrace();
  const result = filterFixes(initialFilter(), trace);
  assert.equal(result.rejected, 0);
  assert.equal(result.accepted.length, trace.length);

  const turnIndex = trace.findIndex((point) => point.lat >= 41);
  assert.ok(turnIndex > 0, 'trace reaches the turn');
  const firstBearing = result.accepted[Math.max(0, turnIndex - 2)]!.trackDeg!;
  const secondBearing = result.accepted[Math.min(result.accepted.length - 1, turnIndex + 2)]!.trackDeg!;
  const bearingChange = Math.abs(((secondBearing - firstBearing + 540) % 360) - 180);
  assert.ok(bearingChange > 45, `bearing change ${bearingChange.toFixed(1)}°`);

  const start = result.accepted[0]!;
  const northPoint = destinationPoint(start, initialBearingDeg(start, result.accepted[1]!), 50_000);
  const right = destinationPoint(northPoint, 90, 30_000);
  const left = destinationPoint(northPoint, 270, 30_000);
  const pois: PoiFeature[] = [
    { id: 'right', name: 'Right of first leg', kind: 'city', lat: right.lat, lon: right.lon },
    { id: 'left', name: 'Left of first leg', kind: 'lake', lat: left.lat, lon: left.lon },
  ];
  const projected = poisNearRoute(pois, result.accepted, 40_000);
  assert.deepEqual(projected.map((poi) => [poi.id, poi.side]), [['right', 'right'], ['left', 'left']]);
});

test('dateline fixture remains geographically continuous and reports route distance', () => {
  const trace = flightTrace(datelineFixture, { everyS: 30 });
  assert.ok(trace.some((point) => point.lon > 179) && trace.some((point) => point.lon < -179));
  const filtered = filterFixes(initialFilter(), trace);
  assert.equal(filtered.rejected, 0);
  assert.equal(filtered.accepted.length, trace.length);
  assert.ok(filtered.accepted.every((point) => point.lon >= -180 && point.lon <= 180));
  for (let i = 1; i < filtered.accepted.length; i++) {
    assert.ok(distanceM(filtered.accepted[i - 1]!, filtered.accepted[i]!) < 20_000, `position jump at ${i}`);
  }
  const middle = filtered.accepted[Math.floor(filtered.accepted.length / 2)]!;
  const progress = routeProgress(datelineFixture.departure, datelineFixture.arrival, middle);
  assert.ok(progress.fraction > 0.35 && progress.fraction < 0.65);
  assert.ok(progress.toGoM > 3_000_000);
});

test('polar fixture stays finite and crosses the high Arctic without a Kalman longitude jump', () => {
  const trace = flightTrace(polarFixture, { everyS: 30 });
  assert.ok(Math.max(...trace.map((point) => point.lat)) > 84);
  const filtered = filterFixes(initialFilter(), trace);
  assert.equal(filtered.rejected, 0);
  assert.equal(filtered.accepted.length, trace.length);
  assert.ok(filtered.accepted.every((point) => Number.isFinite(point.lat) && Number.isFinite(point.lon)));
  for (let i = 1; i < filtered.accepted.length; i++) {
    assert.ok(distanceM(filtered.accepted[i - 1]!, filtered.accepted[i]!) < 20_000, `position jump at ${i}`);
  }
  const progress = routeProgress(polarFixture.departure, polarFixture.arrival, filtered.accepted[Math.floor(filtered.accepted.length / 2)]!);
  assert.ok(progress.fraction > 0.4 && progress.fraction < 0.6);
});

