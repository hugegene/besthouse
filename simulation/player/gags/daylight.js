// The "daylight" animations, played at the darkest spot of the home. FAIL: the room is
// very dark, with blinking eyes and glowing mushrooms, though the room can still be made out, until the resident switches on a
// miner's lamp. BARELY: a thin sunbeam just reaches; the resident tilts a book into it and a
// houseplant leans hard toward the window. GOOD: the floor glows, sunglasses on, the plant
// blooms. update(u) receives u from 0 to 1 across the beat and sets everything from scratch.

import * as THREE from 'three';
import { toWorld } from '../../../skills/besthouse/lib/model/houseScene.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, lerp, clamp01, rnd, easeOutBack } from '../fx.js';
import { glow, place, makePlant, posePlant, addSunglasses, addBook, makeFloorStrip, makeFloorDisc } from '../props.js';

export function createDaylight(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const fx = ctx.fx;
  const level = ctx.house.level;
  const room = level.rooms.find((r) => r.id === cues.room);
  const spot = ctx.placer.near(cues.spot, { need: 0.42, room: cues.room, radius: 1.6 });
  const beside = ctx.towardCamera + Math.PI / 2; // to one side of the resident, as the camera sees it
  const plantAt = ctx.placer.near([spot[0] + Math.cos(beside) * 0.85, spot[1] + Math.sin(beside) * 0.85], { need: 0.3, room: cues.room, radius: 1.8, avoid: [spot], apart: 0.75 });
  const lightFrom = cues.path ? cues.path[0] : null; // where the daylight comes in
  const toLight = lightFrom ? Math.atan2(lightFrom[1] - spot[1], lightFrom[0] - spot[0]) : 0;
  const nearLight = cues.path ? Math.atan2(cues.path[cues.path.length - 2][1] - spot[1], cues.path[cues.path.length - 2][0] - spot[0]) : 0;

  const resident = makeBean({ color: 0xf06595 });
  const shades = addSunglasses(resident);
  const book = addBook(resident);
  const plant = makePlant();
  ctx.scene.add(resident, plant);
  const group = new THREE.Group();
  ctx.scene.add(group);

  // FAIL: a deep dusk fills the room, taller than the people in it.
  let dark = null, eyes = [], lampCone = null, mushrooms = [], bat = null;
  if (outcome === 'FAIL') {
    const shape = new THREE.Shape(room.outline.map((p) => new THREE.Vector2(p[0], p[1])));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.5, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    dark = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x0b1022, transparent: true, opacity: 0.76 }));
    dark.position.y = 0.012;
    dark.renderOrder = 5;
    group.add(dark);
    const over = { depthTest: false, transparent: true }; // drawn after, and on top of, the darkness
    for (let k = 0; k < 2; k++) {
      const pair = new THREE.Group();
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), glow(0xffffff, 1, over));
        eye.position.set(sx * 0.09, 0, 0);
        eye.renderOrder = 8;
        pair.add(eye);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), glow(0x07080d, 1, over));
        pupil.position.set(sx * 0.09, 0, 0.06);
        pupil.renderOrder = 9;
        pair.add(pupil);
      }
      group.add(pair);
      eyes.push(pair);
    }
    lampCone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.2, 20, 1, true), glow(0xfff3bf, 0.55, { depthTest: false, side: THREE.DoubleSide }));
    lampCone.geometry.translate(0, -1.1, 0); // the tip is at the lamp
    lampCone.renderOrder = 7;
    group.add(lampCone);
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Group();
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.16, 8), glow(0xe6fcf5, 1, over));
      stem.position.y = 0.08;
      stem.renderOrder = 8;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), glow(i % 2 ? 0x63e6be : 0xb197fc, 1, over));
      cap.position.y = 0.15;
      cap.renderOrder = 8;
      m.add(stem, cap);
      group.add(m);
      mushrooms.push(m);
    }
    bat = new THREE.Group();
    const wingMat = glow(0x9775fa, 1, over);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), wingMat);
    body.renderOrder = 8;
    bat.add(body);
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.2), wingMat);
      wing.geometry.translate(0.17 * sx, 0, 0);
      wing.renderOrder = 8;
      bat.add(wing);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), glow(0xff3b30, 1, over));
      eye.position.set(sx * 0.035, 0.03, 0.08);
      eye.renderOrder = 9;
      bat.add(eye);
    }
    group.add(bat);
  }

  // BARELY and GOOD: daylight painted on the floor, from the window to the spot.
  let beam = null, pool = null, gloom = null;
  if (outcome !== 'FAIL' && cues.path) {
    const wide = outcome === 'GOOD';
    beam = makeFloorStrip(cues.path, wide ? 1.7 : 0.22, glow(wide ? 0xfff3a6 : 0xffe066, wide ? 0.5 : 0.8));
    group.add(beam);
    pool = makeFloorDisc(wide ? 1.9 : 0.42, glow(wide ? 0xfff3a6 : 0xffe066, wide ? 0.5 : 0.75));
    pool.position.copy(toWorld(cues.spot[0], cues.spot[1], 0.04));
    group.add(pool);
    if (!wide) {
      gloom = makeFloorDisc(1.7, glow(0x10131a, 0.42));
      gloom.position.copy(toWorld(cues.spot[0], cues.spot[1], 0.028));
      group.add(gloom);
    }
  }

  // Mushroom spots: clear floor around the darkest spot.
  const shrooms = [];
  if (outcome === 'FAIL') {
    for (let i = 0; i < mushrooms.length; i++) {
      const a = (i / mushrooms.length) * Math.PI * 2 + 0.4, r = 0.75 + 0.5 * rnd(81, i);
      shrooms.push(ctx.placer.near([spot[0] + Math.cos(a) * r, spot[1] + Math.sin(a) * r], { need: 0.15, room: cues.room, radius: 1.2, avoid: [spot, ...shrooms], apart: 0.4 }));
    }
  }
  const b = room.outline.reduce((m, p) => ({ minX: Math.min(m.minX, p[0]), maxX: Math.max(m.maxX, p[0]), minY: Math.min(m.minY, p[1]), maxY: Math.max(m.maxY, p[1]) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });

  const stampAt = 0.7;
  const captions = {
    GOOD: `${measured.meters} m from daylight at the darkest spot. Bright everywhere.`,
    BARELY: `${measured.meters} m from daylight at the darkest spot. Squint.`,
    FAIL: measured.meters ? `${measured.meters} m from daylight. Mushrooms love it.` : `No daylight in the ${room.type}. Mushrooms love it.`,
  };
  // The camera looks at the spot; with a window it also shows the way the light comes.
  const camDir = ctx.towardCamera;

  return {
    id: scenario.id,
    title: 'DAYLIGHT',
    subtitle: 'the darkest spot of the home',
    outcome,
    stampAt,
    caption: captions[outcome],
    focus: cues.path ? [...cues.path, cues.spot] : [cues.spot, [b.minX, b.minY], [b.maxX, b.maxY]],
    sounds: {
      GOOD: [{ u: 0.12, name: 'whoosh', span: 0.3, gain: 0.5 }, { u: 0.46, name: 'ding' }, { u: 0.58, name: 'pop' }],
      BARELY: [{ u: 0.12, name: 'whoosh', span: 0.3, gain: 0.3 }, { u: 0.5, name: 'squeak', gain: 0.5 }],
      FAIL: [{ u: 0.14, name: 'tick' }, { u: 0.3, name: 'pop', gain: 0.6 }, { u: 0.38, name: 'pop', gain: 0.6 }, { u: 0.46, name: 'pop', gain: 0.6 }, { u: 0.36, name: 'squeak', gain: 0.4 }, { u: 0.6, name: 'tick' }, { u: 0.62, name: 'ding', gain: 0.5 }],
    }[outcome],

    setActive(on) {
      resident.visible = on;
      plant.visible = on && outcome !== 'FAIL';
      group.visible = on;
    },

    shake() {
      return 0;
    },

    view(u) {
      if (outcome === 'FAIL') return { center: [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2], half: Math.max(2.2, Math.max(b.maxX - b.minX, b.maxY - b.minY) / 2 + 0.5) };
      const k = easeInOut(seg(u, 0.3, 0.62));
      const mid = lightFrom ? [(lightFrom[0] + cues.spot[0]) / 2, (lightFrom[1] + cues.spot[1]) / 2] : cues.spot;
      const span = lightFrom ? Math.hypot(lightFrom[0] - cues.spot[0], lightFrom[1] - cues.spot[1]) / 2 + 0.8 : 2.2;
      return { center: [lerp(mid[0], cues.spot[0], k), lerp(mid[1], cues.spot[1], k)], half: lerp(Math.max(2.4, span), 2.2, k) };
    },

    update(u, seconds) {
      shades.visible = false;
      book.visible = false;
      if (outcome === 'FAIL') {
        const lamp = seg(u, 0.6, 0.66);
        dark.material.opacity = 0.76 * easeOut(seg(u, 0.0, 0.14));
        // the resident, hidden in the dark; only the eyes show
        const look = Math.sin(seconds * 2.2) * 0.6;
        poseBean(resident, { x: spot[0], y: spot[1], heading: camDir + look, eyes: 1.3, knock: 0.6 });
        const blink = (phase) => (Math.sin(seconds * 5.5 + phase) > 0.86 ? 0.08 : 1);
        const shown = seg(u, 0.12, 0.2);
        // pair 0 is the resident, pair 1 is somebody (something) else in the corner
        const other = shrooms[3] || [spot[0] + 0.9, spot[1] + 0.5];
        [[spot, 1.24, 0, 1], [other, 0.5, 2.1, seg(u, 0.32, 0.4)]].forEach(([at, h, phase, show], k) => {
          eyes[k].visible = shown > 0 && show > 0;
          eyes[k].position.copy(toWorld(at[0], at[1], h));
          eyes[k].rotation.y = camDir + Math.PI / 2 + (k === 0 ? look : -0.3);
          eyes[k].scale.set(k === 0 ? 1 : 0.7, (k === 0 ? 1 : 0.7) * blink(phase) * easeOutBack(clamp01(show)), 1);
        });
        mushrooms.forEach((m, i) => {
          const grow = easeOutBack(seg(u, 0.26 + i * 0.045, 0.36 + i * 0.045));
          m.visible = grow > 0;
          m.position.copy(toWorld(shrooms[i][0], shrooms[i][1], 0.02));
          m.scale.setScalar(Math.max(0.001, grow * (0.8 + 0.7 * rnd(82, i))) * (1 + 0.06 * Math.sin(seconds * 6 + i)));
        });
        // a bat crosses the room
        const fly = seg(u, 0.3, 0.58);
        bat.visible = fly > 0 && fly < 1;
        bat.position.copy(toWorld(lerp(b.minX - 0.3, b.maxX + 0.3, fly), lerp(b.minY + 0.5, b.maxY - 0.5, fly) + 0.3 * Math.sin(fly * 9), 1.9 + 0.2 * Math.sin(fly * 14)));
        bat.rotation.y = Math.atan2(b.maxY - b.minY, b.maxX - b.minX) + Math.PI / 2;
        bat.children[1].rotation.z = Math.sin(seconds * 34) * 0.8;
        bat.children[3].rotation.z = -Math.sin(seconds * 34) * 0.8;
        // the miner's lamp clicks on: a cone of light sweeps the room
        lampCone.visible = lamp > 0;
        lampCone.position.copy(toWorld(spot[0], spot[1], 1.42));
        const sweep = camDir + 0.9 * Math.sin((u - 0.6) * 9);
        lampCone.rotation.set(0, 0, 0);
        lampCone.rotateY(sweep + Math.PI / 2);
        lampCone.rotateX(Math.PI / 2 + 0.55); // points forward and down
        lampCone.scale.setScalar(Math.max(0.001, easeOutBack(lamp)));
        lampCone.material.opacity = 0.55 * (0.85 + 0.15 * Math.sin(seconds * 50));
        return;
      }

      const spread = easeOut(seg(u, 0.1, outcome === 'GOOD' ? 0.42 : 0.5));
      if (beam) {
        beam.userData.reveal(spread);
        pool.visible = spread >= 0.98;
        pool.scale.setScalar(Math.max(0.001, easeOutBack(seg(u, outcome === 'GOOD' ? 0.4 : 0.48, 0.56))));
      }
      if (outcome === 'BARELY') {
        const reach = easeInOut(seg(u, 0.44, 0.6));
        book.visible = true;
        poseBean(resident, {
          x: spot[0], y: spot[1], heading: nearLight, lean: 0.35 * reach, reach: 1, eyes: lerp(1, 0.35, reach), mouth: 0.15,
          roll: 0.05 * Math.sin(seconds * 7) * reach,
        });
        posePlant(plant, { x: plantAt[0], y: plantAt[1], toward: Math.atan2(cues.path[cues.path.length - 2][1] - plantAt[1], cues.path[cues.path.length - 2][0] - plantAt[0]), lean: 1.05 * easeInOut(seg(u, 0.2, 0.6)) + 0.05 * Math.sin(seconds * 9), bloom: 0, droop: 0.2 });
      } else {
        const lit = seg(u, 0.4, 0.5);
        shades.visible = lit > 0;
        shades.scale.setScalar(Math.max(0.001, easeOutBack(lit)));
        poseBean(resident, {
          x: spot[0], y: spot[1], heading: camDir, cheer: easeOut(seg(u, 0.5, 0.62)), eyes: 1, mouth: 0.75 * lit,
          lift: 0.1 * Math.abs(Math.sin(seconds * 8)) * seg(u, 0.5, 0.55), squash: 1 + 0.04 * Math.sin(seconds * 8) * lit,
        });
        const bloom = easeOutBack(seg(u, 0.52, 0.66));
        posePlant(plant, { x: plantAt[0], y: plantAt[1], toward: camDir, lean: 0.05 * Math.sin(seconds * 3), bloom });
        if (lit > 0) {
          for (let i = 0; i < 14; i++) {
            const a = rnd(83, i) * 6.28, r = 0.4 + 1.3 * rnd(84, i), tw = 0.5 + 0.5 * Math.sin(seconds * 9 + i * 2.1);
            fx.box(toWorld(cues.spot[0] + Math.cos(a) * r, cues.spot[1] + Math.sin(a) * r, 0.15 + 0.9 * rnd(85, i)), [0.09 * tw, 0.09 * tw, 0.02], 0xfff3bf, 0, a, 0.785);
          }
        }
      }
    },

    drawHud(hud, u) {
      if (u < 0.1 || u > stampAt + 0.02) return;
      const text = measured.meters ? `${measured.meters} m to daylight` : 'no window';
      hud.badge(text, outcome === 'GOOD' ? '#2f9e44' : outcome === 'BARELY' ? '#e8890c' : '#c92a2a', clamp01((u - 0.1) * 12));
    },
  };
}
