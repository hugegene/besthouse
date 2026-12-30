// The "legs on the floor" animations: a robot vacuum cleaner drives round the furniture legs.
// GOOD: one smooth lap and a clean floor. BARELY: bumps from leg to leg and comes out dizzy.
// FAIL: caught between the legs, spins, smokes and gives up.
// Played only for homes sent as a furnished 3D model, where the legs were counted.

import * as THREE from 'three';
import { addBox, addCylinder, mat, toWorld } from '../../../skills/besthouse/lib/model/houseScene.js';
import { seg, easeInOut, clamp01, rnd } from '../fx.js';
import { makePath, smoothed } from '../route.js';
import { place, glow } from '../props.js';
import { addLeg, drawnAt, middleOf } from '../standIns.js';

function makeRobot() {
  const root = new THREE.Group();
  addCylinder(root, 0.25, 0.26, 0.11, 0x343a40, 0, 0.075, 0, 28);
  addCylinder(root, 0.21, 0.21, 0.02, 0xf1f3f5, 0, 0.14, 0, 28);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), glow(0x51cf66));
  lamp.position.set(0, 0.16, -0.11);
  root.add(lamp);
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    eye.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), mat(0xffffff)));
    addBox(eye, 0.045, 0.045, 0.03, 0x111111, 0, 0.025, 0.045);
    eye.position.set(sx * 0.085, 0.19, 0.12);
    root.add(eye);
    eyes.push(eye);
  }
  root.userData = { lamp, eyes };
  return root;
}

export function createFloorLegs(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const { fx, placer, house } = ctx;
  const legs = cues.legs;
  const props = new THREE.Group();
  for (const leg of legs) if (!drawnAt(house.level, leg.at)) addLeg(props, leg);
  const robot = makeRobot();
  ctx.scene.add(props, robot);

  // The thickest group of legs: the leg with the most others within 1.3 m, and those others.
  let group = [];
  for (const leg of legs) {
    const near = legs.filter((o) => Math.hypot(o.at[0] - leg.at[0], o.at[1] - leg.at[1]) < 1.3);
    if (near.length > group.length) group = near;
  }
  const middle = group.length ? [0, 1].map((k) => group.reduce((s, l) => s + l.at[k], 0) / group.length) : middleOf(ctx, cues.room);
  const around = [];
  for (let k = 0; k < 9; k++) {
    // round the group: `out` is clear of the legs, `touch` is up against the outermost leg on that side
    const a = ctx.towardCamera + (k * Math.PI * 2) / 8, dir = [Math.cos(a), Math.sin(a)];
    const far = (l) => (l.at[0] - middle[0]) * dir[0] + (l.at[1] - middle[1]) * dir[1];
    const leg = group.slice().sort((p, q) => far(q) - far(p))[0];
    const r = leg ? Math.max(0.3, far(leg)) + 0.6 : 0.8;
    const out = placer.near([middle[0] + dir[0] * r, middle[1] + dir[1] * r], { need: 0.3, room: cues.room, radius: 1.5 });
    around.push({ out, leg: leg?.at, touch: leg ? touching(leg.at, out) : out });
  }
  function touching(leg, out) {
    const d = Math.hypot(out[0] - leg[0], out[1] - leg[1]) || 1, gap = Math.min(d, 0.31);
    return [leg[0] + ((out[0] - leg[0]) / d) * gap, leg[1] + ((out[1] - leg[1]) / d) * gap];
  }
  const points = outcome === 'GOOD' ? around.map((p) => p.out) : around.slice(0, outcome === 'FAIL' ? 4 : 6).flatMap((p) => [p.out, p.touch]);
  if (outcome === 'BARELY') points.push(around[6].out);
  const path = makePath(points), L = path.length;
  // when each bump happens, as a distance along the path
  const bumps = [];
  let along = 0;
  for (let i = 1; i < points.length; i++) {
    along += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    if (outcome !== 'GOOD' && group.length && i % 2) bumps.push({ d: along, at: points[i] });
  }
  const driveTo = outcome === 'FAIL' ? 0.46 : 0.66;
  const ease = outcome === 'GOOD' ? easeInOut : (x) => x;
  const driven = (u) => ease(seg(u, 0.06, driveTo)) * L;
  const captions = {
    GOOD: measured.count ? `Only ${measured.count} legs to go around. Spotless.` : 'No legs in the way at all. Spotless.',
    BARELY: `${measured.count} legs to go around. It found most of them.`,
    FAIL: `${measured.count} legs to go around. The robot has resigned.`,
  };
  const words = `${measured.count} leg${measured.count === 1 ? '' : 's'}`;

  return {
    id: scenario.id,
    title: 'LEGS ON THE FLOOR',
    subtitle: 'a cleaning robot meets the furniture',
    outcome,
    stampAt: 0.7,
    caption: captions[outcome],
    focus: [...points, middle],
    sounds: [
      { u: 0.06, name: 'roll', span: driveTo - 0.06, gain: 0.5 },
      ...bumps.map((b) => ({ u: 0.06 + (b.d / Math.max(L, 0.01)) * (driveTo - 0.06), name: 'bonk', gain: 0.6 })),
      ...(outcome === 'FAIL' ? [{ u: 0.47, name: 'squeak', span: 0.13 }, { u: 0.61, name: 'pop' }] : [{ u: 0.67, name: 'ding', gain: 0.7 }]),
    ],
    setActive(on) { props.visible = on; robot.visible = on; },
    shake() { return 0; },
    view(u) { return { center: smoothed((v) => { const p = path.at(driven(v)); return [(p[0] + middle[0]) / 2, (p[1] + middle[1]) / 2]; }, u), half: 1.9 }; },

    update(u, seconds) {
      const d = driven(u), p = path.at(d);
      const stuck = outcome === 'FAIL' ? seg(u, 0.46, 0.6) : 0, dead = outcome === 'FAIL' ? seg(u, 0.6, 0.66) : 0;
      const hit = bumps.reduce((most, b) => Math.max(most, d >= b.d ? 1 - clamp01((d - b.d) / 0.35) : 0), 0) * (stuck > 0 ? 0 : 1);
      const dizzy = outcome === 'BARELY' ? seg(u, 0.64, 0.7) : 0;
      const turn = stuck > 0 ? 26 * stuck * (1 - 0.4 * stuck) : outcome === 'GOOD' ? 0 : dizzy * 0.5 * Math.sin(seconds * 7);
      place(robot, p[0] + (stuck > 0 && !dead ? 0.03 * Math.sin(seconds * 60) : 0), p[1], 0.02 + 0.07 * hit, (L > 0.01 ? path.heading(d) : 0) + turn);
      robot.rotation.z = 0.25 * hit + 0.3 * dead;
      robot.userData.lamp.material.color.set(outcome === 'FAIL' && u > 0.46 ? 0xff3b30 : hit > 0.2 ? 0xffa94d : 0x51cf66);
      robot.userData.eyes.forEach((eye, i) => { eye.scale.y = dead ? 0.25 : 1 + 0.5 * hit; eye.rotation.y = dizzy * Math.sin(seconds * 9 + i * 3); });

      // the clean track behind it
      const gap = Math.max(0.09, L / 150);
      for (let k = 0; k * gap < d; k++) {
        const q = path.at(k * gap);
        fx.sphere(toWorld(q[0], q[1], 0.02), [0.21, 0.008, 0.21], 0xfffdf5);
      }
      // crumbs waiting on the floor, gone once the robot has passed near them
      for (let i = 0; i < 40; i++) {
        const q = path.at(L * rnd(431, i)), at = [q[0] + (rnd(432, i) - 0.5) * 0.7, q[1] + (rnd(433, i) - 0.5) * 0.7];
        const gone = L * rnd(431, i) < d && (outcome === 'GOOD' || i % 3 !== 0);
        if (!gone && placer.clearance(at) > 0) fx.box(toWorld(at[0], at[1], 0.04), [0.05, 0.03, 0.04], [0x8a6a4a, 0xb08968, 0x6b7280][i % 3], 0, i, 0);
      }
      for (const [i, b] of bumps.entries()) fx.burst(toWorld(b.at[0], b.at[1], 0.3), ((d - b.d) / Math.max(L, 0.01)) * (driveTo - 0.06) * ctx.beatSeconds, { seed: 440 + i, count: 7, colors: [0xffd43b, 0xffffff], speed: 1.3, up: 1.6, life: 0.35, size: 0.06 });
      if (dizzy > 0) for (let i = 0; i < 4; i++) { const a = seconds * 5 + i * 1.57; fx.box(toWorld(p[0] + 0.28 * Math.cos(a), p[1] + 0.28 * Math.sin(a), 0.5), [0.08 * dizzy, 0.08 * dizzy, 0.03], 0xffd43b, 0, a, 0.785); }
      if (outcome === 'GOOD' && u > driveTo) for (let i = 0; i < 9; i++) { const q = path.at((L * i) / 9), tw = Math.max(0, Math.sin(seconds * 9 + i * 1.9)); fx.box(toWorld(q[0], q[1], 0.2), [0.13 * tw, 0.13 * tw, 0.02], 0xffffff, 0, 0, 0.785); }
      if (stuck > 0.3) for (let i = 0; i < 9; i++) { const age = (seconds * 0.9 + i / 9) % 1; fx.sphere(toWorld(p[0] + (rnd(436, i) - 0.5) * 0.3 * (1 + age), p[1] + (rnd(437, i) - 0.5) * 0.3 * (1 + age), 0.25 + 1.0 * age), (0.05 + 0.13 * age) * (1 - 0.5 * age), i % 2 ? 0x868e96 : 0x495057); }
    },

    drawHud(hud, u) {
      if (u < 0.08 || u > 0.72) return;
      const met = bumps.filter((b) => driven(u) >= b.d).length;
      hud.badge(outcome === 'GOOD' || !met ? words : `${words}, bump ${met}`, { GOOD: '#2f9e44', BARELY: '#e8890c', FAIL: '#c92a2a' }[outcome], clamp01((u - 0.08) * 12));
    },
  };
}
