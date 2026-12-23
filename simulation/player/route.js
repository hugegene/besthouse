// A route drawn on the plan as a chain of straight pieces, which can be sampled by the
// distance walked along it.

import { lerp } from './fx.js';

export function makePath(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const length = cum[cum.length - 1];
  const at = (d) => {
    if (points.length === 1) return [points[0][0], points[0][1]];
    d = Math.max(0, Math.min(length, d));
    let i = 1;
    while (i < points.length - 1 && cum[i] < d) i++;
    const span = cum[i] - cum[i - 1] || 1;
    const t = (d - cum[i - 1]) / span;
    return [lerp(points[i - 1][0], points[i][0], t), lerp(points[i - 1][1], points[i][1], t)];
  };
  // Facing direction, averaged over a short stretch so corners turn smoothly.
  const heading = (d) => {
    const a = at(d - 0.25), b = at(d + 0.25);
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  return { length, at, heading, points };
}

// Turns from angle a toward angle b the short way round; t runs 0..1.
export const lerpAngle = (a, b, t) => a + (((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * t;

// The average of where something is over a short stretch of time, so the camera glides.
export function smoothed(where, u, spread = 0.06) {
  let x = 0, y = 0;
  for (const k of [-1, -0.5, 0, 0.5, 1]) {
    const p = where(Math.max(0, Math.min(1, u + k * spread)));
    x += p[0] / 5;
    y += p[1] / 5;
  }
  return [x, y];
}
