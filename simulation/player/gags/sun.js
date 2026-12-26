// The "east / west sun" animations, played at the window that lets in the most low sun.
// FAIL: the sun presses its face to the window and the resident melts off
// the seat into a puddle with eyes, leaving only the shoes standing, while an egg fries on the floor. BARELY: the resident sweats it out under fans and an umbrella.
// GOOD: the sun slides past, sulking, while the resident sips an iced drink.
// update(u) receives u from 0 to 1 across the beat and sets everything from scratch.

import * as THREE from 'three';
import { toWorld } from '../../../skills/besthouse/lib/model/houseScene.js';
import { fixtureAxes, fixtureSize, planDirection } from '../../../skills/besthouse/lib/schema/geometry.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, lerp, clamp01, rnd, easeOutBack } from '../fx.js';
import { lerpAngle } from '../route.js';
import { glow, place, stretchBetween, makePuddle, posePuddle, makeSunFace, poseSunFace, makeFan, makeUmbrella, addDrink } from '../props.js';

export function createSun(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const fx = ctx.fx;
  const b = ctx.house.bounds;
  const mid = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];

  // The window in the picture, or (in a home with no such window) the wall on the sun's side.
  const win = cues.window || { at: [mid[0] + cues.sunFrom[0] * (b.maxX - b.minX) / 2, mid[1] + cues.sunFrom[1] * (b.maxY - b.minY) / 2], outward: cues.sunFrom, width: 1.2, room: null };
  const outv = win.outward;
  const along = [-outv[1], outv[0]];
  const facing = Math.atan2(-outv[1], -outv[0]); // the plan angle that looks into the home

  // The resident: on the sofa, bed or at the desk nearest the window, else on clear floor.
  let sitAt, sitHeading, sitLift = 0;
  if (cues.seat) {
    const { front } = fixtureAxes(cues.seat);
    sitHeading = Math.atan2(front[1], front[0]);
    if (cues.seat.type === 'desk') sitAt = ctx.placer.near([cues.seat.at[0] + front[0] * 0.65, cues.seat.at[1] + front[1] * 0.65], { need: 0.3, radius: 1 }), sitHeading += Math.PI;
    else { sitAt = [cues.seat.at[0] + front[0] * 0.1, cues.seat.at[1] + front[1] * 0.1]; sitLift = cues.seat.type === 'bed' ? 0.5 : 0.36; }
  } else {
    sitAt = ctx.placer.near([win.at[0] - outv[0] * 1.6, win.at[1] - outv[1] * 1.6], { need: 0.4, room: win.room, radius: 2 });
    sitHeading = Math.atan2(outv[1], outv[0]);
  }

  const resident = makeBean({ color: 0x4dabf7 });
  const drink = addDrink(resident);
  const sun = makeSunFace();
  const fans = [makeFan(), makeFan()];
  const umbrella = makeUmbrella();
  const beam = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), glow(0xffa94d, 0.3));
  const patch = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), glow(0xffd43b, 0.55));
  const egg = new THREE.Group();
  const white = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
  white.scale.set(1, 0.08, 0.85);
  const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffb703, roughness: 0.4 }));
  yolk.scale.y = 0.6;
  yolk.position.y = 0.03;
  egg.add(white, yolk);
  ctx.scene.add(resident, sun, ...fans, umbrella, beam, patch, egg);

  // Fans stand on clear floor beside the resident, facing them.
  const fanSpots = [];
  for (const side of [-1, 1]) {
    const want = [sitAt[0] + Math.cos(sitHeading) * 0.9 + Math.cos(sitHeading + Math.PI / 2) * side * 0.95, sitAt[1] + Math.sin(sitHeading) * 0.9 + Math.sin(sitHeading + Math.PI / 2) * side * 0.95];
    fanSpots.push(ctx.placer.near(want, { need: 0.28, radius: 1.5, avoid: [sitAt, ...fanSpots], apart: 0.7 }));
  }
  // FAIL: the clear floor the melted resident runs onto, in front of the seat.
  let puddleAt = ctx.placer.near(sitAt, { need: 0.6, room: win.room, radius: 1.2 });
  if (cues.seat && cues.seat.type !== 'desk') {
    const { front } = fixtureAxes(cues.seat), out = fixtureSize(cues.seat)[1] / 2 + 0.6;
    puddleAt = ctx.placer.near([cues.seat.at[0] + front[0] * out, cues.seat.at[1] + front[1] * out], { need: 0.6, room: win.room, radius: 1.6 });
  }
  const shoesAt = [puddleAt[0] - Math.cos(ctx.towardCamera) * 0.42, puddleAt[1] - Math.sin(ctx.towardCamera) * 0.42]; // at the back edge of the puddle
  const puddle = makePuddle(0x4dabf7);
  ctx.scene.add(puddle);
  const eggAt = ctx.placer.near([(sitAt[0] + win.at[0]) / 2, (sitAt[1] + win.at[1]) / 2], { need: 0.3, radius: 1.5, avoid: [sitAt, puddleAt], apart: 1 });

  const sunHome = [win.at[0] + outv[0] * 1.5, win.at[1] + outv[1] * 1.5];
  const stampAt = 0.7;
  const m2 = measured.squareMeters;
  const faces = new Set((measured.windows || []).map((w) => w.faces));
  const which = faces.size === 2 ? 'east and west' : faces.has('east') ? 'east' : 'west';
  const captions = {
    GOOD: `${m2} m² of glass facing the low sun. Cool all day.`,
    BARELY: `${m2} m² of ${which} glass. Fans on full.`,
    FAIL: `${m2} m² of ${which} glass. The resident has melted.`,
  };
  const west = planDirection(ctx.houseData, 270);
  const sideOf = outv[0] * west[0] + outv[1] * west[1] > 0 ? 'west' : 'east';
  let heat = 0, pop = 0;

  // Where the sun is at moment u: [x, y, height, size, mood].
  function sunAt(u) {
    if (outcome === 'GOOD') {
      const k = easeInOut(seg(u, 0.05, 0.75));
      const span = 4.2;
      return [win.at[0] + outv[0] * 2.3 + along[0] * lerp(-span, span, k), win.at[1] + outv[1] * 2.3 + along[1] * lerp(-span, span, k), 1.9 + 0.5 * Math.sin(Math.PI * k), 1, -1];
    }
    const k = easeOut(seg(u, 0.03, 0.3));
    const near = outcome === 'FAIL' ? easeInOut(seg(u, 0.3, 0.5)) : 0;
    const out = lerp(4.5, lerp(1.6, 0.85, near), k);
    return [win.at[0] + outv[0] * out, win.at[1] + outv[1] * out, lerp(3.6, 1.3, k), outcome === 'FAIL' ? lerp(1, 1.55, near) : 0.95, outcome === 'FAIL' ? 1 : 0.45];
  }

  return {
    id: scenario.id,
    title: 'EAST / WEST SUN',
    subtitle: cues.window && outcome !== 'GOOD' ? (sideOf === 'west' ? 'low afternoon sun through the west window' : 'low morning sun through the east window') : 'low morning and afternoon sun',
    compass: true,
    outcome,
    stampAt,
    caption: captions[outcome],
    focus: [win.at, sunHome, sitAt, ...(outcome === 'FAIL' ? [puddleAt] : []), ...(outcome === 'BARELY' ? fanSpots : [])],
    sounds: {
      GOOD: [{ u: 0.05, name: 'whoosh', span: 0.6, gain: 0.35 }, { u: 0.5, name: 'ding', gain: 0.6 }],
      BARELY: [{ u: 0.05, name: 'whoosh', span: 0.2, gain: 0.5 }, { u: 0.3, name: 'roll', span: 0.5, gain: 0.5 }, { u: 0.34, name: 'sizzle', span: 0.3, gain: 0.3 }],
      FAIL: [{ u: 0.05, name: 'whoosh', span: 0.2, gain: 0.6 }, { u: 0.3, name: 'sizzle', span: 0.45, gain: 0.7 }, { u: 0.4, name: 'squeak', span: 0.16, gain: 0.4 }, { u: 0.56, name: 'pop' }, { u: 0.64, name: 'pop' }],
    }[outcome],

    setActive(on) {
      resident.visible = on;
      sun.visible = on;
      for (const f of fans) f.visible = on && outcome === 'BARELY';
      umbrella.visible = on && outcome === 'BARELY';
      beam.visible = on && outcome !== 'GOOD';
      patch.visible = on && outcome !== 'GOOD';
      egg.visible = on && outcome === 'FAIL';
      puddle.visible = on && outcome === 'FAIL';
    },

    shake() {
      return 0;
    },

    view(u) {
      const s = sunAt(Math.min(u, 0.7));
      const k = easeInOut(seg(u, 0.25, 0.5));
      const edge = [win.at[0] + outv[0] * 0.7, win.at[1] + outv[1] * 0.7];
      const far = [(edge[0] + sitAt[0]) / 2, (edge[1] + sitAt[1]) / 2];
      const span = Math.hypot(edge[0] - sitAt[0], edge[1] - sitAt[1]) / 2 + 1.15;
      if (outcome === 'GOOD') {
        // keep both the sun sliding past outside and the resident in the picture
        const both = [(s[0] + sitAt[0]) / 2, (s[1] + sitAt[1]) / 2];
        const wide = Math.hypot(s[0] - sitAt[0], s[1] - sitAt[1]) / 2 + 1.1;
        return { center: [lerp(far[0], both[0], k), lerp(far[1], both[1], k)], half: Math.max(2.3, lerp(span, wide, k)) };
      }
      if (outcome === 'FAIL') { // drift toward the puddle
        const m = 0.6 * easeInOut(seg(u, 0.4, 0.62));
        return { center: [lerp(far[0], puddleAt[0], m), lerp(far[1], puddleAt[1], m)], half: Math.max(2.3, lerp(span, 2.3, m)) };
      }
      return { center: far, half: Math.max(2.3, span) };
    },

    update(u, seconds) {
      const [sx, sy, sh, size, mood] = sunAt(u);
      const lookAt = Math.atan2(sitAt[1] - sy, sitAt[0] - sx);
      poseSunFace(sun, { x: sx, y: sy, h: sh, heading: outcome === 'GOOD' ? lerp(facing, Math.atan2(along[1], along[0]), 0.5) : lookAt, size: size * (1 + 0.04 * Math.sin(seconds * 11)), mood, spin: seconds * (outcome === 'FAIL' ? 3 : 1) });
      drink.visible = outcome === 'GOOD';
      heat = 0.2;
      pop = 0;

      if (outcome === 'GOOD') {
        const sip = seg(u, 0.3, 0.5);
        poseBean(resident, { x: sitAt[0], y: sitAt[1], lift: sitLift, heading: sitHeading, reach: 0.7, eyes: lerp(1, 0.55, sip), mouth: 0.4 * sip, squash: 1 + 0.03 * Math.sin(seconds * 5), cheer: 0 });
        heat = lerp(0.3, 0.14, seg(u, 0.1, 0.6));
        // a tear from the sulking sun
        const drop = (seconds * 1.3) % 1;
        fx.sphere(toWorld(sx, sy, sh - 0.3 - 1.1 * drop), [0.045, 0.07, 0.045], 0x74c0fc);
        return;
      }

      // the shaft of sunlight from the window to the resident, and the bright patch on the floor
      const on = easeOut(seg(u, 0.22, 0.36));
      const strong = outcome === 'FAIL' ? 1 : 0.85;
      const a = toWorld(win.at[0], win.at[1], 1.15), c = toWorld(sitAt[0], sitAt[1], sitLift + 0.45);
      beam.visible = on > 0;
      beam.scale.set(win.width * 0.8, 0.75, 1);
      stretchBetween(beam, a, c);
      beam.material.opacity = 0.34 * strong * on * (0.85 + 0.15 * Math.sin(seconds * 30));
      patch.visible = on > 0;
      const reach = Math.hypot(sitAt[0] - win.at[0], sitAt[1] - win.at[1]) + 0.6;
      patch.scale.set(win.width * 0.9, 0.006, 1);
      stretchBetween(patch, toWorld(win.at[0], win.at[1], 0.04), toWorld(win.at[0] + ((sitAt[0] - win.at[0]) / (reach - 0.6)) * reach * on, win.at[1] + ((sitAt[1] - win.at[1]) / (reach - 0.6)) * reach * on, 0.04));
      patch.material.opacity = 0.6 * strong;

      if (outcome === 'BARELY') {
        const hot = seg(u, 0.3, 0.6);
        heat = lerp(0.25, 0.63, easeOut(hot));
        poseBean(resident, {
          x: sitAt[0], y: sitAt[1], lift: sitLift, heading: sitHeading, eyes: lerp(1, 0.7, hot), mouth: 0.6 * hot, squash: 1 - 0.12 * hot,
          tint: 0xff6b6b, tintAmount: 0.4 * hot, roll: 0.05 * Math.sin(seconds * 4) * hot,
        });
        const up = easeOutBack(seg(u, 0.34, 0.46));
        fans.forEach((fan, i) => {
          const at = fanSpots[i];
          fan.visible = up > 0;
          place(fan, at[0], at[1], 0, Math.atan2(sitAt[1] - at[1], sitAt[0] - at[0]));
          fan.scale.setScalar(Math.max(0.001, up));
          fan.userData.blades.rotation.z = seconds * 40 + i;
        });
        umbrella.visible = up > 0;
        place(umbrella, sitAt[0] + Math.cos(sitHeading + 1.57) * 0.3, sitAt[1] + Math.sin(sitHeading + 1.57) * 0.3, sitLift + 0.35, 0);
        umbrella.scale.setScalar(Math.max(0.001, up));
        umbrella.rotation.z = 0.2;
        // sweat flying off in the fans' wind
        for (let i = 0; i < 9; i++) {
          const age = (seconds * 1.8 + rnd(91, i)) % 1, ang = sitHeading + Math.PI + (rnd(92, i) - 0.5) * 1.6;
          if (hot > 0) fx.sphere(toWorld(sitAt[0] + Math.cos(ang) * (0.2 + age * 0.8), sitAt[1] + Math.sin(ang) * (0.2 + age * 0.8), sitLift + 1.1 - 0.5 * age * age), [0.03, 0.045, 0.03], 0x74c0fc);
        }
        return;
      }

      // FAIL: the resident turns red, sags, slides off the seat and becomes a puddle
      const flush = seg(u, 0.24, 0.38), sag = easeInOut(seg(u, 0.32, 0.46)), slide = easeInOut(seg(u, 0.4, 0.54)), sink = easeInOut(seg(u, 0.46, 0.6));
      heat = lerp(0.3, 1, easeOut(seg(u, 0.26, 0.62)));
      pop = seg(u, 0.64, 0.9);
      const rx = lerp(sitAt[0], shoesAt[0], slide), ry = lerp(sitAt[1], shoesAt[1], slide);
      const tintAmount = 0.6 * flush * (1 - 0.8 * sink);
      poseBean(resident, {
        x: rx, y: ry, lift: lerp(sitLift, 0.05, slide), heading: lerpAngle(sitHeading, ctx.towardCamera, slide), squash: lerp(lerp(1, 0.6, sag), 0.07, sink), eyes: lerp(1, 1.5, flush), mouth: 0.9 * flush,
        tint: 0xff3b30, tintAmount, roll: 0.09 * Math.sin(seconds * 10) * flush * (1 - sink), lean: 0.25 * sag * (1 - sink),
      });
      beam.material.opacity *= 1 - 0.85 * sink; // clear the view of the puddle
      // the body is gone in the end; the shoes stay standing in the puddle
      resident.userData.body.visible = sink < 0.97;
      puddle.userData.skin.color.copy(resident.userData.skin.color);
      posePuddle(puddle, { x: puddleAt[0], y: puddleAt[1], spread: easeOut(seg(u, 0.45, 0.68)), face: easeOutBack(seg(u, 0.57, 0.64)), heading: ctx.towardCamera, seconds });
      // big drops run off while the resident melts
      for (let i = 0; i < 12; i++) {
        const age = (seconds * 1.7 + rnd(96, i)) % 1, a = rnd(97, i) * 6.28, top = lerp(sitLift + 0.9, 0.15, sink);
        if (flush > 0.3 && sink < 0.9) fx.sphere(toWorld(rx + Math.cos(a) * 0.27, ry + Math.sin(a) * 0.27, Math.max(0.04, top * (1 - age * age))), [0.045, 0.075, 0.045], 0x4dabf7);
      }
      // thin steam, off to the side so that it never covers the puddle
      for (let i = 0; i < 5; i++) {
        const age = (seconds * 0.7 + i / 5) % 1, a = (i / 5) * 6.28;
        if (sink > 0.5) fx.sphere(toWorld(puddleAt[0] + Math.cos(a) * 0.75, puddleAt[1] + Math.sin(a) * 0.75, 0.1 + 1.1 * age), 0.05 * Math.sin(Math.PI * age), 0xffffff);
      }
      // the egg frying on the sunny floor
      const fry = easeOutBack(seg(u, 0.42, 0.54));
      egg.visible = fry > 0;
      egg.position.copy(toWorld(eggAt[0], eggAt[1], 0.05));
      egg.scale.setScalar(Math.max(0.001, fry));
      if (fry > 0) {
        for (let i = 0; i < 4; i++) {
          const age = (seconds * 2.2 + i / 4) % 1;
          fx.sphere(toWorld(eggAt[0] + (rnd(94, i) - 0.5) * 0.25, eggAt[1] + (rnd(95, i) - 0.5) * 0.25, 0.1 + 0.5 * age), 0.05 * (1 - age), 0xffffff);
        }
      }
    },

    drawHud(hud, u) {
      const a = clamp01((u - 0.1) * 10);
      hud.thermometer(heat, pop, a);
      if (u < 0.1 || u > stampAt + 0.02) return;
      hud.badge(`${m2} m² of hot glass`, outcome === 'GOOD' ? '#2f9e44' : outcome === 'BARELY' ? '#e8890c' : '#c92a2a', clamp01((u - 0.1) * 12));
    },
  };
}
