// The "cooking fumes" animations, played between the stove and the clothes (or the sofa).
// FAIL: a fume cloud with a face marches to the laundry; the clothes crumple and turn
// curry-yellow and the resident faints. BARELY: one wisp sneaks over and a single sock wilts.
// GOOD: the fumes are sucked straight out and the clothes sparkle.
// update(u) receives u from 0 to 1 across the beat and sets everything from scratch.

import * as THREE from 'three';
import { toWorld } from '../../../skills/besthouse/lib/model/houseScene.js';
import { fixtureAxes } from '../../../skills/besthouse/lib/schema/geometry.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, lerp, clamp01, rnd, easeOutBack } from '../fx.js';
import { makePath, lerpAngle, smoothed } from '../route.js';
import { glow } from '../props.js';

const FUME = [0xc9b458, 0xb8a13f, 0xd8c56a, 0xa89432];
const CURRY = new THREE.Color(0xc99a1e);

export function createFumes(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const fx = ctx.fx;
  const stove = cues.stove.at, target = cues.target;
  const path = makePath(cues.path && cues.path.length > 1 ? [...cues.path, target.at] : [stove, target.at]);
  const L = path.length;
  // Fumes that leave by a window or over a low wall float higher, to clear it.
  const drift = cues.drift || null, high = drift ? 0.5 : 0;
  const indoors = target.room === 'outside' ? null : target.room;
  const isRack = target.type === 'drying_rack';

  // The clothes hanging on the rack are part of the house model: find them to crumple them.
  const rack = isRack ? (ctx.house.fixtures.find((f) => f.fixture.type === 'drying_rack' && f.fixture.at[0] === target.at[0] && f.fixture.at[1] === target.at[1]) || {}).object : null;
  const cloths = rack ? rack.garments : [];
  const resetCloths = () => cloths.forEach((c) => {
    c.cloth.color.copy(c.color);
    c.body.scale.set(1, 1, 1);
    c.body.rotation.set(0, 0, 0);
    c.body.position.set(0, 0, 0);
  });

  // The resident: beside the rack, or sitting on the sofa.
  const { front } = fixtureAxes(target);
  const resident = makeBean({ color: 0x9775fa });
  ctx.scene.add(resident);
  let standAt, standHeading, lift = 0;
  if (isRack) {
    const options = [1, -1].map((s) => ctx.placer.near([target.at[0] + front[0] * 0.75 * s, target.at[1] + front[1] * 0.75 * s], { need: 0.32, room: indoors, radius: 1.2 }));
    standAt = options.sort((a, b) => Math.hypot(a[0] - target.at[0], a[1] - target.at[1]) - Math.hypot(b[0] - target.at[0], b[1] - target.at[1]))[0];
    standHeading = Math.atan2(target.at[1] - standAt[1], target.at[0] - standAt[0]);
  } else {
    standAt = [target.at[0] + front[0] * 0.1, target.at[1] + front[1] * 0.1];
    standHeading = Math.atan2(front[1], front[0]);
    lift = 0.36;
  }
  const fallDir = ctx.placer.fallAngle(standAt, 1.2, standHeading + Math.PI);

  // The face of the fume cloud.
  const face = new THREE.Group();
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 8), glow(0xffffff));
    eye.position.set(sx * 0.13, 0.06, 0.3);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), glow(0x1f2430));
    pupil.position.set(sx * 0.13, 0.05, 0.37);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.03), glow(0x1f2430));
    brow.position.set(sx * 0.13, 0.17, 0.34);
    brow.rotation.z = sx * -0.4;
    face.add(eye, pupil, brow);
  }
  const grin = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), glow(0x1f2430));
  grin.scale.set(1.2, 0.4, 0.3);
  grin.position.set(0, -0.1, 0.34);
  face.add(grin);
  ctx.scene.add(face);

  // GOOD: where the fumes leave. Through the window if there is one, else up the hood.
  const vent = cues.vent;
  const exitAt = vent && vent.kind === 'window' ? [vent.at[0] + vent.outward[0] * 1.6, vent.at[1] + vent.outward[1] * 1.6] : null;

  const stampAt = 0.7;
  const pct = measured.percent;
  const what = isRack ? 'laundry' : 'sofa';
  const captions = {
    GOOD: `${pct}% of the cooking fumes reach the ${what}. Fresh as a daisy.`,
    BARELY: `${pct}% of the cooking fumes reach the ${what}. One smelly sock.`,
    FAIL: `${pct}% of the ${drift ? 'fumes drift out onto' : 'cooking fumes reach'} the ${what}. Curry shirts.`,
  };
  const marched = (u) => (outcome === 'FAIL' ? easeInOut(seg(u, 0.14, 0.52)) : outcome === 'BARELY' ? easeInOut(seg(u, 0.16, 0.56)) : 0) * Math.max(0, L - 0.35);

  return {
    id: scenario.id,
    title: 'COOKING FUMES',
    subtitle: `from the stove to the ${what}`,
    outcome,
    stampAt,
    caption: captions[outcome],
    focus: [stove, ...path.points, standAt, ...(exitAt && outcome === 'GOOD' ? [exitAt] : [])],
    sounds: {
      GOOD: [{ u: 0.04, name: 'sizzle', span: 0.3, gain: 0.5 }, { u: 0.2, name: 'whoosh', span: 0.4, gain: 0.7 }, { u: 0.6, name: 'ding' }],
      BARELY: [{ u: 0.04, name: 'sizzle', span: 0.3, gain: 0.5 }, { u: 0.2, name: 'whoosh', span: 0.3, gain: 0.3 }, { u: 0.58, name: 'sniff' }, { u: 0.66, name: 'squeak', span: 0.05, gain: 0.4 }],
      FAIL: [{ u: 0.04, name: 'sizzle', span: 0.4, gain: 0.7 }, { u: 0.14, name: 'patter', span: 0.36, gain: 0.35 }, { u: 0.52, name: 'squeak', span: 0.1, gain: 0.5 }, { u: 0.58, name: 'sniff' }, { u: 0.68, name: 'bonk' }],
    }[outcome],

    setActive(on) {
      resident.visible = on;
      face.visible = on && outcome === 'FAIL';
      if (!on) resetCloths();
    },

    shake() {
      return 0;
    },

    view(u) {
      if (outcome === 'GOOD') {
        const k = easeInOut(seg(u, 0.4, 0.62));
        const a = exitAt ? [(stove[0] + exitAt[0]) / 2, (stove[1] + exitAt[1]) / 2] : stove;
        return { center: [lerp(a[0], (stove[0] + standAt[0]) / 2, k), lerp(a[1], (stove[1] + standAt[1]) / 2, k)], half: Math.max(2.4, lerp(2.4, Math.hypot(stove[0] - standAt[0], stove[1] - standAt[1]) / 2 + 1, k)) };
      }
      return { center: smoothed((v) => path.at(marched(v)), u), half: 2.3 };
    },

    update(u, seconds) {
      resetCloths();
      // something is always cooking
      for (let i = 0; i < 4; i++) {
        const age = (seconds * 1.4 + i / 4) % 1;
        fx.sphere(toWorld(stove[0] + (rnd(101, i) - 0.5) * 0.3, stove[1] + (rnd(102, i) - 0.5) * 0.3, 1.0 + 0.45 * age), 0.06 + 0.07 * age, FUME[i % 4]);
      }

      if (outcome === 'GOOD') {
        // puffs stream from the stove out of the window (or up into the hood), shrinking as they go
        for (let i = 0; i < 22; i++) {
          const age = (seconds * 0.9 + i / 22) % 1;
          const gone = seg(u, 0.1, 0.2);
          if (gone === 0) break;
          let pos;
          if (exitAt) {
            const mid = vent.at, k = age;
            const x = k < 0.6 ? lerp(stove[0], mid[0], k / 0.6) : lerp(mid[0], exitAt[0], (k - 0.6) / 0.4);
            const y = k < 0.6 ? lerp(stove[1], mid[1], k / 0.6) : lerp(mid[1], exitAt[1], (k - 0.6) / 0.4);
            pos = toWorld(x + (rnd(103, i) - 0.5) * 0.25 * (1 - k), y + (rnd(104, i) - 0.5) * 0.25 * (1 - k), 1.15 + 0.35 * Math.sin(Math.PI * k) + 0.6 * k);
          } else {
            pos = toWorld(stove[0] + (rnd(103, i) - 0.5) * 0.3 * (1 - age), stove[1] + (rnd(104, i) - 0.5) * 0.3 * (1 - age), 1.0 + 1.5 * age);
          }
          fx.sphere(pos, (0.17 - 0.12 * age) * gone, FUME[i % 4]);
        }
        const happy = seg(u, 0.5, 0.62);
        poseBean(resident, { x: standAt[0], y: standAt[1], lift, heading: lerpAngle(standHeading, ctx.towardCamera, isRack ? easeInOut(happy) : 0), cheer: easeOut(happy), eyes: 1, mouth: 0.7 * happy });
        if (happy > 0) {
          for (let i = 0; i < 12; i++) {
            const a = rnd(105, i) * 6.28 + seconds * 1.4, tw = 0.5 + 0.5 * Math.sin(seconds * 10 + i * 2);
            fx.box(toWorld(target.at[0] + Math.cos(a) * 0.75, target.at[1] + Math.sin(a) * 0.5, 0.8 + 0.9 * rnd(106, i)), [0.1 * tw, 0.1 * tw, 0.02], 0xffffff, 0, a, 0.785);
          }
        }
        face.visible = false;
        return;
      }

      const d = marched(u);
      const c = path.at(d), heading = path.heading(d);
      const arrived = seg(u, outcome === 'FAIL' ? 0.5 : 0.54, outcome === 'FAIL' ? 0.62 : 0.64);
      const big = outcome === 'FAIL';
      const born = easeOutBack(seg(u, 0.06, 0.18));
      const size = (big ? 1 : 0.42) * born;
      const bob = 0.07 * Math.abs(Math.sin(d * 9));
      const cx = lerp(c[0], target.at[0], arrived * 0.8), cy = lerp(c[1], target.at[1], arrived * 0.8);
      const ch = 1.05 + high + bob;

      // the cloud's body, and the trail it leaves behind
      const blobs = big ? 13 : 5;
      for (let i = 0; i < blobs; i++) {
        const a = rnd(107, i) * 6.28 + seconds * 0.8, r = 0.34 * size * Math.sqrt(rnd(108, i));
        fx.sphere(toWorld(cx + Math.cos(a) * r, cy + Math.sin(a) * r, ch + (rnd(109, i) - 0.5) * 0.4 * size), (0.26 + 0.14 * rnd(110, i)) * size * (1 + 0.08 * Math.sin(seconds * 7 + i)), FUME[i % 4]);
      }
      for (let k = 0.2, i = 0; k < d; k += big ? 0.28 : 0.5, i++) {
        const at = path.at(k), fade = clamp01(1 - (d - k) / (big ? 6 : 2.5));
        if (fade > 0) fx.sphere(toWorld(at[0] + (rnd(111, i) - 0.5) * 0.3, at[1] + (rnd(112, i) - 0.5) * 0.3, 0.95 + high + 0.25 * rnd(113, i)), (big ? 0.2 : 0.09) * fade * (1 + 0.15 * Math.sin(seconds * 5 + i)), FUME[i % 4]);
      }
      if (big) {
        // little feet marching under the cloud (not when it floats out of the home)
        if (!drift) for (const sx of [-1, 1]) {
          const ph = d * 9 + (sx > 0 ? Math.PI : 0);
          fx.sphere(toWorld(cx + Math.cos(heading + Math.PI / 2) * 0.16 * sx + Math.cos(heading) * 0.12 * Math.sin(ph), cy + Math.sin(heading + Math.PI / 2) * 0.16 * sx + Math.sin(heading) * 0.12 * Math.sin(ph), 0.07 + 0.1 * Math.max(0, Math.cos(ph))), [0.09, 0.06, 0.09], 0x8a7526);
        }
        face.visible = born > 0;
        face.position.copy(toWorld(cx, cy, ch + 0.1));
        face.rotation.y = lerpAngle(heading, ctx.towardCamera, 0.55) + Math.PI / 2;
        face.scale.setScalar(Math.max(0.001, size * 2.1)); // big enough to sit in front of the cloud's puffs
      }

      // the laundry suffers
      const hit = seg(u, outcome === 'FAIL' ? 0.5 : 0.56, outcome === 'FAIL' ? 0.66 : 0.68);
      cloths.forEach((cl, i) => {
        const mine = big ? clamp01(hit * 1.6 - (i % 5) * 0.12) : i === 1 ? hit : 0;
        if (mine <= 0) return;
        // it turns curry-yellow, shrivels and twists on its pegs
        cl.cloth.color.copy(cl.color).lerp(CURRY, mine);
        cl.body.scale.set(1 - 0.4 * mine, 1 - 0.5 * mine, 1 + 1.6 * mine);
        cl.body.rotation.z = (i % 2 ? 1 : -1) * 0.55 * mine;
        cl.body.rotation.y = (i % 3 - 1) * 0.5 * mine;
      });

      // the resident
      if (big) {
        const sniff = seg(u, 0.54, 0.62), faint = easeInOut(seg(u, 0.62, 0.72));
        poseBean(resident, {
          x: standAt[0], y: standAt[1], lift: isRack ? 0 : lift, heading: isRack ? lerpAngle(standHeading, fallDir + Math.PI, faint) : standHeading,
          lean: isRack ? 0.3 * Math.sin(Math.PI * sniff) - 1.45 * faint : 0.2 * sniff, eyes: lerp(1 + 0.7 * sniff, 0.35, faint), mouth: 0.7 * sniff,
          squash: isRack ? 1 : 1 - 0.3 * faint, tint: 0x8f9a4f, tintAmount: 0.65 * Math.max(sniff, faint),
        });
        if (!isRack && faint > 0) {
          // tears on the sofa
          for (let i = 0; i < 6; i++) {
            const age = (seconds * 2 + i / 6) % 1;
            fx.sphere(toWorld(standAt[0] + (i % 2 ? 0.25 : -0.25) * age, standAt[1], lift + 1.0 - 0.6 * age * age), [0.03, 0.05, 0.03], 0x74c0fc);
          }
        }
      } else {
        const sniff = seg(u, 0.56, 0.66), shrug = seg(u, 0.68, 0.84);
        poseBean(resident, {
          x: standAt[0], y: standAt[1], lift, heading: lerpAngle(standHeading, ctx.towardCamera, easeInOut(shrug) * (isRack ? 1 : 0)), lean: 0.3 * Math.sin(Math.PI * sniff),
          eyes: 1 - 0.4 * sniff + 0.2 * shrug, mouth: 0.3 * shrug, cheer: 0.42 * Math.sin(Math.PI * shrug), squash: 1 - 0.05 * Math.sin(Math.PI * shrug),
          tint: 0x8f9a4f, tintAmount: 0.3 * Math.sin(Math.PI * clamp01(sniff + shrug * 0.5)),
        });
        face.visible = false;
      }
    },

    drawHud(hud, u) {
      if (u < 0.1 || u > stampAt + 0.02) return;
      const share = outcome === 'GOOD' ? 1 : clamp01(marched(u) / Math.max(0.1, L - 0.35));
      const now = Math.round(pct * share * 10) / 10;
      hud.badge(`${outcome === 'GOOD' ? pct : now.toFixed(1)}% reaches the ${what}`, outcome === 'GOOD' ? '#2f9e44' : outcome === 'BARELY' ? '#e8890c' : '#c92a2a', clamp01((u - 0.1) * 12));
    },
  };
}
