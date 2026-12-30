// The "cabinets" animations: the whole home is in view, every cabinet and shelf lights up in
// orange and flings its doors open, and the resident throws everything lying about into them.
// GOOD: it all goes in and the doors shut. BARELY: it goes in, but the doors burst open again and
// some falls out. FAIL: hardly anything fits, and the heap buries its owner up to the eyes.
// Played only for homes sent as a furnished 3D model, where the cabinets were listed.

import * as THREE from 'three';
import { toWorld, placeCabinet, cabinetRotation } from '../../../skills/besthouse/lib/model/houseScene.js';
import { fixtureAxes } from '../../../skills/besthouse/lib/schema/geometry.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, easeOutBack, lerp, clamp01, rnd } from '../fx.js';
import { lerpAngle } from '../route.js';
import { middleOf } from '../standIns.js';

const COLORS = [0xff4d6d, 0x2f9bff, 0xffe066, 0x2fd17a, 0x8f5bff, 0xff6fb5, 0x16c5c0];
const ORANGE = 0xff8c1a, TRIM = 0x7a3300;
const THINGS = 42, SPREAD = 0.95;

export function createCabinets(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const { fx, placer, house } = ctx;
  const cabinets = cues.cabinets; // the biggest first
  const props = new THREE.Group();
  const bodies = cabinets.map((c) => { // a little larger, so that it covers the plain one
    const g = placeCabinet(house.level, house.info, c, { color: ORANGE, trim: TRIM }, 0.06);
    props.add(g);
    return g;
  });
  const fronts = cabinets.map((c) => {
    const { front } = fixtureAxes({ rotation: cabinetRotation(house.level, house.info, c) });
    return [0, 1].map((k) => c.at[k] + front[k] * (c.size[k] / 2 + 0.3));
  });
  const owner = makeBean({ color: 0x69db7c }), big = new THREE.Group(); // larger than life: the whole home is in view
  big.add(owner);
  ctx.scene.add(props, big);

  const heap = placer.near(middleOf(ctx, cues.room), { need: 0.9, room: cues.room, radius: 3 });
  const stand = outcome === 'FAIL' ? heap : placer.near([heap[0] + Math.cos(ctx.towardCamera) * 1.1, heap[1] + Math.sin(ctx.towardCamera) * 1.1], { need: 0.45, room: cues.room, radius: 2, avoid: [heap], apart: 0.9 });
  const faceHeap = stand === heap ? ctx.towardCamera : Math.atan2(heap[1] - stand[1], heap[0] - stand[0]);
  big.position.copy(toWorld(stand[0], stand[1]));
  big.scale.setScalar(1.5);

  // Every cabinet gets something, and the bigger ones get more.
  const space = cabinets.map((c) => c.size[0] * c.size[1] * (c.top - c.bottom)), given = cabinets.map(() => 0);
  const nextCabinet = (i) => {
    if (!cabinets.length) return -1;
    if (i < cabinets.length) return i;
    return space.reduce((best, v, k) => (v / (given[k] + 1) > space[best] / (given[best] + 1) ? k : best), 0);
  };
  const fits = !cabinets.length ? 0 : outcome === 'FAIL' ? Math.min(THINGS, Math.max(cabinets.length, 6)) : THINGS;
  const things = Array.from({ length: THINGS }, (_, i) => {
    const a = rnd(451, i) * 6.283, r = SPREAD * Math.sqrt(rnd(452, i)), c = nextCabinet(i);
    if (c >= 0) given[c] += 1;
    return {
      from: [heap[0] + Math.cos(a) * r, heap[1] + Math.sin(a) * r], h: 0.12 + 0.75 * (1 - r / SPREAD) * rnd(453, i),
      size: [0.24 + 0.14 * rnd(454, i), 0.16 + 0.14 * rnd(455, i), 0.2 + 0.14 * rnd(456, i)], round: i % 4 === 0, color: COLORS[i % COLORS.length],
      c, leaves: i < fits ? 0.2 + 0.32 * (i / Math.max(1, fits)) : Infinity, drops: outcome === 'BARELY' && i % 3 === 0,
    };
  });
  const flight = 0.1, spillAt = 0.64;
  const draw = (t, pos, spin, scale = 1) => {
    if (t.round) fx.sphere(pos, t.size[0] * 0.55 * scale, t.color);
    else fx.box(pos, t.size.map((s) => s * scale), t.color, spin, spin * 0.7, 0);
  };
  const share = `${measured.percent}%`;
  const captions = {
    GOOD: `${share} of the home is storage. A place for everything.`,
    BARELY: `${share} of the home is storage. Do not open that door.`,
    FAIL: measured.count ? `Only ${share} of the home is storage. The rest lives on the floor.` : 'No cabinets, no shelves. Everything lives on the floor.',
  };
  const bounds = house.bounds;

  return {
    id: scenario.id,
    title: 'CABINETS',
    subtitle: 'how much of the home is storage?',
    outcome,
    stampAt: 0.72,
    caption: captions[outcome],
    focus: [[bounds.minX, bounds.minY], [bounds.maxX, bounds.maxY]],
    sounds: [
      ...cabinets.slice(0, 6).map((_, i) => ({ u: 0.07 + 0.02 * i, name: 'pop', gain: 0.4 })),
      ...things.filter((t, i) => t.leaves < 1 && i % 5 === 0).map((t) => ({ u: t.leaves, name: 'pop', gain: 0.5 })),
      ...{ GOOD: [{ u: 0.68, name: 'ding' }], BARELY: [{ u: 0.58, name: 'squeak', span: 0.06 }, { u: spillAt, name: 'bonk', gain: 0.7 }], FAIL: [{ u: 0.4, name: 'fall', dur: 0.4, span: 0.12, gain: 0.5 }, { u: 0.54, name: 'crash', gain: 0.7 }] }[outcome],
    ],
    setActive(on) {
      props.visible = on;
      big.visible = on;
      for (const { object } of house.cabinets) if (object) object.visible = !on;
    },
    shake() { return 0; },
    view() { return { whole: true, reveal: [stand, heap, ...cabinets.map((c) => c.at), ...fronts] }; },

    update(u, seconds) {
      const full = seg(u, 0.2, 0.62), done = seg(u, 0.62, 0.7), avalanche = outcome === 'FAIL' ? seg(u, 0.4, 0.6) : 0;
      const burst = outcome === 'BARELY' ? easeOut(seg(u, spillAt, spillAt + 0.03)) : 0;
      bodies.forEach((g, i) => {
        const pop = Math.max(0.001, easeOutBack(seg(u, 0.05 + 0.02 * (i % 8), 0.13 + 0.02 * (i % 8))));
        const landed = things.reduce((most, t) => (t.c === i && u > t.leaves + flight ? Math.max(most, 1 - clamp01((u - t.leaves - flight) / 0.05)) : most), 0);
        const bulge = outcome === 'BARELY' ? 0.05 * full * (1 + 0.6 * Math.sin(seconds * 24)) * (1 - burst) : 0;
        const wide = pop * (1 + bulge + 0.04 * landed);
        g.scale.set(wide, pop * (1 + 0.08 * landed), wide);
        const open = Math.max(easeOut(seg(u, 0.15, 0.21)) * (1 - easeInOut(seg(u, 0.6, 0.63))), burst);
        for (const { pivot, way } of g.userData.doors) pivot.rotation.y = way * 1.9 * open;
      });
      for (const [i, t] of things.entries()) {
        const go = seg(u, t.leaves, t.leaves + flight);
        if (go <= 0) { draw(t, toWorld(t.from[0], t.from[1], t.h), i); continue; }
        const c = cabinets[t.c], front = fronts[t.c], middle = (Math.max(0, c.bottom) + c.top) / 2;
        if (go < 1) {
          // over the walls to the front of its cabinet, then in
          const over = clamp01(go / 0.8), into = clamp01((go - 0.8) / 0.2);
          const x = lerp(lerp(t.from[0], front[0], over), c.at[0], into), y = lerp(lerp(t.from[1], front[1], over), c.at[1], into);
          draw(t, toWorld(x, y, lerp(t.h, middle, over) + 2.6 * Math.sin(Math.PI * over)), i + go * 9, 1 - 0.6 * into);
        } else if (t.drops && u > spillAt + 0.002 * i) { // out it comes again
          const fall = easeOut(seg(u, spillAt + 0.002 * i, spillAt + 0.08 + 0.002 * i));
          const to = [0, 1].map((k) => front[k] + (rnd(457 + k, i) - 0.5) * 0.5);
          draw(t, toWorld(lerp(c.at[0], to[0], fall), lerp(c.at[1], to[1], fall), lerp(middle, 0.12, fall * fall)), i + 6 * fall);
        }
      }
      if (avalanche > 0) { // the rest of the household arrives from above
        for (let i = 0; i < 90; i++) {
          const born = 0.7 * rnd(461, i), k = clamp01((avalanche - born) / 0.3);
          if (k <= 0) continue;
          const a = rnd(462, i) * 6.283, r = 1.05 * Math.sqrt(rnd(463, i)), rest = 0.12 + 1.15 * (1 - r / 1.05) * rnd(464, i);
          fx.box(toWorld(heap[0] + Math.cos(a) * r, heap[1] + Math.sin(a) * r, lerp(5, rest, k * k)), [0.24 + 0.2 * rnd(465, i), 0.18 + 0.14 * rnd(466, i), 0.2 + 0.18 * rnd(467, i)], COLORS[i % COLORS.length], i, i * 0.7, i * 0.3);
        }
      }
      if (outcome === 'GOOD' && done > 0) {
        cabinets.slice(0, 16).forEach((c, i) => { // the tops twinkle
          const s = 0.22 * Math.max(0, Math.sin(seconds * 9 + i * 1.7));
          fx.box(toWorld(c.at[0], c.at[1], c.top + 0.2), [s, s, 0.03], 0xffffff, 0, 0, 0.785);
        });
      }

      const busy = u > 0.18 && u < (outcome === 'FAIL' ? 0.4 : 0.64);
      poseBean(owner, {
        x: 0, y: 0, heading: lerpAngle(faceHeap, ctx.towardCamera, easeInOut(done)),
        reach: busy ? 0.6 + 0.4 * Math.sin(seconds * 18) : 0.2, cheer: outcome === 'GOOD' ? easeOut(done) : busy ? 0.4 * Math.max(0, Math.sin(seconds * 18)) : 0,
        lean: busy ? 0.25 * Math.abs(Math.sin(seconds * 9)) : 0, squash: 1 - 0.12 * avalanche, bounce: 0.1, stride: seconds * 14, step: outcome === 'GOOD' ? done * 0.7 : 0,
        eyes: outcome === 'FAIL' ? 1 + 0.35 * avalanche : outcome === 'BARELY' ? 1 + 0.4 * burst : 1, mouth: outcome === 'GOOD' ? 0.6 * done : 0.5 * Math.max(avalanche, burst),
      });
    },

    drawHud(hud, u) {
      if (u < 0.08 || u > 0.72) return;
      const now = (measured.percent * easeOut(seg(u, 0.08, 0.3))).toFixed(1);
      hud.badge(`${now}% of the home`, { GOOD: '#2f9e44', BARELY: '#e8890c', FAIL: '#c92a2a' }[outcome], clamp01((u - 0.08) * 12));
    },
  };
}
