// The "toilet dash" animations: GOOD strolls in with a newspaper, BARELY leaps onto the
// seat at the last moment, FAIL freezes short of the toilet and
// drops it on the floor.
// update(u) receives u from 0 to 1 across the beat and sets everything from scratch.

import * as THREE from 'three';
import { toWorld, mat } from '../../../skills/besthouse/lib/model/houseScene.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, lerp, clamp01, rnd } from '../fx.js';

// A route as a polyline that can be sampled by distance walked.
function makePath(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const length = cum[cum.length - 1];
  const at = (d) => {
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
  return { length, at, heading };
}

const lerpAngle = (a, b, t) => a + (((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * t;

export function createToiletDash(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const path = makePath(cues.path);
  const L = path.length;
  const end = path.at(L);
  const toilet = cues.toilet.at;
  const rot = (cues.toilet.rotation * Math.PI) / 180;
  const sitHeading = Math.atan2(-Math.cos(rot), Math.sin(rot)); // the way the toilet's front faces
  const seat = [toilet[0] + Math.sin(rot) * 0.07, toilet[1] - Math.cos(rot) * 0.07];

  const runner = makeBean({ color: 0xff922b });
  ctx.scene.add(runner);

  const paper = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.27, 0.015), mat(0xfdfdfd));
  paper.position.set(0, 0.8, 0.34);
  paper.rotation.x = -0.45;
  runner.userData.body.add(paper);

  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.028, 8, 24), mat(0xffd43b, { emissive: 0xffc107, emissiveIntensity: 0.9 }));
  halo.rotation.x = Math.PI / 2;
  runner.add(halo);

  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.36, 4), mat(0xffd43b, { emissive: 0xffa000, emissiveIntensity: 0.6 }));
  arrow.rotation.x = Math.PI;
  ctx.scene.add(arrow);

  // FAIL: what lands on the floor. Three cartoon swirls, each a stack of shrinking rings.
  const drops = [];
  if (outcome === 'FAIL') {
    const brown = mat(0x7a4a21, { roughness: 0.45 }), dark = mat(0x5f3816, { roughness: 0.45 });
    for (let k = 0; k < 3; k++) {
      const pile = new THREE.Group();
      [[0.15, 0.075, 0.06], [0.1, 0.065, 0.16], [0.05, 0.055, 0.25]].forEach(([r, tube, h], i) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, 22), i % 2 ? dark : brown);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = h;
        ring.castShadow = true;
        pile.add(ring);
      });
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 12), brown);
      tip.position.y = 0.34;
      tip.rotation.z = 0.35;
      pile.add(tip);
      ctx.scene.add(pile);
      drops.push(pile);
    }
  }

  // FAIL stops where the time allowed runs out, but always visibly short of the toilet.
  // Not in a doorway either, where the frame would hide what happens.
  let stopAt = Math.max(L * 0.35, Math.min(cues.budgetMeters, L - 1.1));
  const inDoorway = (d) => ctx.house.info.doors.some((o) => Math.hypot(o.at[0] - path.at(d)[0], o.at[1] - path.at(d)[1]) < 0.75);
  for (let d = stopAt; d > 0.6; d -= 0.1) if (!inDoorway(d)) { stopAt = d; break; }
  const dropSpots = [];
  if (outcome === 'FAIL') for (let k = 0; k < 3; k++) {
    const p = path.at(stopAt), a = ctx.towardCamera + (k - 1) * 1.0;
    dropSpots.push(ctx.placer.near([p[0] + Math.cos(a) * 0.55, p[1] + Math.sin(a) * 0.55], { need: 0.2, radius: 0.9, avoid: [p, ...dropSpots], apart: 0.42 }));
  }
  const stampAt = outcome === 'GOOD' ? 0.66 : 0.7;
  const head = new THREE.Vector3();
  let gaugeValue = 0, showGauge = false;

  const captions = {
    GOOD: `${measured.seconds} seconds. Plenty of time.`,
    BARELY: `${measured.seconds} seconds. Just made it.`,
    FAIL: `${measured.seconds} seconds. Too late. Mind the floor.`,
  };

  // Where the runner is at moment u (used to aim the camera).
  const runnerAt = (u) => {
    if (outcome === 'GOOD') {
      const p = path.at(easeInOut(seg(u, 0.08, 0.56)) * L), sit = easeInOut(seg(u, 0.56, 0.66));
      return [lerp(p[0], seat[0], sit), lerp(p[1], seat[1], sit)];
    }
    if (outcome === 'BARELY') {
      const p = path.at(Math.pow(seg(u, 0.08, 0.6), 1.5) * L), leap = easeInOut(seg(u, 0.6, 0.7));
      return [lerp(p[0], seat[0], leap), lerp(p[1], seat[1], leap)];
    }
    return path.at(easeOut(seg(u, 0.08, 0.58)) * stopAt);
  };

  return {
    id: scenario.id,
    title: 'TOILET DASH',
    subtitle: `${measured.meters} m and ${measured.doors} door${measured.doors === 1 ? '' : 's'} from the ${measured.from.type}`,
    outcome,
    stampAt,
    caption: captions[outcome],
    focus: [...cues.path, toilet, cues.seat.at],
    // Sound cues: u is the moment in the beat, span is how long the sound lasts (in beats).
    sounds: {
      GOOD: [{ u: 0.02, name: 'alarm', gain: 0.6 }, { u: 0.08, name: 'patter', span: 0.46, gain: 0.6 }, { u: 0.64, name: 'flush' }],
      BARELY: [{ u: 0.02, name: 'alarm' }, { u: 0.08, name: 'patter', span: 0.52 }, { u: 0.6, name: 'leap' }, { u: 0.7, name: 'bonk', gain: 0.5 }, { u: 0.76, name: 'flush' }],
      FAIL: [{ u: 0.02, name: 'alarm' }, { u: 0.08, name: 'patter', span: 0.5 }, { u: 0.62, name: 'fart' }, { u: 0.68, name: 'pop', gain: 0.7 }, { u: 0.75, name: 'pop', gain: 0.7 }, { u: 0.82, name: 'pop', gain: 0.7 }],
    }[outcome],

    setActive(on) {
      runner.visible = on;
      arrow.visible = on;
      for (const p of drops) p.visible = false;
    },

    shake() {
      return 0;
    },

    // The patch of floor the camera should frame at moment u.
    view(u) {
      let x = 0, y = 0;
      for (const du of [-0.06, -0.03, 0, 0.03, 0.06]) {
        const p = runnerAt(clamp01(u + du));
        x += p[0] / 5;
        y += p[1] / 5;
      }
      return { center: [x, y], half: outcome === 'FAIL' ? lerp(1.9, 1.35, easeInOut(seg(u, 0.5, 0.64))) : 1.9 };
    },

    update(u, seconds) {
      const fx = ctx.fx;
      const alarm = seg(u, 0, 0.1);
      let d = 0, pose;
      halo.visible = false;
      paper.visible = false;
      showGauge = true;

      if (outcome === 'GOOD') {
        const r = easeInOut(seg(u, 0.08, 0.56));
        const sit = easeInOut(seg(u, 0.56, 0.66));
        d = r * L;
        const p = path.at(d);
        const x = lerp(p[0], seat[0], sit), y = lerp(p[1], seat[1], sit);
        const done = seg(u, 0.66, 0.8);
        pose = {
          x, y, heading: lerpAngle(path.heading(d), sitHeading, sit), lift: 0.26 * sit,
          stride: d * 7, step: (r > 0 && r < 1 ? 1 : 0) * 0.8, bounce: 0.05, lean: 0.06,
          eyes: 0.9, reach: 1, squash: 1 + 0.04 * Math.sin(seconds * 5) * done,
        };
        paper.visible = true;
        halo.visible = done > 0;
        halo.position.y = 1.36 + 0.03 * Math.sin(seconds * 6);
        halo.scale.setScalar(easeOut(done));
        gaugeValue = lerp(0.22 + 0.2 * r, 0, seg(u, 0.62, 0.78));
        showGauge = u < 0.8;
        if (done > 0) {
          for (let i = 0; i < 7; i++) {
            const a = rnd(5, i) * 6.28 + seconds * 1.5, tw = 0.5 + 0.5 * Math.sin(seconds * 9 + i * 2);
            fx.box(toWorld(seat[0] + Math.cos(a) * 0.55, seat[1] + Math.sin(a) * 0.55, 0.9 + 0.5 * rnd(6, i)), [0.09 * tw, 0.09 * tw, 0.02], 0xffe066, 0, a, 0.785);
          }
        }
      } else if (outcome === 'BARELY') {
        const r = Math.pow(seg(u, 0.08, 0.6), 1.5);
        const leap = seg(u, 0.6, 0.7);
        const landed = seg(u, 0.7, 0.8);
        d = r * L;
        const p = path.at(d);
        const x = lerp(p[0], seat[0], easeInOut(leap)), y = lerp(p[1], seat[1], easeInOut(leap));
        const relief = seg(u, 0.72, 0.9);
        pose = {
          x, y, heading: lerpAngle(path.heading(d), sitHeading, easeInOut(leap)),
          lift: 0.26 * leap + 0.6 * Math.sin(Math.PI * leap),
          stride: d * 11, step: leap > 0 ? 0 : 1, bounce: 0.07, lean: lerp(0.38, 0, leap), knock: 0.5 * seg(u, 0.35, 0.6),
          eyes: lerp(1.55, 0.45, relief), mouth: lerp(0.9, 0.5, relief), cheer: Math.sin(Math.PI * leap),
          squash: leap > 0 && leap < 1 ? 1.14 : 1 - 0.3 * Math.sin(Math.PI * landed) * (1 - landed),
          tint: 0xff6b6b, tintAmount: 0.45 * (1 - relief),
        };
        gaugeValue = lerp(lerp(0.45, 0.99, seg(u, 0.05, 0.66)), 0, easeOut(seg(u, 0.72, 0.88)));
        showGauge = u < 0.9;
        // sweat flying off behind the runner
        if (leap === 0) {
          for (let i = 0; i < 8; i++) {
            const age = (seconds * 2.2 + i / 8) % 1;
            const back = path.heading(d) + Math.PI + (rnd(9, i) - 0.5) * 1.2;
            fx.sphere(toWorld(p[0] + Math.cos(back) * (0.2 + age * 0.7), p[1] + Math.sin(back) * (0.2 + age * 0.7), 1.05 + 0.35 * Math.sin(Math.PI * age)), [0.035, 0.05, 0.035], 0x74c0fc);
          }
        }
        // a white sigh of relief
        fx.cloud(toWorld(seat[0], seat[1], 1.35), (u - 0.72) * ctx.beatSeconds, { seed: 21, count: 9, colors: [0xffffff, 0xf1f3f5], spread: 0.35, rise: 0.9, life: Math.max(0.5, ctx.beatSeconds * 0.25), size: 0.16 });
      } else {
        const r = easeOut(seg(u, 0.08, 0.58));
        const frozen = seg(u, 0.58, 0.64);
        const burst = seg(u, 0.64, 1);
        d = r * stopAt;
        const p = path.at(d);
        const waddle = seg(u, 0.3, 0.58);
        const shiver = frozen > 0 && burst === 0 ? Math.sin(seconds * 70) * 0.018 : 0;
        pose = {
          x: p[0] + shiver, y: p[1], heading: path.heading(d),
          stride: d * lerp(11, 16, waddle), step: r < 1 ? lerp(1, 0.45, waddle) : 0, bounce: 0.06,
          lean: lerp(0.36, -0.12, waddle) - 0.16 * easeOut(clamp01(burst * 4)), roll: Math.sin(d * 9) * 0.16 * waddle * (r < 1 ? 1 : 0),
          knock: waddle, eyes: burst > 0 ? lerp(1.9, 0.6, clamp01(burst * 2.5)) : lerp(1.5, 1.9, waddle), mouth: burst > 0 ? 0.25 : 0.9,
          squash: 1 - 0.14 * easeOut(clamp01(burst * 4)),
          tint: burst > 0 ? 0x8f9a4f : 0xff6b6b, tintAmount: burst > 0 ? 0.6 * clamp01(burst * 3) : 0.5 * waddle,
        };
        gaugeValue = lerp(0.5, 1, seg(u, 0.05, 0.56));
        showGauge = u < 0.74;
        const behind = path.heading(d) + Math.PI;
        const origin = toWorld(p[0] + Math.cos(behind) * 0.2, p[1] + Math.sin(behind) * 0.2, 0.35);
        fx.cloud(origin, (u - 0.64) * ctx.beatSeconds, { seed: 3, count: 8, colors: [0x9c8a3c, 0xa39a52], spread: 0.7, rise: 1.5, life: 0.8, size: 0.12 });
        // it drops to the floor beside the runner, squashes, and stays there
        drops.forEach((pile, k) => {
          const fall = seg(u, 0.63 + 0.07 * k, 0.68 + 0.07 * k), land = seg(u, 0.68 + 0.07 * k, 0.74 + 0.07 * k);
          const spot = dropSpots[k], out = easeOut(fall);
          pile.visible = fall > 0;
          pile.position.copy(toWorld(lerp(p[0], spot[0], out), lerp(p[1], spot[1], out), 0.02 + 0.5 * (1 - fall * fall)));
          const flat = 1 - 0.45 * Math.sin(Math.PI * land), size = [1.15, 0.95, 0.8][k];
          pile.scale.set(size * (2 - flat), size * flat, size * (2 - flat));
          // wavy stink rising from it
          if (land >= 1) for (let i = 0; i < 3; i++) {
            const age = (seconds * 0.9 + i / 3 + k * 0.2) % 1;
            fx.sphere(toWorld(spot[0] + 0.07 * Math.sin(age * 9 + i), spot[1], 0.45 + 0.7 * age), 0.035 * (1 - age), 0x94a13a);
          }
        });
        if (burst > 0) {
          for (let i = 0; i < 4; i++) {
            const a = seconds * (5 + i) + i * 1.7;
            fx.sphere(toWorld(p[0] + Math.cos(a) * 0.38, p[1] + Math.sin(a) * 0.38, 1.3 + 0.12 * Math.sin(a * 2.3)), 0.028, 0x111111);
          }
        }
      }

      if (alarm < 1) {
        pose.eyes = Math.max(pose.eyes ?? 1, 1 + 0.7 * Math.sin(Math.PI * alarm));
        pose.squash = (pose.squash ?? 1) * (1 + 0.1 * Math.sin(Math.PI * alarm));
      }
      poseBean(runner, pose);
      head.copy(runner.position).add(new THREE.Vector3(0, 1.62, 0));

      // dots on the floor showing the way still to go, and an arrow over the toilet
      for (let k = d + 0.35; k < L; k += 0.33) {
        const p = path.at(k);
        fx.box(toWorld(p[0], p[1], 0.03), [0.11, 0.02, 0.11], 0xffffff, 0, 0.785, 0);
      }
      const arrived = outcome === 'FAIL' ? 0 : seg(u, 0.56, 0.66);
      arrow.visible = arrived < 1;
      arrow.position.copy(toWorld(toilet[0], toilet[1], 1.55 + 0.1 * Math.sin(seconds * 9)));
      arrow.scale.setScalar(1 - arrived);
      arrow.rotation.y = seconds * 3;
    },

    drawHud(hud, u, project) {
      const at = project(head);
      if (showGauge) hud.gauge(at.x, at.y, gaugeValue, gaugeValue > 0.93 ? '!!!' : '');
    },
  };
}
