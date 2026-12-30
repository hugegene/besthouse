// The "dust catchers" animations: the resident hops from surface to surface with a feather
// duster. GOOD: everything shines after a few strokes. BARELY: sneezes along and leaves half of
// it. FAIL: one enormous sneeze, and the dust settles on everything, the resident included.
// Played only for homes sent as a furnished 3D model, where the surfaces were measured.

import * as THREE from 'three';
import { addBox, addCylinder, toWorld } from '../../../skills/besthouse/lib/model/houseScene.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, lerp, clamp01, rnd } from '../fx.js';
import { lerpAngle, smoothed } from '../route.js';
import { addTableTop, drawnAt } from '../standIns.js';

const DUST = [0xa59d92, 0xb8b0a4, 0x8f877c];

export function createDustCatchers(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const { fx, placer, house } = ctx;
  const spots = cues.surfaces;
  const props = new THREE.Group();
  for (const s of spots) if (!drawnAt(house, s.at)) addTableTop(props, s);
  ctx.scene.add(props);

  const cleaner = makeBean({ color: 0x4dabf7 });
  const duster = new THREE.Group();
  addCylinder(duster, 0.015, 0.015, 0.4, 0x8a6a4a, 0, 0, 0, 8);
  for (let i = 0; i < 3; i++) addBox(duster, 0.16, 0.12, 0.16, [0xff6b9d, 0xffd43b, 0xff6b9d][i], 0, 0.22 + i * 0.07, 0).rotation.y = i * 0.6;
  duster.position.set(0.16, 0.8, 0.38);
  cleaner.userData.body.add(duster);
  ctx.scene.add(cleaner);

  // A few surfaces to dust, each time the nearest one not yet visited.
  const visits = [], left = spots.filter((s) => s.height < 1.6);
  if (!left.length) left.push(...spots);
  let from = left[0].at;
  while (left.length && visits.length < 4) {
    left.sort((a, b) => Math.hypot(a.at[0] - from[0], a.at[1] - from[1]) - Math.hypot(b.at[0] - from[0], b.at[1] - from[1]));
    const s = left.shift();
    const reach = Math.min(0.6, Math.sqrt(s.area) / 2) + 0.35;
    const stand = placer.near([s.at[0] + Math.cos(ctx.towardCamera) * reach, s.at[1] + Math.sin(ctx.towardCamera) * reach], { need: 0.25, room: cues.room, radius: 1.6 });
    visits.push({ s, stand, face: Math.atan2(s.at[1] - stand[1], s.at[0] - stand[0]) });
    from = stand;
  }
  const n = visits.length, workTo = outcome === 'FAIL' ? 0.44 : 0.62, sneezeAt = 0.52;
  const step = (workTo - 0.08) / n;
  let now = 0; // for shake(), which main.js asks right after update()
  const where = (u) => {
    const k = Math.max(0, Math.min(n - 1, Math.floor((u - 0.08) / step))), t = k === 0 ? 1 : easeInOut(clamp01(((u - 0.08) / step - k) / 0.45));
    const a = visits[Math.max(0, k - 1)], b = visits[k];
    return { k, t, at: [lerp(a.stand[0], b.stand[0], t), lerp(a.stand[1], b.stand[1], t)], face: lerpAngle(a.face, b.face, t), hop: k > 0 && t < 1 ? Math.sin(Math.PI * t) : 0 };
  };
  const share = `${measured.squareMeters} m²`;
  const captions = {
    GOOD: `Only ${share} to dust. Done before tea.`,
    BARELY: `${share} to dust. Half of it can wait.`,
    FAIL: `${share} to dust. The dust won.`,
  };

  return {
    id: scenario.id,
    title: 'DUST CATCHERS',
    subtitle: 'how much open surface can dust settle on?',
    outcome,
    stampAt: 0.7,
    caption: captions[outcome],
    focus: spots.map((s) => s.at),
    sounds: [
      ...visits.map((_, k) => ({ u: 0.1 + k * step, name: 'whoosh', span: 0.07, gain: 0.7 })),
      ...(outcome === 'GOOD' ? [{ u: 0.64, name: 'ding' }] : [{ u: outcome === 'FAIL' ? 0.44 : 0.3, name: 'sniff' }, { u: outcome === 'FAIL' ? sneezeAt : 0.4, name: outcome === 'FAIL' ? 'crash' : 'pop', gain: 0.6 }]),
    ],
    setActive(on) { cleaner.visible = on; props.visible = on; },
    shake() { return outcome === 'FAIL' && now > sneezeAt && now < sneezeAt + 0.08 ? 0.05 : 0; },
    view(u) { return { center: smoothed((v) => where(v).at, u), half: 2.2 }; },

    update(u, seconds) {
      now = u;
      const w = where(u), working = u > 0.08 && u < workTo && w.t >= 1;
      const swipe = working ? Math.sin(seconds * 26) : 0;
      const done = seg(u, workTo, workTo + 0.08), blast = outcome === 'FAIL' ? seg(u, sneezeAt, sneezeAt + 0.12) : 0;
      const sniff = outcome === 'FAIL' ? seg(u, 0.44, sneezeAt) * (1 - blast) : outcome === 'BARELY' && w.k > 0 ? Math.max(0, Math.sin(seconds * 5)) * (1 - done) : 0;

      // the dust on every surface
      spots.forEach((s, i) => {
        const visit = visits.findIndex((v) => v.s === s);
        const cleaned = visit >= 0 ? seg(u, 0.08 + (visit + 0.45) * step, 0.08 + (visit + 0.95) * step) : 0;
        let much = 1 - cleaned;
        if (outcome === 'GOOD') much = Math.min(much, 1 - seg(u, 0.2 + 0.4 * (i / spots.length), 0.26 + 0.4 * (i / spots.length)));
        if (outcome === 'BARELY') much *= i % 2 ? 1 : 1 - done;
        if (outcome === 'FAIL') much = lerp(much, 1.7, easeOut(blast));
        const side = Math.sqrt(s.area) * 0.36, lumps = Math.min(16, 6 + Math.round(s.area * 10));
        for (let j = 0; j < lumps && much > 0.02; j++) {
          const size = (0.035 + 0.035 * rnd(401, i * 17 + j)) * much;
          fx.sphere(toWorld(s.at[0] + (rnd(402, i * 17 + j) - 0.5) * 2 * side, s.at[1] + (rnd(403, i * 17 + j) - 0.5) * 2 * side, s.height + size * 0.3), [size * 1.8, size * 0.7, size * 1.8], DUST[j % 3]);
        }
        if (much < 0.05 && outcome !== 'FAIL') { // it shines
          const tw = Math.max(0, Math.sin(seconds * 7 + i * 2.1));
          fx.box(toWorld(s.at[0], s.at[1], s.height + 0.22), [0.13 * tw, 0.13 * tw, 0.02], 0xffffff, 0, 0, 0.785);
        }
      });
      if (working) fx.cloud(toWorld(visits[w.k].s.at[0], visits[w.k].s.at[1], visits[w.k].s.height), ((u - 0.08) / step - w.k - 0.45) * step * ctx.beatSeconds, { seed: 410 + w.k, count: 8, colors: DUST, spread: 0.4, rise: 0.4, life: 0.5, size: 0.09 });
      if (outcome === 'FAIL') fx.cloud(toWorld(w.at[0], w.at[1], 0.9), (u - sneezeAt) * ctx.beatSeconds, { seed: 420, count: 44, colors: DUST, spread: 1.7, rise: 0.7, life: 1.1, size: 0.24 });

      poseBean(cleaner, {
        x: w.at[0], y: w.at[1], lift: 0.75 * w.hop,
        heading: lerpAngle(w.face, ctx.towardCamera, easeInOut(outcome === 'FAIL' ? seg(u, 0.44, 0.5) : done)),
        stride: seconds * 12, step: w.hop > 0 ? 0.6 : 0, reach: 1 - 0.4 * done, roll: 0.1 * swipe,
        lean: 0.12 * Math.abs(swipe) - 0.35 * sniff + 0.55 * blast * (1 - seg(u, 0.62, 0.7)),
        eyes: outcome === 'GOOD' ? lerp(1, 0.6, done) : lerp(1, 0.35, sniff) + 0.25 * blast,
        mouth: Math.max(outcome === 'GOOD' ? 0.4 * done : 0, 0.8 * sniff, blast * 0.5), squash: 1 + 0.07 * sniff - 0.06 * blast,
        tint: outcome === 'FAIL' ? 0xa59d92 : 0xff8787, tintAmount: outcome === 'FAIL' ? 0.85 * blast : 0.35 * sniff,
      });
      duster.rotation.set(0.7, 0, 0.6 * swipe);
    },

    drawHud(hud, u) {
      if (u < 0.08 || u > 0.72) return;
      hud.badge(`${(measured.percent * easeOut(seg(u, 0.08, 0.5))).toFixed(1)}% of the floor area`, { GOOD: '#2f9e44', BARELY: '#e8890c', FAIL: '#c92a2a' }[outcome], clamp01((u - 0.08) * 12));
    },
  };
}
