// The "air-conditioner access" animations, played at the worst-placed outdoor unit.
// GOOD: the technician strolls up, fixes it with one tap and takes a selfie. BARELY: climbs
// through the window onto a ledge with a railing and clings to it, or hangs over a yard's low
// wall on a safety rope. FAIL: climbs out of the window, tiptoes along a ledge with no railing,
// slips, and falls a very long way until a parachute opens (nobody is hurt in this cartoon).
// update(u) receives u from 0 to 1 across the beat and sets everything from scratch.

import * as THREE from 'three';
import { toWorld, addBox, mat } from '../../../skills/besthouse/lib/model/houseScene.js';
import { distPointSegment, distPointFixture, pointInPolygon, airconLedge } from '../../../skills/besthouse/lib/schema/geometry.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, easeIn, lerp, clamp01, rnd, easeOutBack } from '../fx.js';
import { lerpAngle } from '../route.js';
import { makeRope, stretchBetween, makeParachute, addToolbox } from '../props.js';

export function createAircon(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const fx = ctx.fx;
  const b = ctx.house.bounds;
  const unit = cues.unit, access = cues.access || { kind: 'stand', at: unit.at };
  const unitObject = (ctx.house.fixtures.find((f) => f.fixture.type === 'aircon_outdoor_unit' && f.fixture.at[0] === unit.at[0] && f.fixture.at[1] === unit.at[1]) || {}).object || null;
  const unitHome = unitObject ? unitObject.position.clone() : null;

  // "Out": the direction pointing away from the home at the unit.
  let outv = cues.outward;
  if (!outv) {
    const dx = unit.at[0] - (b.minX + b.maxX) / 2, dy = unit.at[1] - (b.minY + b.maxY) / 2;
    outv = Math.abs(dx) * (b.maxY - b.minY) > Math.abs(dy) * (b.maxX - b.minX) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1];
  }
  const along = [-outv[1], outv[0]];

  const tech = makeBean({ color: 0x339af0, cap: 0xfa5252 });
  addToolbox(tech);
  const rope = makeRope(0xe8590c, 0.035);
  const chute = makeParachute();
  const ledge = new THREE.Group();
  ctx.scene.add(tech, rope, chute, ledge);

  const kind = access.kind;
  const stampAt = 0.7;
  let shakeNow = 0, flash = 0;

  // ---- GOOD: where the technician stands, and where they walk in from
  let standAt = access.at || unit.at, walkFrom = standAt;
  if (outcome === 'GOOD') {
    if (kind !== 'stand') standAt = [unit.at[0] + outv[0] * 0.75, unit.at[1] + outv[1] * 0.75]; // on the ground or roof beside it
    const away = [standAt[0] - unit.at[0], standAt[1] - unit.at[1]];
    const len = Math.hypot(away[0], away[1]) || 1;
    const want = [standAt[0] + (away[0] / len) * 1.5, standAt[1] + (away[1] / len) * 1.5];
    walkFrom = kind === 'stand' ? ctx.placer.near(want, { need: 0.3, room: access.room, radius: 1.6 }) : [standAt[0] + along[0] * 1.8, standAt[1] + along[1] * 1.8];
  }

  // ---- BARELY: inside, by the window or railing, leaning out toward the unit
  let leanFrom = standAt, leanHeading = 0, anchor = standAt;
  const outLift = 0.62; // how high the technician's feet come off the floor when hanging out
  let openPane = null; // the glass of the window the technician climbs through
  if (outcome === 'BARELY' && kind !== 'ledge') {
    const toUnit = [unit.at[0] - access.at[0], unit.at[1] - access.at[1]];
    const len = Math.hypot(toUnit[0], toUnit[1]) || 1;
    const inward = kind === 'squeeze' ? [0, 0] : cues.outward ? [-outv[0], -outv[1]] : [-toUnit[0] / len, -toUnit[1] / len];
    const at = access.at;
    leanFrom = [at[0] + inward[0] * 0.3, at[1] + inward[1] * 0.3];
    if (kind === 'squeeze') leanFrom = ctx.placer.near(unit.at, { need: 0.12, room: access.room, radius: 1 });
    leanHeading = Math.atan2(unit.at[1] - leanFrom[1], unit.at[0] - leanFrom[0]);
    anchor = ctx.placer.near([leanFrom[0] + inward[0] * 1.3, leanFrom[1] + inward[1] * 1.3], { need: 0.2, radius: 1.2 });
  }

  // ---- FAIL: a narrow ledge along the outside wall, from the window side to the unit
  const wallPoint = cues.wallPoint || unit.at;
  let side = 1;
  if (access.at) side = (access.at[0] - wallPoint[0]) * along[0] + (access.at[1] - wallPoint[1]) * along[1] >= 0 ? 1 : -1;
  const limit = along[0] !== 0 ? (side * along[0] > 0 ? b.maxX - wallPoint[0] : wallPoint[0] - b.minX) : (side * along[1] > 0 ? b.maxY - wallPoint[1] : wallPoint[1] - b.minY);
  // The ledge runs from the window the technician climbs through to the unit. Only when that
  // window is on another wall does the walk start at a fixed distance.
  const offset = access.at ? Math.abs((access.at[0] - wallPoint[0]) * along[0] + (access.at[1] - wallPoint[1]) * along[1]) : 0;
  const sameWall = access.at && Math.abs((access.at[0] - wallPoint[0]) * outv[0] + (access.at[1] - wallPoint[1]) * outv[1]) < 0.3;
  const ledgeLen = sameWall ? Math.max(1.05, Math.min(5, offset + 0.35)) : Math.max(1.2, Math.min(3.4, limit - 0.15));
  const onLedge = (m) => [wallPoint[0] + along[0] * side * m + outv[0] * 0.24, wallPoint[1] + along[1] * side * m + outv[1] * 0.24];
  const slipAt = 0.75; // meters short of the unit
  if (outcome === 'GOOD' && kind === 'corridor' && ctx.sky) {
    // the outside corridor the technician walks in
    const floor = addBox(ledge, 5, 0.12, 1.3, 0xd9d4c7, 0, 0, 0);
    floor.position.copy(toWorld(standAt[0], standAt[1], -0.07));
    floor.rotation.y = Math.atan2(along[1], along[0]);
  }
  if (outcome === 'FAIL') {
    const plank = addBox(ledge, ledgeLen + 0.5, 0.06, 0.34, 0xb0a79a, 0, 0, 0);
    const midM = (ledgeLen - 0.5) / 2;
    const c = [wallPoint[0] + along[0] * side * midM + outv[0] * 0.22, wallPoint[1] + along[1] * side * midM + outv[1] * 0.22];
    plank.position.copy(toWorld(c[0], c[1], -0.03));
    plank.rotation.y = Math.atan2(along[1], along[0]);
  }
  const fallDepth = 15;
  // Where the technician is at moment u in FAIL: [x, y, height].
  function fallerAt(u) {
    const fromInside = sameWall && startIn;
    if (fromInside && u < 0.22) return climbTo(onLedge(ledgeLen), seg(u, 0.02, 0.22));
    const walk = easeInOut(seg(u, fromInside ? 0.22 : 0.08, 0.46));
    const m = lerp(ledgeLen, slipAt, walk);
    const p = onLedge(m);
    const slip = seg(u, 0.46, 0.52), fall = seg(u, 0.52, 0.8), drift = seg(u, 0.8, 1);
    const outBy = 0.5 * easeOut(slip) + 0.9 * fall + 0.3 * drift;
    const h = 0.25 * Math.sin(Math.PI * slip) - (fallDepth - 1.4) * Math.pow(fall, 1.7) - 1.4 * easeOut(drift);
    return [p[0] + outv[0] * outBy, p[1] + outv[1] * outBy, h];
  }

  const storey = cues.storey;
  const up = storey >= 2 ? `, ${storey} storeys up` : '';
  // ---- through a window: where the technician starts inside, the window, and its sill
  const viaWindow = kind === 'ledge' || kind === 'climb';
  let winAt = access.at, sill = 0.9, startIn = null, winOut = outv;
  if (viaWindow && access.at) {
    const win = ctx.house.windows.map((w) => ({ w, d: distPointSegment(access.at, w.record.a, w.record.b) })).sort((p, q) => p.d - q.d)[0];
    if (win && win.d < 0.3) {
      const r = win.w.record;
      sill = r.sill;
      openPane = win.w.pane;
      winOut = r.outward;
      const room = Math.max(0, r.width / 2 - 0.34);
      const m = Math.max(-room, Math.min(room, (access.at[0] - r.at[0]) * r.dir[0] + (access.at[1] - r.at[1]) * r.dir[1]));
      winAt = [r.at[0] + r.dir[0] * m, r.at[1] + r.dir[1] * m];
    }
    startIn = ctx.placer.near([winAt[0] - winOut[0] * 1.1, winAt[1] - winOut[1] * 1.1], { need: 0.24, room: access.room, radius: 1.3 });
  }
  // Up over the sill and down on the other side: [x, y, height] at k from 0 to 1.
  const climbTo = (to, k) => {
    const a = easeInOut(seg(k, 0, 0.5)), c = easeInOut(seg(k, 0.5, 1));
    const p = [lerp(lerp(startIn[0], winAt[0], a), to[0], c), lerp(lerp(startIn[1], winAt[1], a), to[1], c)];
    return [p[0], p[1], (sill + 0.08) * easeInOut(clamp01(k < 0.5 ? k / 0.42 : (1 - k) / 0.42))];
  };
  // BARELY on a ledge: the free spot on the ledge nearest to both the window and the unit.
  let ledgeSpot = null;
  if (kind === 'ledge') {
    const { outline } = airconLedge(ctx.house.level, ctx.house.info, ctx.house.level.fixtures.find((f) => f.type === 'aircon_outdoor_unit' && f.at[0] === unit.at[0] && f.at[1] === unit.at[1]));
    const fixture = { type: 'aircon_outdoor_unit', at: unit.at, rotation: unit.rotation };
    const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
    let best = Infinity;
    for (const need of [0.3, 0.2, 0.1]) {
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.05) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.05) {
        const p = [x, y];
        if (!pointInPolygon(p, outline) || outline.some((q, i) => distPointSegment(p, q, outline[(i + 1) % outline.length]) < need) || distPointFixture(p, fixture) < need) continue;
        const score = distPointFixture(p, fixture) + 0.3 * Math.hypot(p[0] - winAt[0], p[1] - winAt[1]);
        if (score < best) { best = score; ledgeSpot = p; }
      }
      if (ledgeSpot) break;
    }
    if (!ledgeSpot) ledgeSpot = [winAt[0] + winOut[0] * 0.4, winAt[1] + winOut[1] * 0.4];
  }
  const ledgeTechAt = (u) => climbTo(ledgeSpot, seg(u, 0.06, 0.42));

  const captions = {
    GOOD: `The technician ${kind === 'stand' ? 'stands beside the unit' : 'walks up to the unit'}. Fixed in one tap.`,
    BARELY: kind === 'squeeze' ? 'No room to stand beside the unit. Breathe in.' : kind === 'ledge' ? `Out of the window onto the ledge${up}. Hold the railing.` : `Leans over the wall to reach the unit${up}. Hold the rope.`,
    FAIL: `No railing${up}. Mind the gap.`,
  };

  return {
    id: scenario.id,
    title: 'AIR-CONDITIONER REPAIR',
    subtitle: 'reaching the outdoor unit',
    outcome,
    stampAt,
    caption: captions[outcome],
    focus: outcome === 'FAIL' ? [onLedge(ledgeLen), onLedge(0), unit.at, [unit.at[0] + outv[0] * 1.2, unit.at[1] + outv[1] * 1.2]]
      : outcome === 'BARELY' ? kind === 'ledge' ? [unit.at, startIn, ledgeSpot] : [unit.at, leanFrom, anchor] : [unit.at, standAt, walkFrom],
    sounds: {
      GOOD: [{ u: 0.06, name: 'patter', span: 0.3, gain: 0.4 }, { u: 0.44, name: 'bonk', gain: 0.6 }, { u: 0.5, name: 'ding' }, { u: 0.62, name: 'shutter' }],
      BARELY: [{ u: 0.1, name: 'squeak', span: 0.2, gain: 0.5 }, { u: 0.3, name: 'alarm', gain: 0.5 }, { u: 0.36, name: 'patter', span: 0.26, gain: 0.5 }, { u: 0.6, name: 'ding', gain: 0.6 }],
      FAIL: [{ u: 0.08, name: 'tick' }, { u: 0.16, name: 'tick' }, { u: 0.24, name: 'tick' }, { u: 0.32, name: 'tick' }, { u: 0.4, name: 'tick' }, { u: 0.46, name: 'squeak', span: 0.06 }, { u: 0.5, name: 'fall', span: 0.3 }, { u: 0.8, name: 'pop' }, { u: 0.82, name: 'boing', gain: 0.6 }],
    }[outcome],

    setActive(on) {
      tech.visible = on;
      rope.visible = on && outcome === 'BARELY' && kind !== 'squeeze' && kind !== 'ledge';
      chute.visible = false;
      ledge.visible = on;
      if (openPane) openPane.visible = !on; // the window is opened for the job
      if (!on && unitObject) unitObject.position.copy(unitHome);
    },

    shake() {
      return shakeNow;
    },

    view(u) {
      if (outcome === 'FAIL') {
        let x = 0, y = 0, h = 0;
        for (const du of [-0.03, -0.015, 0, 0.015, 0.03]) {
          const p = fallerAt(clamp01(u + du));
          x += p[0] / 5; y += p[1] / 5; h += p[2] / 5;
        }
        const k = easeInOut(seg(u, 0.44, 0.56));
        return { center: [lerp((x + unit.at[0]) / 2, x, k), lerp((y + unit.at[1]) / 2, y, k)], half: lerp(2.3, 2.6, k), height: Math.min(0, h) };
      }
      if (kind === 'ledge') {
        const p = ledgeTechAt(u);
        return { center: [(p[0] + unit.at[0]) / 2, (p[1] + unit.at[1]) / 2], half: 1.9 };
      }
      const at = outcome === 'BARELY' ? leanFrom : standAt;
      return { center: [(at[0] + unit.at[0]) / 2, (at[1] + unit.at[1]) / 2], half: 2.2 };
    },

    update(u, seconds) {
      shakeNow = 0;
      flash = 0;
      chute.visible = false;
      if (unitObject) unitObject.position.copy(unitHome);

      if (outcome === 'GOOD') {
        const walk = easeInOut(seg(u, 0.06, 0.4)), tap = seg(u, 0.4, 0.5), done = seg(u, 0.5, 0.62), selfie = seg(u, 0.6, 0.7);
        const x = lerp(walkFrom[0], standAt[0], walk), y = lerp(walkFrom[1], standAt[1], walk);
        const toUnit = Math.atan2(unit.at[1] - standAt[1], unit.at[0] - standAt[0]);
        const walkDir = Math.atan2(standAt[1] - walkFrom[1], standAt[0] - walkFrom[0]);
        poseBean(tech, {
          x, y, heading: lerpAngle(lerpAngle(walkDir, toUnit, easeInOut(seg(u, 0.32, 0.42))), ctx.towardCamera, easeInOut(selfie)),
          stride: walk * 9, step: walk > 0 && walk < 1 ? 0.8 : 0, bounce: 0.09, reach: Math.sin(Math.PI * tap), lean: 0.25 * Math.sin(Math.PI * tap),
          cheer: 0.8 * easeOut(selfie), eyes: 1, mouth: 0.2 + 0.6 * done, squash: 1 + 0.05 * Math.sin(Math.PI * selfie),
        });
        if (unitObject && tap > 0.5 && done < 1) unitObject.position.y = unitHome.y + 0.06 * Math.abs(Math.sin(seconds * 30)) * (1 - done);
        if (done > 0) {
          for (let i = 0; i < 9; i++) {
            const a = rnd(71, i) * 6.28 + seconds * 2, tw = 0.5 + 0.5 * Math.sin(seconds * 10 + i * 2);
            fx.box(toWorld(unit.at[0] + Math.cos(a) * 0.6, unit.at[1] + Math.sin(a) * 0.6, 0.5 + 0.8 * rnd(72, i)), [0.1 * tw, 0.1 * tw, 0.02], 0xa5d8ff, 0, a, 0.785);
          }
          // cool air from the mended unit
          for (let i = 0; i < 5; i++) {
            const age = (seconds * 1.6 + i / 5) % 1;
            fx.sphere(toWorld(unit.at[0] + (rnd(73, i) - 0.5) * 0.4, unit.at[1] + (rnd(74, i) - 0.5) * 0.4, 0.7 + 0.9 * age), 0.07 * (1 - age), 0xe7f5ff);
          }
        }
        flash = selfie > 0 && selfie < 0.5 ? 1 - selfie * 2 : 0;
        return;
      }

      if (kind === 'ledge' && outcome === 'BARELY') {
        const k = seg(u, 0.06, 0.42), [x, y, h] = ledgeTechAt(u);
        const climbing = k > 0 && k < 1, scared = seg(u, 0.42, 0.5) * (1 - seg(u, 0.7, 0.8)), fix = seg(u, 0.54, 0.68), done = seg(u, 0.68, 0.76);
        const toUnit = Math.atan2(unit.at[1] - ledgeSpot[1], unit.at[0] - ledgeSpot[0]), outward = Math.atan2(winOut[1], winOut[0]);
        poseBean(tech, {
          x, y, lift: h, heading: lerpAngle(lerpAngle(outward, toUnit, easeInOut(seg(u, 0.4, 0.48))), ctx.towardCamera, easeInOut(done)),
          stride: k * 14, step: climbing ? 1 : 0, lean: climbing ? 0.45 * Math.sin(Math.PI * k) : 0.2 * Math.abs(Math.sin(fix * Math.PI * 3)), reach: climbing || done === 0 ? 1 : 0.3,
          knock: scared, roll: 0.06 * Math.sin(seconds * 36) * scared, eyes: lerp(1 + 0.8 * scared, 0.8, done), mouth: lerp(0.3 + 0.5 * scared, 0.5, done), cheer: 0.7 * easeOut(done),
          tint: 0xffffff, tintAmount: 0.4 * scared,
        });
        // sweat dropping past the railing, a long way down
        if (scared > 0) for (let i = 0; i < 6; i++) {
          const age = (seconds * 1.5 + i / 6) % 1;
          fx.sphere(toWorld(x + outv[0] * (0.2 + age * 0.9) + (rnd(75, i) - 0.5) * 0.4, y + outv[1] * (0.2 + age * 0.9) + (rnd(76, i) - 0.5) * 0.4, 1.2 + 0.4 * Math.sin(age * 3) - 2 * age * age), [0.035, 0.055, 0.035], 0x74c0fc);
        }
        if (unitObject && fix > 0 && fix < 1) unitObject.position.y = unitHome.y + 0.05 * Math.abs(Math.sin(seconds * 30));
        if (done > 0) for (let i = 0; i < 7; i++) {
          const a = rnd(77, i) * 6.28 + seconds * 2, tw = 0.5 + 0.5 * Math.sin(seconds * 10 + i * 2);
          fx.box(toWorld(unit.at[0] + Math.cos(a) * 0.5, unit.at[1] + Math.sin(a) * 0.5, 0.6 + 0.6 * rnd(78, i)), [0.09 * tw, 0.09 * tw, 0.02], 0xa5d8ff, 0, a, 0.785);
        }
        return;
      }

      if (outcome === 'BARELY') {
        const out = easeInOut(seg(u, 0.1, 0.3)), back = easeInOut(seg(u, 0.74, 0.92));
        const lean = kind === 'squeeze' ? 0 : 1.28 * out * (1 - back);
        const panic = seg(u, 0.3, 0.62) * (1 - back);
        poseBean(tech, {
          x: leanFrom[0], y: leanFrom[1], heading: leanHeading + 0.12 * Math.sin(seconds * 13) * panic, lift: kind === 'squeeze' ? 0 : outLift * out * (1 - back),
          lean, stride: seconds * 26, step: kind === 'squeeze' ? 0.2 : 1.1 * (panic > 0 ? 1 : 0) * (1 - back), bounce: 0,
          reach: out * (1 - back), eyes: 1 + 0.8 * (panic > 0 ? 1 : 0), mouth: 0.9 * (panic > 0 ? 1 : 0), squash: kind === 'squeeze' ? 1.28 : 1,
          tint: 0xffffff, tintAmount: 0.35 * panic + 0.35 * back, roll: back > 0.9 ? 0.07 * Math.sin(seconds * 40) : 0,
        });
        if (kind !== 'squeeze') {
          rope.visible = true;
          const waist = toWorld(leanFrom[0] + Math.cos(leanHeading) * 0.35 * out * (1 - back), leanFrom[1] + Math.sin(leanHeading) * 0.35 * out * (1 - back), 0.5 + (outLift - 0.17) * out * (1 - back));
          stretchBetween(rope, toWorld(anchor[0], anchor[1], 0.05), waist);
        }
        shakeNow = panic > 0 && panic < 1 ? 0.008 : 0;
        // sweat dropping a long way down
        if (out >= 1 && back === 0) {
          for (let i = 0; i < 6; i++) {
            const age = (seconds * 1.5 + i / 6) % 1;
            fx.sphere(toWorld(unit.at[0] + (rnd(75, i) - 0.5) * 0.5, unit.at[1] + (rnd(76, i) - 0.5) * 0.5, 0.7 - 5 * age * age), [0.03, 0.05, 0.03], 0x74c0fc);
          }
        }
        if (unitObject && u > 0.56 && u < 0.66) unitObject.position.y = unitHome.y + 0.05 * Math.abs(Math.sin(seconds * 30));
        if (u > 0.6) {
          for (let i = 0; i < 6; i++) {
            const a = rnd(77, i) * 6.28 + seconds * 2, tw = 0.5 + 0.5 * Math.sin(seconds * 10 + i * 2);
            fx.box(toWorld(unit.at[0] + Math.cos(a) * 0.5, unit.at[1] + Math.sin(a) * 0.5, 0.5 + 0.6 * rnd(78, i)), [0.09 * tw, 0.09 * tw, 0.02], 0xa5d8ff, 0, a, 0.785);
          }
        }
        return;
      }

      // FAIL
      const [x, y, h] = fallerAt(u);
      const walk = seg(u, 0.08, 0.46), slip = seg(u, 0.46, 0.52), fall = seg(u, 0.52, 0.8), drift = seg(u, 0.8, 1);
      const facingOut = Math.atan2(outv[1], outv[0]);
      const open = easeOutBack(clamp01(drift * 3));
      poseBean(tech, {
        x, y, lift: h, heading: lerpAngle(facingOut, ctx.towardCamera, clamp01(fall * 3)), // shuffles sideways, back to the wall
        stride: walk * 30, step: walk > 0 && walk < 1 ? 0.35 : 0, bounce: 0.02, cheer: slip > 0 ? 1 : 0.55,
        roll: slip > 0 ? 0 : 0.1 * Math.sin(seconds * 9) * (walk < 1 ? 1 : 0), lean: -0.5 * Math.sin(Math.PI * slip),
        eyes: drift > 0 ? lerp(1.9, 1, drift) : slip > 0 ? 1.9 : 1.25, mouth: drift > 0 ? lerp(1, 0.6, drift) : slip > 0 ? 1 : 0.3,
        tint: 0xffffff, tintAmount: 0.4 * (slip > 0 ? 1 : walk),
      });
      if (fall > 0 && drift === 0) {
        // tumbling head over heels
        tech.rotation.x = fall * Math.PI * 5;
        tech.rotation.z = Math.sin(fall * 11) * 0.5;
        // air streaks rushing up past the faller
        const p = toWorld(x, y, h);
        for (let i = 0; i < 12; i++) {
          const age = (seconds * 3 + rnd(79, i)) % 1;
          fx.box(new THREE.Vector3(p.x + (rnd(80, i) - 0.5) * 2.4, p.y + 0.5 + 3.5 * age, p.z + (rnd(81, i) - 0.5) * 2.4), [0.025, 0.5, 0.025], 0xffffff);
        }
      }
      if (drift > 0) {
        chute.visible = true;
        chute.position.copy(toWorld(x, y, h + 1.2));
        chute.scale.setScalar(Math.max(0.001, open));
        chute.rotation.z = 0.12 * Math.sin(seconds * 3);
        tech.rotation.z = 0.12 * Math.sin(seconds * 3);
      }
      // the unit is still broken: it smokes
      for (let i = 0; i < 5; i++) {
        const age = (seconds * 0.9 + i / 5) % 1;
        fx.sphere(toWorld(unit.at[0] + (rnd(82, i) - 0.5) * 0.3, unit.at[1] + (rnd(83, i) - 0.5) * 0.3, 0.65 + 1.1 * age), 0.05 + 0.12 * age, 0x868e96);
      }
      // a shoe stays behind on the ledge after the slip
      if (slip > 0) {
        const s = onLedge(slipAt);
        fx.sphere(toWorld(s[0], s[1], 0.07 + 0.5 * Math.sin(Math.PI * Math.min(1, slip + fall * 3)) * (fall < 0.33 ? 1 : 0)), [0.1, 0.06, 0.14], 0x343a40);
      }
      shakeNow = slip > 0 && fall === 0 ? 0.03 : 0;
    },

    drawHud(hud, u) {
      if (flash > 0) hud.flash(flash * 0.85);
      if (outcome !== 'FAIL' || u < 0.5 || u > 0.98) return;
      const fall = seg(u, 0.52, 0.8);
      const metres = Math.round(fallDepth * Math.pow(fall, 1.7));
      hud.badge(u < 0.8 ? `falling: ${metres} m` : 'parachute!', u < 0.8 ? '#c92a2a' : '#2f9e44', clamp01((u - 0.5) * 20), 372);
    },
  };
}
