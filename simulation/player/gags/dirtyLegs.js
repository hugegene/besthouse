// The "dirty legs" animations: someone comes home with muddy feet and walks to the nearest
// shower. GOOD hops straight in. BARELY leaves a trail of footprints.
// FAIL turns the trail into a brown flood, the dog adds paw prints, and whoever holds the
// mop faints. update(u) receives u from 0 to 1 across the beat and sets everything from scratch.

import * as THREE from 'three';
import { toWorld } from '../../../skills/besthouse/lib/model/houseScene.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, lerp, clamp01, rnd } from '../fx.js';
import { makePath, lerpAngle, smoothed } from '../route.js';
import { makeDog, poseDog, addMop } from '../props.js';

const MUD = [0x7a4a21, 0x8a5a2b, 0x6b3f1a];

export function createDirtyLegs(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const fx = ctx.fx;

  // The walk starts a step outside the front door.
  const e = cues.entrance;
  let out = [-e.dir[1], e.dir[0]];
  if ((cues.path[0][0] - e.at[0]) * out[0] + (cues.path[0][1] - e.at[1]) * out[1] > 0) out = [-out[0], -out[1]];
  const outside = [e.at[0] + out[0] * 0.9, e.at[1] + out[1] * 0.9];
  const path = makePath([outside, e.at, ...cues.path, cues.shower.at]);
  const L = path.length;
  const lead = Math.hypot(outside[0] - e.at[0], outside[1] - e.at[1]); // meters walked before the door
  const dirtyTo = lead + Math.hypot(cues.path[0][0] - e.at[0], cues.path[0][1] - e.at[1]) + cues.dirtyUntil;
  const shower = cues.shower.at;

  const walker = makeBean({ color: 0x20c997 });
  ctx.scene.add(walker);
  const feetClean = walker.userData.feet[0].material;
  const feetMud = new THREE.MeshStandardMaterial({ color: 0x6b3f1a, roughness: 1 });

  const dog = makeDog(0xf4c95d);
  const mopper = makeBean({ color: 0xf783ac });
  addMop(mopper);
  ctx.scene.add(dog, mopper);

  // The person with the mop stands on a clear patch near the start of the trail, facing it.
  const mopSpot = ctx.placer.near(path.at(Math.min(L, lead + 1.6)), { need: 0.5, radius: 2.2, avoid: [path.at(lead + 0.8), path.at(lead + 1.6), path.at(lead + 2.4)], apart: 0.9 });
  const mopFall = ctx.placer.fallAngle(mopSpot, 1.2, Math.atan2(mopSpot[1] - path.at(lead + 1.6)[1], mopSpot[0] - path.at(lead + 1.6)[0]));

  const walkEnd = outcome === 'GOOD' ? 0.5 : 0.62;
  const stampAt = 0.7;
  const walked = (u) => (outcome === 'GOOD' ? easeInOut(seg(u, 0.1, walkEnd)) : seg(u, 0.06, walkEnd)) * L;
  const m2 = measured.squareMeters;
  const captions = {
    GOOD: `${m2} m² of floor dirtied. Straight into the shower.`,
    BARELY: `${m2} m² of floor dirtied. Somebody has to mop that.`,
    FAIL: `${m2} m² of floor dirtied. Call the cleaners.`,
  };

  return {
    id: scenario.id,
    title: 'DIRTY LEGS',
    subtitle: `${measured.meters} m from the front door to the shower`,
    outcome,
    stampAt,
    caption: captions[outcome],
    focus: [outside, ...cues.path, shower],
    sounds: {
      GOOD: [{ u: 0.1, name: 'patter', span: 0.36, gain: 0.5 }, { u: 0.5, name: 'flush', gain: 0.5 }, { u: 0.6, name: 'ding' }],
      BARELY: [{ u: 0.06, name: 'squeak', gain: 0.5 }, { u: 0.08, name: 'patter', span: 0.5, gain: 0.5 }, { u: 0.64, name: 'flush', gain: 0.5 }],
      FAIL: [{ u: 0.06, name: 'squeak', gain: 0.6 }, { u: 0.08, name: 'patter', span: 0.5, gain: 0.6 }, { u: 0.3, name: 'boing', gain: 0.5 }, { u: 0.62, name: 'bonk' }],
    }[outcome],

    setActive(on) {
      walker.visible = on;
      dog.visible = on && outcome === 'FAIL';
      mopper.visible = on && outcome === 'FAIL';
    },

    shake() {
      return 0;
    },

    view(u) {
      const c = smoothed((v) => path.at(walked(v)), u);
      return { center: c, half: outcome === 'FAIL' ? 2.6 : 2.1 };
    },

    update(u, seconds) {
      const d = walked(u);
      const p = path.at(d);
      const moving = d > 0 && d < L;
      const inShower = seg(u, walkEnd, walkEnd + 0.1);
      const clean = clamp01((d - dirtyTo) / 0.5); // feet are washed once inside the bathroom
      const muddy = d > lead * 0.6 && inShower === 0;
      for (const foot of walker.userData.feet) foot.material = muddy ? feetMud : feetClean;

      const pose = {
        x: p[0], y: p[1], heading: path.heading(d), stride: d * 8, step: moving ? 0.9 : 0, bounce: 0.05,
        lean: 0.05, eyes: 1, mouth: 0.15,
      };
      if (outcome === 'GOOD') {
        Object.assign(pose, { bounce: 0.16, stride: d * 6, cheer: inShower, eyes: lerp(1, 0.5, inShower), mouth: 0.5 * inShower, squash: 1 + 0.05 * Math.sin(seconds * 12) * inShower });
      } else if (outcome === 'BARELY') {
        Object.assign(pose, { mouth: 0.3 });
      } else {
        Object.assign(pose, { stride: d * 7, eyes: 0.85, mouth: 0.4, roll: Math.sin(d * 7) * 0.08 * (moving ? 1 : 0), cheer: 0.25 * inShower });
      }
      poseBean(walker, pose);

      // --- the trail on the floor -------------------------------------------------
      const trailEnd = Math.min(d, dirtyTo);
      if (outcome === 'GOOD') {
        // two or three prints, then sparkles where the floor stayed clean
        for (let k = lead + 0.15, i = 0; k < trailEnd; k += 0.4, i++) print(k, i, 1);
        const shine = seg(u, walkEnd, 0.95);
        if (shine > 0) {
          for (let i = 0; i < 16; i++) {
            const at = path.at(lead + rnd(41, i) * (L - lead));
            const tw = 0.5 + 0.5 * Math.sin(seconds * 10 + i * 1.9);
            const side = (rnd(42, i) - 0.5) * 1.6;
            const h = path.heading(lead + rnd(41, i) * (L - lead)) + Math.PI / 2;
            fx.box(toWorld(at[0] + Math.cos(h) * side, at[1] + Math.sin(h) * side, 0.12 + 0.5 * rnd(43, i)), [0.1 * tw, 0.1 * tw, 0.02], 0xffffff, 0, i, 0.785);
          }
        }
      } else if (outcome === 'BARELY') {
        for (let k = lead + 0.15, i = 0; k < trailEnd; k += 0.34, i++) print(k, i, 1.25);
      } else {
        // the prints swell into puddles that join up
        for (let k = lead + 0.1, i = 0; k < trailEnd; k += 0.3, i++) {
          const age = clamp01((d - k) / 3.2);
          const at = path.at(k), h = path.heading(k) + Math.PI / 2;
          const side = (rnd(51, i) - 0.5) * 0.5;
          const r = 0.16 + (0.55 + 0.35 * rnd(52, i)) * easeOut(age);
          fx.sphere(toWorld(at[0] + Math.cos(h) * side, at[1] + Math.sin(h) * side, 0.02), [r, 0.012, r * (0.75 + 0.4 * rnd(53, i))], MUD[i % 3]);
        }
        // the dog trots behind, off to one side, leaving paw prints
        const dd = Math.max(0.05, d - 1.25);
        const dp = path.at(dd), dh = path.heading(dd);
        const off = 0.28;
        poseDog(dog, { x: dp[0] + Math.cos(dh + Math.PI / 2) * off, y: dp[1] + Math.sin(dh + Math.PI / 2) * off, heading: dh, stride: dd * 14, step: d > 0.05 && d < L ? 1 : 0, wag: seconds * 22, sit: inShower });
        for (let k = lead + 0.2, i = 0; k < Math.min(dd, dirtyTo); k += 0.22, i++) {
          const at = path.at(k), h = path.heading(k) + Math.PI / 2, sidePaw = off + (i % 2 ? 0.07 : -0.07);
          fx.sphere(toWorld(at[0] + Math.cos(h) * sidePaw, at[1] + Math.sin(h) * sidePaw, 0.035), [0.045, 0.01, 0.045], 0x4a2b10);
        }
        // the person with the mop watches, then faints
        const faint = easeInOut(seg(u, 0.5, 0.64));
        const look = Math.atan2(p[1] - mopSpot[1], p[0] - mopSpot[0]);
        poseBean(mopper, {
          x: mopSpot[0], y: mopSpot[1], heading: lerpAngle(look, mopFall + Math.PI, faint), lean: -1.45 * faint,
          eyes: lerp(1.2 + 0.6 * seg(u, 0.2, 0.5), 0.4, faint), mouth: lerp(0.8 * seg(u, 0.2, 0.5), 0.2, faint),
          tint: 0xffffff, tintAmount: 0.5 * seg(u, 0.3, 0.6),
        });
        if (faint >= 1) {
          for (let i = 0; i < 3; i++) {
            const a = seconds * 5 + (i * Math.PI * 2) / 3;
            fx.box(toWorld(mopSpot[0] + Math.cos(mopFall) * 1.0 + Math.cos(a) * 0.25, mopSpot[1] + Math.sin(mopFall) * 1.0 + Math.sin(a) * 0.25, 0.5), [0.07, 0.07, 0.02], 0xffd43b, 0, a, 0.785);
          }
        }
      }

      // --- the shower ---------------------------------------------------------------
      if (inShower > 0) {
        for (let i = 0; i < 26; i++) {
          const age = (seconds * 2.4 + rnd(61, i)) % 1;
          const a = rnd(62, i) * 6.28, r = 0.3 * Math.sqrt(rnd(63, i));
          fx.sphere(toWorld(shower[0] + Math.cos(a) * r, shower[1] + Math.sin(a) * r, 1.75 - 1.6 * age), [0.022, 0.07, 0.022], 0x74c0fc);
        }
        if (outcome !== 'GOOD') fx.cloud(toWorld(shower[0], shower[1], 0.2), (u - walkEnd) * ctx.beatSeconds, { seed: 64, count: 8, colors: MUD, spread: 0.45, rise: 0.1, life: 0.7, size: 0.1 });
        fx.cloud(toWorld(shower[0], shower[1], 1.3), (u - walkEnd - 0.05) * ctx.beatSeconds, { seed: 65, count: 8, colors: [0xffffff, 0xe7f5ff], spread: 0.5, rise: 0.8, life: 0.9, size: 0.17 });
      }

      function print(k, i, alpha) {
        const at = path.at(k), h = path.heading(k);
        const side = (i % 2 ? 1 : -1) * 0.11;
        fx.box(toWorld(at[0] + Math.cos(h + Math.PI / 2) * side, at[1] + Math.sin(h + Math.PI / 2) * side, 0.03), [0.1 * alpha, 0.014, 0.2 * alpha], MUD[i % 3], 0, h + Math.PI / 2, 0);
      }
    },

    drawHud(hud, u) {
      if (u < 0.08 || u > stampAt + 0.02) return;
      const share = clamp01((walked(u) - lead) / Math.max(0.1, dirtyTo - lead));
      const now = Math.round(m2 * share * 10) / 10;
      hud.badge(`${now.toFixed(1)} m² dirty`, outcome === 'GOOD' ? '#2f9e44' : outcome === 'BARELY' ? '#e8890c' : '#c92a2a', clamp01((u - 0.08) * 12));
    },
  };
}
