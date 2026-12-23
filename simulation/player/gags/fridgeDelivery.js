// The "refrigerator delivery" animations: GOOD glides in, BARELY squeezes through and comes
// out thinner, FAIL wedges in the doorway, takes a run-up and bursts through wearing the
// door frame. update(u) receives u from 0 to 1 across the beat and sets everything from scratch.

import * as THREE from 'three';
import { toWorld, addBox, PALETTE } from '../../../skills/besthouse/lib/model/houseScene.js';
import { distPointSegment, pointInFixture, roomAt } from '../../../skills/besthouse/lib/schema/geometry.js';
import { NON_BLOCKING_FIXTURES } from '../../../skills/besthouse/lib/schema/defaults.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, easeIn, lerp, clamp01, rnd } from '../fx.js';

export function createFridgeDelivery(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const fridge = ctx.house.refrigerator.object;
  const homePos = fridge.position.clone(), homeRot = fridge.rotation.y;
  const hx = cues.size.width / 2, hy = cues.size.depth / 2;

  // Smooth the planned route a little so the motion does not look like a staircase.
  const raw = cues.route, N = raw.length;
  const route = raw.map((_, i) => {
    let x = 0, y = 0, th = 0, n = 0;
    for (let k = Math.max(0, i - 3); k <= Math.min(N - 1, i + 3); k++) { x += raw[k][0]; y += raw[k][1]; th += raw[k][2]; n++; }
    return i === 0 || i === N - 1 ? raw[i] : [x / n, y / n, th / n];
  });
  const poseAt = (s) => {
    s = Math.max(0, Math.min(N - 1, s));
    const i = Math.min(N - 2, Math.floor(s)), t = s - i;
    return [lerp(route[i][0], route[i + 1][0], t), lerp(route[i][1], route[i + 1][1], t), lerp(route[i][2], route[i + 1][2], t)];
  };
  const travelDir = (s) => {
    const a = poseAt(s - 4), b = poseAt(s + 4);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  };

  // Where the refrigerator ends up: its spot, turned the nearest way round from the route's end.
  const spot = cues.spot;
  const spotRot = (spot.rotation * Math.PI) / 180;
  const last = route[N - 1];
  const spotTheta = last[2] + (((((spotRot - last[2]) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);

  const pusher = makeBean({ color: 0x4c6ef5, cap: 0xffd43b });
  const puller = makeBean({ color: 0x4c6ef5, cap: 0xffd43b });
  ctx.scene.add(pusher, puller);

  // The doorway at the tight spot, if the tight spot is a doorway.
  const door = cues.tightDoor ? ctx.house.doors.get(cues.tightDoor) : null;
  const doorAt = door ? door.record.at : null;

  // FAIL: a copy of the door frame that ends up stuck around the refrigerator.
  const collar = new THREE.Group();
  if (door && door.frame) {
    const w = cues.size.width + 0.16, h = 1.5, post = 0.08;
    const color = door.record.id === ctx.houseData.entrance ? PALETTE.entranceFrame : PALETTE.frame;
    addBox(collar, post, h, 0.14, color, -w / 2, 0, 0);
    addBox(collar, post, h, 0.14, color, w / 2, 0, 0);
    addBox(collar, w + post, post, 0.14, color, 0, h / 2, 0);
    addBox(collar, w + post, post, 0.14, color, 0, -h / 2, 0);
    collar.position.set(0, 1.05, 0);
    collar.rotation.x = Math.PI / 2 - 0.35;
    fridge.add(collar);
  }
  collar.visible = false;

  // The moment on the route when the refrigerator is in the middle of the tight doorway.
  let tight = cues.tightIndex;
  if (doorAt) {
    let nearest = Infinity;
    route.forEach((r, i) => {
      const d = Math.hypot(r[0] - doorAt[0], r[1] - doorAt[1]);
      if (d < nearest) { nearest = d; tight = i; }
    });
  }
  const jam = cues.jamIndex >= 0 ? Math.max(1, cues.jamIndex - 1) : tight;
  const stampAt = outcome === 'GOOD' ? 0.72 : 0.7;
  const spare = measured.spareCm;
  const doorCm = measured.tightSpot.doorWidth ? Math.round(measured.tightSpot.doorWidth * 100) : null;
  const widthCm = Math.round(cues.size.depth * 100);
  let shakeNow = 0;

  const captions = {
    GOOD: `${spare} cm to spare`,
    BARELY: `Only ${spare} cm to spare`,
    FAIL: `${Math.abs(spare)} cm too wide for the door`,
  };

  // How far along the route the refrigerator is at moment u (s, a route index), and how far
  // into its final slide into place (place, 0..1). The camera uses this too.
  function progress(u) {
    let s = 0, place = 0;
    if (outcome === 'GOOD') {
      s = easeInOut(seg(u, 0.04, 0.62)) * (N - 1);
      place = easeInOut(seg(u, 0.62, 0.74));
    } else if (outcome === 'BARELY') {
      const a0 = Math.max(0, tight - 12), a1 = Math.min(N - 1, tight + 12), a2 = Math.min(N - 1, a1 + 10);
      const squeeze = seg(u, 0.26, 0.56), pop = easeOut(seg(u, 0.56, 0.6)), rest = easeInOut(seg(u, 0.6, 0.8));
      s = easeInOut(seg(u, 0.04, 0.26)) * a0;
      if (squeeze > 0) s = lerp(a0, a1, squeeze + 0.03 * Math.sin(squeeze * 38));
      if (pop > 0) s = lerp(a1, a2, pop);
      if (rest > 0) s = lerp(a2, N - 1, rest);
      place = easeInOut(seg(u, 0.8, 0.88));
    } else {
      const back = Math.max(0, jam - 30);
      const bonk = seg(u, 0.24, 0.34), windUp = easeInOut(seg(u, 0.34, 0.5)), charge = easeIn(seg(u, 0.5, 0.6));
      s = easeIn(seg(u, 0.04, 0.24)) * jam;
      if (bonk > 0) s = jam - 7 * Math.sin(Math.PI * bonk) * (1 - bonk);
      if (windUp > 0) s = lerp(jam, back, windUp);
      if (charge > 0) s = lerp(back, jam, charge);
      if (u >= 0.6) s = lerp(jam, N - 1, easeOut(seg(u, 0.6, 0.8)));
      place = easeInOut(seg(u, 0.8, 0.9));
    }
    return { s, place };
  }
  const centerAt = (u) => {
    const { s, place } = progress(u);
    const p = poseAt(s);
    return [lerp(p[0], spot.at[0], place), lerp(p[1], spot.at[1], place)];
  };

  function reset() {
    fridge.position.copy(homePos);
    fridge.rotation.set(0, homeRot, 0);
    fridge.scale.set(1, 1, 1);
    collar.visible = false;
    if (door) {
      if (door.frame) door.frame.visible = true;
      for (const j of door.jambs) { j.mesh.scale.x = 1; j.mesh.position.copy(j.home); }
      if (door.over) door.over.scale.x = 1;
    }
  }

  // Where the two movers stand once the refrigerator is in place: side by side in front of it.
  const frontDir = [Math.sin(spotRot), -Math.cos(spotRot)], acrossDir = [Math.cos(spotRot), Math.sin(spotRot)];
  const ideal = [-1, 1].map((side) => [
    spot.at[0] + frontDir[0] * (hy + 0.6) + acrossDir[0] * 0.5 * side,
    spot.at[1] + frontDir[1] * (hy + 0.6) + acrossDir[1] * 0.5 * side,
  ]);
  // Each mover takes the free patch of floor nearest to that ideal place: in the same room,
  // off the furniture, and far enough from every wall that they do not poke through it.
  const level = ctx.house.level, wallList = ctx.house.info.walls, spotRoom = roomAt(level, spot.at);
  const standingRoom = (p) => {
    const room = roomAt(level, p);
    if (!room || (spotRoom && room !== spotRoom)) return -1;
    for (const f of level.fixtures) if (!NON_BLOCKING_FIXTURES.has(f.type) && pointInFixture(p, f, 0.32)) return -1;
    let d = Infinity;
    for (const w of wallList) d = Math.min(d, distPointSegment(p, w.a, w.b));
    return d;
  };
  const patches = [];
  for (let f = hy + 0.45; f <= hy + 1.5; f += 0.1) {
    for (let a = -1.4; a <= 1.4001; a += 0.1) {
      const q = [spot.at[0] + frontDir[0] * f + acrossDir[0] * a, spot.at[1] + frontDir[1] * f + acrossDir[1] * a];
      patches.push({ at: q, room: standingRoom(q) });
    }
  }
  const admire = [];
  for (const want of ideal) {
    let best = null, bestScore = Infinity;
    for (const need of [0.5, 0.38]) {
      for (const c of patches) {
        if (c.room < need) continue;
        if (admire.length && Math.hypot(c.at[0] - admire[0][0], c.at[1] - admire[0][1]) < 0.8) continue;
        const score = Math.hypot(c.at[0] - want[0], c.at[1] - want[1]);
        if (score < bestScore) { bestScore = score; best = c.at; }
      }
      if (best) break;
    }
    admire.push(best || want);
  }
  const faceSpot = admire.map((q) => Math.atan2(spot.at[1] - q[1], spot.at[0] - q[0]));
  const turn = (a, b, t) => a + (((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * t;

  return {
    id: scenario.id,
    title: 'FRIDGE DELIVERY',
    subtitle: doorCm ? `Fridge ${widthCm} cm · tightest door ${doorCm} cm` : `Fridge ${widthCm} cm wide`,
    outcome,
    stampAt,
    caption: captions[outcome],
    focus: [...raw.filter((_, i) => i % 6 === 0).map((p) => [p[0], p[1]]), spot.at],
    // Sound cues: u is the moment in the beat, span is how long the sound lasts (in beats).
    sounds: {
      GOOD: [{ u: 0.04, name: 'roll', span: 0.58 }, { u: 0.74, name: 'ding' }],
      BARELY: [{ u: 0.04, name: 'roll', span: 0.22 }, { u: 0.26, name: 'squeak', span: 0.3 }, { u: 0.56, name: 'pop' }, { u: 0.6, name: 'roll', span: 0.2 }, { u: 0.88, name: 'bonk', gain: 0.4 }],
      FAIL: [{ u: 0.04, name: 'roll', span: 0.2 }, { u: 0.24, name: 'bonk' }, { u: 0.34, name: 'rev', span: 0.16 }, { u: 0.5, name: 'whoosh', span: 0.1 }, { u: 0.6, name: 'crash' }],
    }[outcome],

    setActive(on) {
      pusher.visible = on;
      puller.visible = on;
      if (!on) reset();
    },

    shake() {
      return shakeNow;
    },

    // The patch of floor the camera should frame at moment u.
    view(u) {
      let x = 0, y = 0;
      for (const du of [-0.08, -0.04, 0, 0.04, 0.08]) {
        const p = centerAt(clamp01(u + du));
        x += p[0] / 5;
        y += p[1] / 5;
      }
      return { center: [x, y], half: 2.1 };
    },

    update(u, seconds) {
      const fx = ctx.fx;
      reset();
      shakeNow = 0;
      const { s, place } = progress(u);
      let lift = 0, tilt = 0, jitter = 0, sweating = false;
      let across = 1, tall = 1; // squeeze of the refrigerator across its travel direction, and its height
      let pushPose = {}, pullPose = {};

      if (outcome === 'GOOD') {
        const party = seg(u, 0.74, 1);
        const moving = u > 0.04 && u < 0.62 ? 1 : 0;
        lift = 0.07 * Math.abs(Math.sin(seconds * 11)) * (party > 0 ? 1 : 0);
        pushPose = { stride: s * 0.6, step: moving, bounce: 0.05, lean: 0.12 * moving, reach: 1 - party, cheer: party > 0 ? 1 : 0, lift: party > 0 ? 0.3 * Math.abs(Math.sin(seconds * 10)) : 0, eyes: 1 };
        pullPose = { stride: -s * 0.6, step: moving * 0.5, bounce: 0, lean: -0.1 * moving, reach: 1 - party, cheer: party > 0 ? 1 : 0, lift: party > 0 ? 0.3 * Math.abs(Math.sin(seconds * 10 + 1.5)) : 0, eyes: 1 };
        if (party > 0) {
          // the light inside pings on
          const front = spotRot;
          for (let i = 0; i < 9; i++) {
            const a = rnd(11, i) * 6.28 + seconds * 2, tw = 0.5 + 0.5 * Math.sin(seconds * 10 + i * 1.9);
            fx.box(toWorld(spot.at[0] + Math.sin(front) * 0.5 + Math.cos(a) * 0.6, spot.at[1] - Math.cos(front) * 0.5 + Math.sin(a) * 0.3, 0.6 + 1.3 * rnd(12, i)), [0.1 * tw, 0.1 * tw, 0.02], 0xffe066, 0, a, 0.785);
          }
        }
      } else if (outcome === 'BARELY') {
        const squeeze = seg(u, 0.26, 0.56);
        const pop = easeOut(seg(u, 0.56, 0.6));
        const done = seg(u, 0.88, 1); // the movers slump on the spot, worn out (they stay inside their own floor space, so they never poke through a wall)
        const squeezing = squeeze > 0 && squeeze < 1;
        const wobble = pop > 0 ? Math.exp(-seg(u, 0.56, 0.8) * 5) * Math.sin(seconds * 34) * 0.1 : 0;
        across = squeezing ? lerp(1, 0.78, Math.sin(Math.PI * Math.min(1, squeeze * 1.2) * 0.5)) : pop > 0 ? 0.86 + wobble : 1;
        tall = squeezing ? lerp(1, 1.14, squeeze) : pop > 0 ? 1.1 - wobble : 1;
        jitter = squeezing ? Math.sin(seconds * 60) * 0.012 : 0;
        const effort = squeezing ? 1 : 0;
        pushPose = { stride: s * 0.6 + (squeezing ? seconds * 22 : 0), step: done > 0 ? 0 : 1, bounce: 0.05, lean: done > 0 ? 0.3 * easeOut(done) : 0.14 + 0.45 * effort, squash: lerp(1, 0.55, easeOut(done)), reach: done > 0 ? 0 : 1, eyes: done > 0 ? 0.45 : 1 + 0.5 * effort, mouth: done > 0 ? 0.8 : effort, tint: 0xff6b6b, tintAmount: 0.5 * effort };
        pullPose = { stride: -s * 0.6 - (squeezing ? seconds * 22 : 0), step: done > 0 ? 0 : 0.8, bounce: 0.04, lean: done > 0 ? 0.2 * easeOut(done) : -0.1 - 0.4 * effort, roll: 0.25 * easeOut(done), squash: lerp(1, 0.6, easeOut(done)), reach: done > 0 ? 0 : 1, eyes: done > 0 ? 0.45 : 1 + 0.5 * effort, mouth: done > 0 ? 0.8 : effort, tint: 0xff6b6b, tintAmount: 0.5 * effort };
        if (squeezing) {
          const here = poseAt(s);
          const contact = doorAt || [here[0], here[1]];
          const dirD = door ? door.record.dir : [0, 0];
          for (const side of [-1, 1]) {
            const o = toWorld(contact[0] + dirD[0] * side * (door ? door.record.width / 2 : 0.4), contact[1] + dirD[1] * side * (door ? door.record.width / 2 : 0.4), 0.9);
            for (let k = 0; k < 3; k++) fx.burst(o, ((seconds * 3 + k / 3 + side * 0.2) % 1) * 0.3, { seed: 40 + k + side, count: 6, colors: [0xffd43b, 0xfff3bf, 0xff922b], speed: 2.4, up: 2.2, life: 0.3, size: 0.045, stretch: 2.5 });
          }
          sweating = true;
        }
      } else {
        const bonk = seg(u, 0.24, 0.34);
        const windUp = easeInOut(seg(u, 0.34, 0.5));
        const charge = easeIn(seg(u, 0.5, 0.6));
        const hit = u >= 0.6;
        jitter = bonk > 0 && bonk < 1 ? Math.sin(seconds * 55) * 0.02 * (1 - bonk) : 0;
        tilt = hit ? 0.3 * Math.sin(seconds * 13) * Math.exp(-seg(u, 0.6, 1) * 3) + 0.14 * place : 0;
        across = bonk > 0 && bonk < 0.5 ? 1 - 0.12 * Math.sin(Math.PI * bonk * 2) : 1;
        shakeNow = (bonk > 0 && bonk < 0.4 ? 0.06 * (1 - bonk / 0.4) : 0) + (hit ? 0.28 * Math.exp(-(u - 0.6) * 16) : 0);
        const dizzy = hit ? seg(u, 0.6, 0.72) : 0;
        pushPose = { stride: s * 0.6, step: hit ? 0 : 1, bounce: 0.06, lean: hit ? 1.5 * easeOut(dizzy) : windUp > 0 && charge === 0 ? -0.2 : 0.2 + 0.4 * (charge > 0 ? 1 : 0), reach: hit ? 0 : 1, eyes: bonk > 0 && windUp === 0 ? 1.7 : 1.2, mouth: charge > 0 && !hit ? 1 : 0.2 };
        pullPose = { stride: -s * 0.6, step: hit ? 0 : 0.8, bounce: 0.05, lean: hit ? -1.4 * easeOut(dizzy) : -0.1, reach: hit ? 0 : 1, eyes: bonk > 0 && windUp === 0 ? 1.7 : 1.2, mouth: charge > 0 && !hit ? 1 : 0.2, cheer: hit ? 1 : 0 };

        const here = poseAt(jam);
        const at = doorAt || [here[0], here[1]];
        if (bonk > 0 && bonk < 1) fx.burst(toWorld(at[0], at[1], 1.2), bonk * 0.35, { seed: 61, count: 10, colors: [0xffd43b, 0xfff3bf], speed: 2.5, up: 2, life: 0.35, size: 0.06, stretch: 2 });
        if (hit) {
          const age = (u - 0.6) * ctx.beatSeconds;
          if (door) {
            // the doorway is now a refrigerator-shaped hole
            const widen = 0.26 * easeOut(clamp01(age / 0.06));
            for (const j of door.jambs) {
              const cut = Math.min(widen, j.length - 0.02);
              j.mesh.scale.x = (j.length - cut) / j.length;
              j.mesh.position.copy(j.home).add(toWorld(j.away[0], j.away[1], 0).multiplyScalar(cut / 2));
            }
            if (door.over) door.over.scale.x = 1 + (2 * widen) / door.record.width; // the wall above still spans the wider hole
            if (door.frame) door.frame.visible = false;
            collar.visible = true;
          }
          fx.burst(toWorld(at[0], at[1], 0.9), age, { seed: 70, count: 34, colors: [0xfdf9f1, 0xe9e2d5, 0xcfc8ba, 0x9a6a44], speed: 3.4, up: 3.6, life: 1, size: 0.13, rest: true });
          fx.cloud(toWorld(at[0], at[1], 0.4), age, { seed: 71, count: 18, colors: [0xf1ede4, 0xe2dccf], spread: 1.3, rise: 0.9, life: Math.max(0.8, ctx.beatSeconds * 0.35), size: 0.3 });
        }
      }

      // Put the refrigerator where the timeline says.
      const p = poseAt(s);
      const dir = travelDir(s);
      const x = lerp(p[0], spot.at[0], place), y = lerp(p[1], spot.at[1], place), theta = lerp(p[2], spotTheta, place);
      const perp = [-dir[1], dir[0]];
      fridge.position.copy(toWorld(x + perp[0] * jitter, y + perp[1] * jitter, lift));
      fridge.rotation.set(0, theta, tilt);
      // Which of the refrigerator's own axes lies across the direction of travel?
      const alongLocalX = Math.abs(dir[0] * Math.cos(theta) + dir[1] * Math.sin(theta)) > 0.707;
      fridge.scale.set(alongLocalX ? 1 : across, tall, alongLocalX ? across : 1);
      const ext = Math.abs(dir[0] * Math.cos(theta) + dir[1] * Math.sin(theta)) * hx + Math.abs(-dir[0] * Math.sin(theta) + dir[1] * Math.cos(theta)) * hy;
      const gap = ext + 0.36, facing = Math.atan2(dir[1], dir[0]);
      let pushAt = [p[0] - dir[0] * gap, p[1] - dir[1] * gap], pullAt = [p[0] + dir[0] * gap, p[1] + dir[1] * gap];
      let pushFace = facing, pullFace = facing + Math.PI;
      if (outcome === 'FAIL' && u >= 0.6) {
        // Both movers are left behind at the doorway: one flat on his face, one thrown clear.
        const j = poseAt(jam), jd = travelDir(jam), k = seg(u, 0.6, 0.76);
        const side = [-jd[1], jd[0]];
        pushAt = [j[0] - jd[0] * (gap - 0.5 * easeOut(k)), j[1] - jd[1] * (gap - 0.5 * easeOut(k))];
        pullAt = [j[0] + jd[0] * (gap + 0.9 * easeOut(k)) + side[0] * 0.8 * easeOut(k), j[1] + jd[1] * (gap + 0.9 * easeOut(k)) + side[1] * 0.8 * easeOut(k)];
        pushFace = Math.atan2(jd[1], jd[0]);
        pullFace = pushFace + Math.PI + 2.5 * easeOut(k);
        pullPose.lift = 0.7 * Math.sin(Math.PI * k);
      } else if (place > 0) {
        pushAt = [lerp(pushAt[0], admire[0][0], place), lerp(pushAt[1], admire[0][1], place)];
        pullAt = [lerp(pullAt[0], admire[1][0], place), lerp(pullAt[1], admire[1][1], place)];
        pushFace = turn(pushFace, faceSpot[0], place);
        pullFace = turn(pullFace, faceSpot[1], place);
      }
      poseBean(pusher, { x: pushAt[0], y: pushAt[1], heading: pushFace, ...pushPose });
      poseBean(puller, { x: pullAt[0], y: pullAt[1], heading: pullFace, ...pullPose });
      if (sweating) {
        for (let i = 0; i < 6; i++) {
          const age = (seconds * 2.5 + i / 6) % 1, a = rnd(17, i) * 6.28;
          fx.sphere(toWorld(pushAt[0] + Math.cos(a) * age * 0.5, pushAt[1] + Math.sin(a) * age * 0.5, 1.3 + 0.4 * Math.sin(Math.PI * age)), [0.035, 0.05, 0.035], 0x74c0fc);
        }
      }

      // dots on the floor showing the way still to go
      for (let k = Math.ceil(s / 7) * 7 + 12; k < N; k += 7) fx.box(toWorld(route[k][0], route[k][1], 0.03), [0.11, 0.02, 0.11], 0xffffff, 0, 0.785, 0);
    },

    drawHud() {},
  };
}
