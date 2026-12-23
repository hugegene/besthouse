// The "mattress delivery" animations: two movers carry a king mattress on its edge to the
// worst bedroom. GOOD: it sails onto the bed like a frisbee and a mover is asleep on it at
// once. BARELY: it bends like a banana to get round the tight spot, then pops straight.
// FAIL: it jams, folds into a taco, springs back and launches both movers out of the front
// door. update(u) receives u from 0 to 1 across the beat and sets everything from scratch.

import * as THREE from 'three';
import { toWorld } from '../../../skills/besthouse/lib/model/houseScene.js';
import { fixtureAxes, roomAt } from '../../../skills/besthouse/lib/schema/geometry.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, easeIn, lerp, clamp01, rnd, easeOutBack } from '../fx.js';
import { lerpAngle, smoothed } from '../route.js';
import { makeMattress, poseMattress } from '../props.js';

export function createMattressDelivery(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const fx = ctx.fx;
  const { length, height, thickness } = cues.size;

  // The planned route: [x, y, angle of the long side]. Smooth it, and make the angle continuous
  // (a mattress turned half a circle is the same mattress).
  const raw = cues.route.map((r) => [...r]);
  for (let i = 1; i < raw.length; i++) while (Math.abs(raw[i][2] - raw[i - 1][2]) > Math.PI / 2) raw[i][2] += raw[i][2] < raw[i - 1][2] ? Math.PI : -Math.PI;
  const N = raw.length;
  const route = raw.map((_, i) => {
    let x = 0, y = 0, th = 0, n = 0;
    for (let k = Math.max(0, i - 3); k <= Math.min(N - 1, i + 3); k++) { x += raw[k][0]; y += raw[k][1]; th += raw[k][2]; n++; }
    return i === 0 || i === N - 1 ? raw[i] : [x / n, y / n, th / n];
  });
  // "Effort" along the route: meters moved plus a little for every turn, so the speed looks even.
  const cum = [0];
  for (let i = 1; i < N; i++) cum.push(cum[i - 1] + Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]) + 0.35 * Math.abs(route[i][2] - route[i - 1][2]));
  const total = cum[N - 1] || 1;
  const indexAt = (q) => { // route index at share q (0..1) of the effort
    const want = clamp01(q) * total;
    let i = 1;
    while (i < N - 1 && cum[i] < want) i++;
    return i - 1 + (want - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  };
  const shareAt = (index) => cum[Math.max(0, Math.min(N - 1, Math.round(index)))] / total;
  const poseAt = (s) => {
    s = Math.max(0, Math.min(N - 1, s));
    const i = Math.min(N - 2, Math.floor(s)), t = s - i;
    return [lerp(route[i][0], route[i + 1][0], t), lerp(route[i][1], route[i + 1][1], t), lerp(route[i][2], route[i + 1][2], t)];
  };

  const mattress = makeMattress(length, height, thickness);
  const movers = [makeBean({ color: 0x7950f2, cap: 0xffd43b }), makeBean({ color: 0x7950f2, cap: 0xffd43b })];
  ctx.scene.add(mattress, ...movers);

  // Where it ends up: lying on the bed, long side along the bed's length.
  const bed = cues.bed || { at: cues.target, rotation: 0 };
  const bedFront = fixtureAxes(bed).front;
  const bedTheta = Math.atan2(bedFront[1], bedFront[0]);
  const bedTop = 0.55 + thickness / 2;
  const carryH = height / 2 + 0.12;
  const last = route[N - 1];
  const endTheta = last[2] + (((((bedTheta - last[2]) % Math.PI) + 1.5 * Math.PI) % Math.PI) - Math.PI / 2); // nearest way round

  const tightQ = shareAt(cues.tightIndex);
  const jamQ = shareAt(cues.jamIndex >= 0 ? Math.max(2, cues.jamIndex - 2) : cues.tightIndex);
  const stampAt = outcome === 'GOOD' ? 0.72 : 0.7;
  const spare = measured.spareCm;
  let shakeNow = 0;

  const captions = {
    GOOD: `${spare} cm to spare. Sails straight in.`,
    BARELY: `${Math.abs(spare)} cm too tight. Bend it like a banana.`,
    FAIL: `${Math.abs(spare)} cm too tight. Sleeping on the sofa tonight.`,
  };

  // Share of the route covered at moment u.
  function travelled(u) {
    if (outcome === 'GOOD') return easeInOut(seg(u, 0.04, 0.56));
    if (outcome === 'BARELY') {
      const a = Math.max(0.05, tightQ - 0.07), b = Math.min(0.97, tightQ + 0.07);
      if (u < 0.34) return easeInOut(seg(u, 0.04, 0.34)) * a;
      if (u < 0.62) return lerp(a, b, seg(u, 0.34, 0.62));
      return lerp(b, 1, easeOut(seg(u, 0.62, 0.76)));
    }
    return easeOut(seg(u, 0.04, 0.36)) * jamQ;
  }
  const centerAt = (u) => {
    const p = poseAt(indexAt(travelled(u)));
    const drop = outcome === 'GOOD' ? easeInOut(seg(u, 0.56, 0.7)) : outcome === 'BARELY' ? easeInOut(seg(u, 0.78, 0.9)) : 0;
    return [lerp(p[0], bed.at[0], drop), lerp(p[1], bed.at[1], drop)];
  };

  // A mover holds one end of the mattress, standing just beyond it; if a wall is in the
  // way there, the mover steps to the side of the end instead.
  function holdSpot(x, y, theta, end, bendSide) {
    const dir = [Math.cos(theta) * end, Math.sin(theta) * end];
    const tip = [x + dir[0] * (length / 2), y + dir[1] * (length / 2)];
    const beyond = [tip[0] + dir[0] * 0.32, tip[1] + dir[1] * 0.32];
    const free = (p) => !roomAt(ctx.house.level, p) || ctx.placer.clearance(p) > 0.16;
    if (free(beyond)) return { at: beyond, face: Math.atan2(-dir[1], -dir[0]) };
    for (const side of [bendSide, -bendSide]) {
      const p = [tip[0] - dir[0] * 0.15 + -dir[1] * 0.42 * side, tip[1] - dir[1] * 0.15 + dir[0] * 0.42 * side];
      if (free(p)) return { at: p, face: Math.atan2(tip[1] - dir[1] * 0.15 - p[1], tip[0] - dir[0] * 0.15 - p[0]) };
    }
    return { at: beyond, face: Math.atan2(-dir[1], -dir[0]) };
  }

  return {
    id: scenario.id,
    title: 'MATTRESS DELIVERY',
    subtitle: 'a 2 m king mattress into the hardest bedroom',
    outcome,
    stampAt,
    caption: captions[outcome],
    focus: [...route.filter((_, i) => i % 8 === 0).map((r) => [r[0], r[1]]), bed.at],
    sounds: {
      GOOD: [{ u: 0.04, name: 'patter', span: 0.5, gain: 0.5 }, { u: 0.56, name: 'whoosh', span: 0.14 }, { u: 0.7, name: 'boing', gain: 0.7 }, { u: 0.8, name: 'ding' }],
      BARELY: [{ u: 0.04, name: 'patter', span: 0.3, gain: 0.5 }, { u: 0.34, name: 'squeak' }, { u: 0.46, name: 'squeak' }, { u: 0.62, name: 'boing' }, { u: 0.86, name: 'pop' }],
      FAIL: [{ u: 0.04, name: 'patter', span: 0.3, gain: 0.5 }, { u: 0.36, name: 'bonk' }, { u: 0.4, name: 'squeak', span: 0.16 }, { u: 0.56, name: 'boing' }, { u: 0.58, name: 'whoosh', span: 0.14 }, { u: 0.74, name: 'crash', gain: 0.6 }],
    }[outcome],

    setActive(on) {
      mattress.visible = on;
      for (const m of movers) m.visible = on;
    },

    shake() {
      return shakeNow;
    },

    view(u) {
      if (outcome === 'FAIL' && u > 0.56) {
        // follow the movers as they fly back out
        const k = easeInOut(seg(u, 0.56, 0.72));
        const c = centerAt(0.5), start = route[0];
        return { center: [lerp(c[0], (c[0] + start[0]) / 2, k), lerp(c[1], (c[1] + start[1]) / 2, k)], half: lerp(2.5, 3.6, k) };
      }
      return { center: smoothed(centerAt, u), half: 2.5 };
    },

    update(u, seconds) {
      const q = travelled(u);
      const s = indexAt(q);
      const [px, py, pth] = poseAt(s);
      let x = px, y = py, theta = pth, h = carryH, bend = 0, flat = 0, thin = 1, wobble = 0;
      const walking = q > 0 && q < 1;
      const stride = q * total * 8;
      shakeNow = 0;
      const poses = [{}, {}];
      let hold = true; // the movers are holding the mattress

      if (outcome === 'GOOD') {
        const toss = seg(u, 0.56, 0.7), fly = easeInOut(toss);
        x = lerp(px, bed.at[0], fly);
        y = lerp(py, bed.at[1], fly);
        theta = lerp(pth, endTheta + Math.PI * 2, fly);
        h = lerp(carryH, bedTop, fly) + 1.3 * Math.sin(Math.PI * toss);
        flat = easeInOut(seg(u, 0.58, 0.68));
        const landed = seg(u, 0.7, 0.82);
        h += 0.12 * Math.sin(Math.PI * landed) * (1 - landed);
        hold = toss === 0;
        if (!hold) {
          // one mover is asleep on the mattress almost before it lands, the other cheers
          const nap = easeInOut(seg(u, 0.66, 0.76));
          const from = holdSpot(px, py, pth, 1, 1).at;
          const lieAt = [bed.at[0] + bedFront[0] * 0.55, bed.at[1] + bedFront[1] * 0.55];
          poses[0] = {
            x: lerp(from[0], lieAt[0], nap), y: lerp(from[1], lieAt[1], nap), heading: lerpAngle(pth + Math.PI, bedTheta, nap),
            lift: lerp(0, bedTop + thickness / 2, nap) + 0.9 * Math.sin(Math.PI * nap), lean: -1.5 * nap, eyes: lerp(1, 0.25, nap), mouth: 0.3 * nap,
          };
          const other = holdSpot(px, py, pth, -1, 1);
          poses[1] = { x: other.at[0], y: other.at[1], heading: other.face, cheer: easeOut(seg(u, 0.6, 0.7)), lift: 0.12 * Math.abs(Math.sin(seconds * 9)) * seg(u, 0.7, 0.75), eyes: 1.1, mouth: 0.7 };
          if (nap >= 1) {
            for (let i = 0; i < 3; i++) {
              const age = (seconds * 0.9 + i / 3) % 1;
              fx.box(toWorld(bed.at[0] + 0.25 * age, bed.at[1] + 0.2 * age, bedTop + 0.75 + 0.9 * age), [0.1 + 0.1 * age, 0.1 + 0.1 * age, 0.025], 0xffffff, 0, 0.5, 0.2);
            }
          }
          fx.burst(toWorld(bed.at[0], bed.at[1], bedTop), (u - 0.7) * ctx.beatSeconds, { seed: 31, count: 14, colors: [0xffffff, 0xf1f3f5], speed: 1.6, up: 1.6, life: 0.5, size: 0.07 });
        }
      } else if (outcome === 'BARELY') {
        const squeeze = seg(u, 0.34, 0.62);
        const pop = seg(u, 0.62, 0.72);
        bend = 1.25 * Math.sin(Math.PI * Math.min(1, squeeze * 1.05)) ** 0.7 * (pop > 0 ? 0 : 1) + (pop > 0 ? -0.5 * Math.sin(pop * Math.PI * 3) * (1 - pop) : 0);
        thin = 1 - 0.3 * Math.sin(Math.PI * squeeze);
        wobble = squeeze > 0 && squeeze < 1 ? Math.sin(seconds * 40) * 0.025 : 0;
        shakeNow = squeeze > 0 && squeeze < 1 ? 0.012 : 0;
        const drop = easeInOut(seg(u, 0.78, 0.9));
        x = lerp(px, bed.at[0], drop);
        y = lerp(py, bed.at[1], drop);
        theta = lerp(pth, endTheta, drop);
        flat = drop;
        h = lerp(carryH, bedTop, drop) + 0.4 * Math.sin(Math.PI * drop);
        hold = drop === 0;
        if (squeeze > 0 && squeeze < 1) {
          // sparks where it rubs
          for (let i = 0; i < 6; i++) {
            const age = (seconds * 5 + rnd(33, i)) % 1, a = rnd(34, i + Math.floor(seconds * 5)) * 6.28;
            fx.box(toWorld(px + Math.cos(a) * 0.5 * age, py + Math.sin(a) * 0.5 * age, 1.2 + 0.6 * age - age * age), [0.06, 0.02, 0.02], 0xffd43b, a, a * 2, a * 3);
          }
        }
        if (!hold) {
          for (const [i, end] of [[0, 1], [1, -1]]) {
            const spot = holdSpot(px, py, pth, end, 1);
            poses[i] = { x: spot.at[0], y: spot.at[1], heading: spot.face, squash: 1 - 0.4 * drop, lean: 0.2 * drop, eyes: 0.6, mouth: 0.8, tint: 0xff6b6b, tintAmount: 0.5 };
            // sweat
            for (let k = 0; k < 4; k++) {
              const age = (seconds * 2 + k / 4 + i * 0.3) % 1, a = rnd(35 + i, k) * 6.28;
              fx.sphere(toWorld(spot.at[0] + Math.cos(a) * 0.35 * age, spot.at[1] + Math.sin(a) * 0.35 * age, 1.1 - 0.9 * age * age), [0.03, 0.045, 0.03], 0x74c0fc);
            }
          }
        }
      } else {
        const push = seg(u, 0.36, 0.56);
        const spring = seg(u, 0.56, 0.66);
        bend = spring > 0 ? 2.5 * (1 - easeOut(clamp01(spring * 2.5))) - 0.45 * Math.sin(spring * Math.PI * 4) * (1 - spring) : 2.5 * easeIn(push);
        wobble = push > 0 && spring === 0 ? Math.sin(seconds * 45) * 0.02 : 0.05 * Math.sin(seconds * 14) * (1 - seg(u, 0.66, 1)) * (spring > 0 ? 1 : 0);
        shakeNow = push > 0 && spring === 0 ? 0.015 : spring > 0 && spring < 0.4 ? 0.05 : 0;
        hold = spring === 0;
        if (!hold) {
          // both movers fly back along the route and out of the front door
          const fly = seg(u, 0.56, 0.74), landed = seg(u, 0.74, 0.84);
          movers.forEach((_, i) => {
            const backTo = Math.max(0, 0.02 + 0.04 * i);
            const at = poseAt(indexAt(lerp(jamQ - 0.05 - 0.05 * i, backTo, easeOut(fly))));
            const side = (i ? 1 : -1) * 0.35 * fly;
            const dirOut = [route[0][0] - route[4][0], route[0][1] - route[4][1]];
            const len = Math.hypot(dirOut[0], dirOut[1]) || 1;
            poses[i] = {
              x: at[0] + (-dirOut[1] / len) * side, y: at[1] + (dirOut[0] / len) * side,
              heading: Math.atan2(dirOut[1], dirOut[0]) + Math.PI + fly * 9 * (i ? 1 : -1) * (1 - landed),
              lift: (1.5 + 0.4 * i) * Math.sin(Math.PI * fly) + 0.02, lean: lerp(-0.6, -1.5, fly), eyes: lerp(1.9, 0.4, landed), mouth: lerp(1, 0.3, landed),
              cheer: 1 - landed,
            };
            if (landed > 0) {
              for (let k = 0; k < 3; k++) {
                const a = seconds * 6 + (k * Math.PI * 2) / 3 + i;
                fx.box(toWorld(poses[i].x + Math.cos(a) * 0.3, poses[i].y + Math.sin(a) * 0.3, 0.75), [0.08, 0.08, 0.02], 0xffd43b, 0, a, 0.785);
              }
            }
          });
          fx.burst(toWorld(px, py, 1.0), (u - 0.56) * ctx.beatSeconds, { seed: 37, count: 18, colors: [0xffffff, 0xf8f0e3, 0x8ecae6], speed: 3, up: 2.5, life: 0.6, size: 0.07 });
        }
      }

      poseMattress(mattress, { x, y, theta, h, bend, flat, thin, wobble });

      if (hold) {
        const strain = outcome === 'GOOD' ? 0 : outcome === 'BARELY' ? seg(u, 0.34, 0.5) : seg(u, 0.36, 0.5);
        for (const [i, end] of [[0, 1], [1, -1]]) {
          const spot = holdSpot(x, y, theta, end, 1);
          // in the taco, the back mover is wrapped inside the fold
          const wrap = outcome === 'FAIL' && i === 1 ? easeIn(seg(u, 0.4, 0.56)) : 0;
          poses[i] = {
            x: lerp(spot.at[0], x, wrap * 0.7), y: lerp(spot.at[1], y, wrap * 0.7), heading: spot.face,
            stride: stride + i * 1.6, step: walking && strain === 0 ? 0.9 : 0.25 * strain, bounce: outcome === 'GOOD' ? 0.09 : 0.04,
            reach: 1, lean: 0.12 + 0.4 * strain, eyes: 1 + 0.6 * strain, mouth: 0.2 + 0.7 * strain,
            tint: 0xff6b6b, tintAmount: 0.55 * strain, squash: 1 - 0.25 * wrap,
          };
        }
      }
      movers.forEach((m, i) => poseBean(m, poses[i]));
      // the launched movers spin head over heels
      if (outcome === 'FAIL' && !hold) {
        const fly = seg(u, 0.56, 0.74);
        movers.forEach((m, i) => { m.rotation.x = fly < 1 ? fly * Math.PI * 4 * (i ? 1 : -1) : 0; });
      } else movers.forEach((m) => { m.rotation.x = 0; });
    },

    drawHud(hud, u) {
      if (u < 0.1 || u > stampAt + 0.02) return;
      const text = spare >= 0 ? `${spare} cm spare` : `${Math.abs(spare)} cm too tight`;
      hud.badge(text, outcome === 'GOOD' ? '#2f9e44' : outcome === 'BARELY' ? '#e8890c' : '#c92a2a', clamp01((u - 0.1) * 12));
    },
  };
}
