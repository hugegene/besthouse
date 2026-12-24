// Turns an outcome band and a position inside that band into points.
// FAIL earns 0-39% of a scenario's points, BARELY 40-69%, GOOD 70-100%.

const BANDS = { FAIL: [0, 0.39], BARELY: [0.4, 0.69], GOOD: [0.7, 1.0] };

export const clamp01 = (v) => Math.max(0, Math.min(1, v));

// `quality` runs from 0 (worst of the band) to 1 (best of the band).
export function bandPoints(maxPoints, outcome, quality) {
  const [lo, hi] = BANDS[outcome];
  return Math.round(maxPoints * (lo + (hi - lo) * clamp01(quality)));
}

// What a criterion gets when it cannot be measured from what was sent: the lowest BARELY, so
// "not known, taken as just acceptable". See index.js for why.
export const ASSUMED_SHARE = 0.4;
export function notMeasured(base, maxPoints, reason) {
  return { ...base, maxPoints, outcome: 'ASSUMED', assumed: true, points: Math.round(maxPoints * ASSUMED_SHARE), measured: { reason }, cues: null };
}
