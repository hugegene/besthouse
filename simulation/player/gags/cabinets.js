// The "cabinets" animations: the resident throws everything lying about into the cabinets.
// GOOD: it all goes in and the floor is clear. BARELY: it goes in, bulges, and some falls out
// again. FAIL: hardly anything fits, and the heap buries its owner up to the eyes.
// Played only for homes sent as a furnished 3D model, where the cabinets were counted.

import * as THREE from 'three';
import { toWorld } from '../../../skills/besthouse/lib/model/houseScene.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, lerp, clamp01, rnd } from '../fx.js';
import { lerpAngle } from '../route.js';
import { addCabinet, drawnAt, middleOf } from '../standIns.js';

const COLORS = [0xff6b6b, 0x4dabf7, 0xffd43b, 0x69db7c, 0xb197fc, 0xffa94d, 0xf783ac];
const THINGS = 26;

export function createCabinets(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const { fx, placer, house } = ctx;
  const cabinets = cues.cabinets;
  const props = new THREE.Group();
  const bodies = cabinets.map((c) => (drawnAt(house.level, c.at) ? null : addCabinet(props, c)));
  const owner = makeBean({ color: 0x69db7c });
  ctx.scene.add(props, owner);

  const mean = cabinets.length ? [0, 1].map((k) => cabinets.reduce((s, c) => s + c.at[k], 0) / cabinets.length) : middleOf(ctx, cues.room);
  const heap = placer.near(mean, { need: 0.6, room: cues.room, radius: 3 });
  const stand = outcome === 'FAIL' ? heap : placer.near([heap[0] + Math.cos(ctx.towardCamera) * 0.7, heap[1] + Math.sin(ctx.towardCamera) * 0.7], { need: 0.3, room: cues.room, radius: 1.5, avoid: [heap], apart: 0.55 });
  const faceHeap = stand === heap ? ctx.towardCamera : Math.atan2(heap[1] - stand[1], heap[0] - stand[0]);

  // how many of the things find a place
  const fits = cabinets.length ? { GOOD: THINGS, BARELY: THINGS, FAIL: Math.min(8, cabinets.length * 2) }[outcome] : 0;
  const things = Array.from({ length: THINGS }, (_, i) => {
    const a = rnd(451, i) * 6.283, r = 0.5 * Math.sqrt(rnd(452, i));
    const c = cabinets.length ? i % cabinets.length : -1;
    return {
      from: [heap[0] + Math.cos(a) * r, heap[1] + Math.sin(a) * r], h: 0.07 + 0.42 * (1 - r / 0.5) * rnd(453, i),
      size: [0.12 + 0.12 * rnd(454, i), 0.08 + 0.1 * rnd(455, i), 0.1 + 0.1 * rnd(456, i)], round: i % 4 === 0,
      c, leaves: i < fits ? 0.12 + 0.42 * (i / Math.max(1, fits)) : Infinity, drops: outcome === 'BARELY' && i % 4 === 1,
    };
  });
  const flight = 0.1, spillAt = 0.62;
  const draw = (t, pos, spin, scale = 1) => {
    const color = COLORS[things.indexOf(t) % COLORS.length];
    if (t.round) fx.sphere(pos, t.size[0] * 0.55 * scale, color);
    else fx.box(pos, t.size.map((s) => s * scale), color, spin, spin * 0.7, 0);
  };
  const captions = {
    GOOD: `${measured.count} cabinets. A place for everything.`,
    BARELY: `${measured.count} cabinets. Do not open that door.`,
    FAIL: measured.count ? `${measured.count} cabinet${measured.count === 1 ? '' : 's'}. Everything else lives on the floor.` : 'No cabinets. Everything lives on the floor.',
  };

  return {
    id: scenario.id,
    title: 'CABINETS',
    subtitle: 'does everything have a place?',
    outcome,
    stampAt: 0.7,
    caption: captions[outcome],
    focus: [heap, stand, ...cabinets.map((c) => c.at)],
    sounds: [
      ...things.filter((t, i) => t.leaves < 1 && i % 3 === 0).map((t) => ({ u: t.leaves, name: 'pop', gain: 0.5 })),
      ...{ GOOD: [{ u: 0.66, name: 'ding' }], BARELY: [{ u: 0.56, name: 'squeak', span: 0.06 }, { u: spillAt, name: 'bonk', gain: 0.7 }], FAIL: [{ u: 0.36, name: 'fall', dur: 0.4, span: 0.12, gain: 0.5 }, { u: 0.5, name: 'crash', gain: 0.7 }] }[outcome],
    ],
    setActive(on) { props.visible = on; owner.visible = on; },
    shake() { return 0; },
    view() { return { center: [(heap[0] * 2 + mean[0]) / 3, (heap[1] * 2 + mean[1]) / 3], half: 2.1 }; },

    update(u, seconds) {
      const full = seg(u, 0.12, 0.6), done = seg(u, 0.6, 0.68), avalanche = outcome === 'FAIL' ? seg(u, 0.36, 0.56) : 0;
      // the cabinets jump a little as things land in them; full ones bulge
      bodies.forEach((g, i) => {
        if (!g) return;
        const landed = things.reduce((most, t) => (t.c === i && u > t.leaves + flight ? Math.max(most, 1 - clamp01((u - t.leaves - flight) / 0.05)) : most), 0);
        const bulge = outcome === 'BARELY' ? 0.05 * full * (1 + 0.5 * Math.sin(seconds * 24)) * (1 - 0.7 * seg(u, spillAt, 0.7)) : 0;
        g.scale.set(1 + bulge + 0.03 * landed, 1 + 0.05 * landed, 1 + bulge + 0.03 * landed);
      });
      for (const [i, t] of things.entries()) {
        const go = seg(u, t.leaves, t.leaves + flight);
        if (go <= 0) { draw(t, toWorld(t.from[0], t.from[1], t.h), i); continue; }
        const c = cabinets[t.c];
        if (go < 1) {
          draw(t, toWorld(lerp(t.from[0], c.at[0], go), lerp(t.from[1], c.at[1], go), lerp(t.h, c.top, go) + 0.7 * Math.sin(Math.PI * go)), i + go * 9, 1 - 0.5 * go * go);
        } else if (t.drops && u > spillAt + 0.004 * i) { // out it comes again
          const fall = easeOut(seg(u, spillAt + 0.004 * i, spillAt + 0.1 + 0.004 * i));
          const a = Math.atan2(heap[1] - c.at[1], heap[0] - c.at[0]) + (rnd(457, i) - 0.5) * 0.9, far = Math.max(...c.size) / 2 + 0.15 + 0.4 * rnd(458, i);
          draw(t, toWorld(c.at[0] + Math.cos(a) * far * fall, c.at[1] + Math.sin(a) * far * fall, lerp(c.top, 0.07, fall * fall)), i + 6 * fall);
        }
      }
      if (avalanche > 0) { // the rest of the household arrives from above
        for (let i = 0; i < 70; i++) {
          const born = 0.7 * rnd(461, i), k = clamp01((avalanche - born) / 0.3);
          if (k <= 0) continue;
          const a = rnd(462, i) * 6.283, r = 0.62 * Math.sqrt(rnd(463, i)), rest = 0.08 + 0.78 * (1 - r / 0.62) * rnd(464, i);
          fx.box(toWorld(heap[0] + Math.cos(a) * r, heap[1] + Math.sin(a) * r, lerp(2.6, rest, k * k)), [0.14 + 0.14 * rnd(465, i), 0.1 + 0.1 * rnd(466, i), 0.12 + 0.12 * rnd(467, i)], COLORS[i % COLORS.length], i, i * 0.7, i * 0.3);
        }
      }
      if (outcome === 'GOOD' && done > 0) for (let i = 0; i < 10; i++) { const tw = Math.max(0, Math.sin(seconds * 9 + i * 1.7)); fx.box(toWorld(heap[0] + (rnd(468, i) - 0.5) * 1.6, heap[1] + (rnd(469, i) - 0.5) * 1.6, 0.15 + 0.8 * rnd(470, i)), [0.12 * tw, 0.12 * tw, 0.02], 0xffffff, 0, 0, 0.785); }

      const busy = u > 0.1 && u < (outcome === 'FAIL' ? 0.36 : 0.62);
      poseBean(owner, {
        x: stand[0], y: stand[1], heading: lerpAngle(faceHeap, ctx.towardCamera, easeInOut(done)),
        reach: busy ? 0.6 + 0.4 * Math.sin(seconds * 18) : 0.2, cheer: outcome === 'GOOD' ? easeOut(done) : busy ? 0.4 * Math.max(0, Math.sin(seconds * 18)) : 0,
        lean: busy ? 0.25 * Math.abs(Math.sin(seconds * 9)) : 0, squash: 1 - 0.12 * avalanche, bounce: 0.1, stride: seconds * 14, step: outcome === 'GOOD' ? done * 0.7 : 0,
        eyes: outcome === 'FAIL' ? 1 + 0.35 * avalanche : outcome === 'BARELY' ? 1 + 0.4 * seg(u, spillAt, 0.68) : 1, mouth: outcome === 'GOOD' ? 0.6 * done : 0.5 * Math.max(avalanche, seg(u, spillAt, 0.68)),
      });
    },

    drawHud(hud, u) {
      if (u < 0.08 || u > 0.72) return;
      hud.badge(`${measured.count} cabinet${measured.count === 1 ? '' : 's'}`, { GOOD: '#2f9e44', BARELY: '#e8890c', FAIL: '#c92a2a' }[outcome], clamp01((u - 0.08) * 12));
    },
  };
}
