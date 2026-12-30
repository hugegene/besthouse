// The "hand-wash trip" animations: dripping socks and undergarments go from the basin to the
// nearest drying rack. GOOD: a few quick steps and they hang. BARELY: a wet trail all the way.
// FAIL: the trail becomes puddles, and the resident slips in the last one.
// Played only for homes sent as a furnished 3D model.

import { toWorld } from '../../../skills/besthouse/lib/model/houseScene.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, lerp, clamp01, rnd } from '../fx.js';
import { makePath, lerpAngle, smoothed } from '../route.js';
import { CLOTH_COLORS } from '../props.js';

const WATER = 0x74c0fc;

export function createHandWash(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const { fx, house } = ctx;
  const path = makePath(cues.path.length > 1 ? cues.path : [cues.path[0], cues.path[0]]);
  const L = path.length, start = path.at(0), end = path.at(L);
  const basin = cues.basin.at, spot = cues.spot.at;
  const faceBasin = Math.atan2(basin[1] - start[1], basin[0] - start[0]), faceSpot = Math.atan2(spot[1] - end[1], spot[0] - end[0]);
  const washer = makeBean({ color: 0xf783ac });
  ctx.scene.add(washer);

  // The rack is part of the home's model, full of washing. Here it starts empty.
  const rack = house.fixtures.find((f) => f.fixture.type === 'drying_rack' && f.fixture.at[0] === spot[0] && f.fixture.at[1] === spot[1])?.object;
  const showWashing = (on) => { for (const g of rack?.garments || []) g.hang.visible = on; };

  const walkTo = outcome === 'GOOD' ? 0.44 : 0.6;
  const walked = (u) => easeInOut(seg(u, 0.16, walkTo)) * L;
  const fallDir = ctx.placer.fallAngle(end, 1.1, faceSpot + Math.PI);
  const doors = measured.doors, way = `${measured.seconds} seconds, ${doors === 0 ? 'no doors' : doors === 1 ? '1 door' : `${doors} doors`}`;
  const captions = { GOOD: `${way}. Hardly a drip.`, BARELY: `${way}. The floor got washed too.`, FAIL: `${way}. That is no longer a drip.` };
  const everyMeters = { GOOD: 0.9, BARELY: 0.32, FAIL: 0.3 }[outcome];

  return {
    id: scenario.id,
    title: 'HAND-WASH TRIP',
    subtitle: 'wet socks, from the basin to the drying rack',
    outcome,
    stampAt: 0.7,
    caption: captions[outcome],
    focus: [basin, ...cues.path, spot],
    sounds: [
      { u: 0.02, name: 'flush', gain: 0.5 }, { u: 0.16, name: 'patter', span: walkTo - 0.16, gain: 0.5 },
      ...{ GOOD: [{ u: 0.5, name: 'pop' }, { u: 0.55, name: 'pop' }, { u: 0.6, name: 'ding' }], BARELY: [{ u: 0.63, name: 'pop' }, { u: 0.67, name: 'pop' }], FAIL: [{ u: 0.58, name: 'leap' }, { u: 0.66, name: 'bonk' }] }[outcome],
    ],
    setActive(on) { washer.visible = on; showWashing(true); },
    shake() { return 0; },
    view(u) { return { center: smoothed((v) => path.at(walked(v)), u), half: 2.1 }; },

    update(u, seconds) {
      showWashing(false);
      const d = walked(u), p = path.at(d), moving = d > 0 && d < L;
      const scrub = u < 0.14 ? 1 : 0, there = seg(u, walkTo, walkTo + 0.07);
      const slip = outcome === 'FAIL' ? seg(u, 0.58, 0.67) : 0;
      const hung = outcome === 'FAIL' ? 0 : seg(u, walkTo + 0.02, walkTo + 0.14);
      const heading = u < 0.16 ? lerpAngle(faceBasin, L > 0.01 ? path.heading(0) : faceSpot, seg(u, 0.12, 0.16)) : lerpAngle(L > 0.01 ? path.heading(d) : faceSpot, faceSpot, there);
      const happy = outcome === 'GOOD' ? seg(u, 0.6, 0.66) : 0;
      poseBean(washer, {
        x: p[0], y: p[1], heading: slip > 0 ? lerpAngle(faceSpot, fallDir + Math.PI, slip) : lerpAngle(heading, ctx.towardCamera, easeInOut(happy)),
        stride: d * 9, step: moving ? 0.9 : 0, bounce: 0.09, reach: 1 - hung * 0.8 - 0.8 * slip, cheer: Math.max(easeOut(happy), Math.sin(Math.PI * slip)),
        roll: scrub * 0.1 * Math.sin(seconds * 22), lift: 0.35 * Math.sin(Math.PI * slip), lean: scrub * 0.25 - 1.45 * easeInOut(slip),
        eyes: 1 + 0.4 * slip, mouth: Math.max(0.5 * happy, 0.8 * slip, outcome === 'GOOD' ? 0 : 0.3), knock: outcome === 'BARELY' && moving ? 0.4 : 0,
      });

      // suds while washing
      if (scrub) for (let i = 0; i < 12; i++) { const age = (seconds * 1.8 + i / 12) % 1; fx.sphere(toWorld(basin[0] + (rnd(481, i) - 0.5) * 0.4, basin[1] + (rnd(482, i) - 0.5) * 0.35, 0.88 + 0.45 * age), 0.055 * Math.sin(Math.PI * age) + 0.01, i % 3 ? 0xffffff : 0xd0ebff); }

      // the washing: four small things, held in front, then on the rack (or all over the floor)
      const h = washer.rotation.y - Math.PI / 2;
      for (let i = 0; i < 4; i++) {
        const side = (i - 1.5) * 0.12, color = CLOTH_COLORS[i % CLOTH_COLORS.length];
        const held = [p[0] + Math.cos(h) * 0.45 - Math.sin(h) * side, p[1] + Math.sin(h) * 0.45 + Math.cos(h) * side];
        const across = [-Math.sin(faceSpot), Math.cos(faceSpot)];
        const rail = [spot[0] + across[0] * side * 2.6, spot[1] + across[1] * side * 2.6];
        const k = clamp01(hung * 4 - i), lost = [end[0] + Math.cos(i * 1.7) * 0.75, end[1] + Math.sin(i * 1.7) * 0.75];
        const to = slip > 0 ? lost : rail, t = slip > 0 ? easeOut(slip) : k;
        const top = slip > 0 ? lerp(0.85, 0.05, t) + 0.9 * Math.sin(Math.PI * t) : lerp(0.85, 1.12, t) + 0.35 * Math.sin(Math.PI * t);
        if (u < 0.14) continue;
        fx.box(toWorld(lerp(held[0], to[0], t), lerp(held[1], to[1], t), top), slip > 0.9 ? [0.2, 0.04, 0.12] : i % 2 ? [0.17, 0.12, 0.05] : [0.08, 0.24, 0.06], color, 0, (t > 0.5 ? faceSpot : h) + Math.PI / 2, 0);
        // drips
        const age = (seconds * 2.6 + i / 4) % 1;
        if (slip === 0) fx.sphere(toWorld(lerp(held[0], to[0], t), lerp(held[1], to[1], t), Math.max(0.04, top - 0.15 - 0.8 * age * age)), [0.022, 0.04, 0.022], WATER);
      }
      // the wet trail
      for (let i = 1; i * everyMeters <= d; i++) {
        const at = path.at(i * everyMeters), side = (rnd(484, i) - 0.5) * 0.3, grown = clamp01((d - i * everyMeters) / 0.4);
        const size = (outcome === 'FAIL' ? 0.1 + 0.2 * ((i * everyMeters) / Math.max(L, 0.1)) : outcome === 'BARELY' ? 0.1 : 0.055) * (0.8 + 0.5 * rnd(485, i)) * grown;
        fx.sphere(toWorld(at[0] + side, at[1] + side * 0.6, 0.02), [size * 1.3, 0.012, size], WATER);
      }
      if (outcome === 'FAIL') {
        const pool = easeOut(seg(u, walkTo - 0.08, walkTo + 0.02));
        if (pool > 0) fx.sphere(toWorld(end[0], end[1], 0.022), [0.62 * pool, 0.015, 0.5 * pool], WATER);
        fx.burst(toWorld(end[0], end[1], 0.12), (u - 0.655) * ctx.beatSeconds, { seed: 486, count: 22, colors: [WATER, 0xd0ebff], speed: 2, up: 2.6, life: 0.5, size: 0.07 });
      }
    },

    drawHud(hud, u) {
      if (u < 0.1 || u > 0.72) return;
      hud.badge(`${(measured.seconds * seg(u, 0.16, walkTo)).toFixed(1)} seconds`, { GOOD: '#2f9e44', BARELY: '#e8890c', FAIL: '#c92a2a' }[outcome], clamp01((u - 0.1) * 12));
    },
  };
}
