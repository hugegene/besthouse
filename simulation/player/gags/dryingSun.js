// The "sunny laundry" animations, played at the drying rack.
// GOOD: a beaming sun dries everything at once; the washing dances and sparkles and the
// resident puts on sunglasses. BARELY: the sun peeps in for a moment and leaves; the resident
// flaps a towel at the dripping washing. FAIL: days go by and mushrooms sprout all over
// the washing, while the resident stares. update(u) receives u from 0 to 1 across the beat and sets everything from scratch.

import * as THREE from 'three';
import { toWorld } from '../../../skills/besthouse/lib/model/houseScene.js';
import { fixtureAxes, fixtureSize } from '../../../skills/besthouse/lib/schema/geometry.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, lerp, clamp01, rnd, easeOutBack } from '../fx.js';
import { lerpAngle } from '../route.js';
import { glow, makeSunFace, poseSunFace, stretchBetween, addSunglasses } from '../props.js';

const WET = new THREE.Color(0x3d4a63);

export function createDryingSun(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const fx = ctx.fx;
  const at = cues.rack.at, from = cues.sunFrom;
  const found = ctx.house.fixtures.find((f) => f.fixture.type === 'drying_rack' && f.fixture.at[0] === at[0] && f.fixture.at[1] === at[1]);
  const fixture = found ? found.fixture : { type: 'drying_rack', at, rotation: cues.rack.rotation };
  const cloths = found ? found.object.garments : [];
  const [width, depth, height] = fixtureSize(fixture);
  const { across, front } = fixtureAxes(fixture);
  const reset = () => cloths.forEach((c) => {
    c.cloth.color.copy(c.color);
    c.body.scale.set(1, 1, 1);
    c.body.rotation.set(0, 0, 0);
    c.body.position.set(0, 0, 0);
  });

  // The resident stands beside the rack, on whichever side has room.
  const room = cues.rack.room === 'outside' ? null : cues.rack.room;
  const options = [1, -1].map((s) => ctx.placer.near([at[0] + front[0] * 0.85 * s, at[1] + front[1] * 0.85 * s], { need: 0.32, room, radius: 1.3 }));
  const standAt = options.sort((a, b) => Math.hypot(a[0] - at[0], a[1] - at[1]) - Math.hypot(b[0] - at[0], b[1] - at[1]))[0];
  const faceRack = Math.atan2(at[1] - standAt[1], at[0] - standAt[0]);

  const resident = makeBean({ color: 0x38d9a9 });
  const shades = addSunglasses(resident);
  const sun = makeSunFace();
  const beam = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), glow(0xffd43b, 0.35));
  ctx.scene.add(resident, sun, beam);

  // The sun hangs in the open air: beyond the window or low wall the washing hangs next to.
  const edge = cues.opening ? cues.opening.at : at;
  const sunHome = [edge[0] + from[0] * 1.7, edge[1] + from[1] * 1.7];
  const sunAway = [edge[0] + from[0] * 5, edge[1] + from[1] * 5];
  const onRack = (k, side, up) => toWorld(at[0] + across[0] * width * k + front[0] * depth * side, at[1] + across[1] * width * k + front[1] * depth * side, up);

  const stampAt = 0.7;
  const h = measured.hours;
  const captions = {
    GOOD: `${h} hours of direct sun a day. Crisp and dry.`,
    BARELY: `${h} hours of direct sun a day. Still a bit damp.`,
    FAIL: measured.nextTo || (measured.metersToOpening !== null && measured.metersToOpening < 1.5) ? `Only ${h} hours of direct sun a day. Mushroom shirts.` : 'No window or opening beside the washing. Mushroom shirts.',
  };
  // How far in the sun has come: 1 = right outside, 0 = gone.
  const sunIn = (u) => (outcome === 'GOOD' ? easeOutBack(seg(u, 0.04, 0.26)) : easeOut(seg(u, 0.06, 0.24)) * (1 - easeInOut(seg(u, 0.44, 0.6))));

  return {
    id: scenario.id,
    title: 'SUNNY LAUNDRY',
    subtitle: 'direct sunlight on the washing',
    outcome,
    stampAt,
    caption: captions[outcome],
    focus: [at, standAt, ...(outcome === 'FAIL' ? [] : [sunHome])],
    sounds: {
      GOOD: [{ u: 0.05, name: 'whoosh', span: 0.2, gain: 0.5 }, { u: 0.28, name: 'sizzle', span: 0.2, gain: 0.35 }, { u: 0.44, name: 'pop' }, { u: 0.5, name: 'ding' }, { u: 0.58, name: 'ding' }],
      BARELY: [{ u: 0.06, name: 'whoosh', span: 0.18, gain: 0.4 }, { u: 0.44, name: 'whoosh', span: 0.16, gain: 0.4 }, { u: 0.56, name: 'patter', span: 0.3, gain: 0.35 }],
      FAIL: [0.2, 0.27, 0.34, 0.41, 0.48, 0.55].map((at) => ({ u: at, name: 'pop', gain: 0.8 })),
    }[outcome],

    setActive(on) {
      resident.visible = on;
      sun.visible = on && outcome !== 'FAIL';
      beam.visible = on && outcome !== 'FAIL';
      if (!on) reset();
    },

    shake() {
      return 0;
    },

    view() {
      if (outcome === 'FAIL') return { center: [(at[0] + standAt[0]) / 2, (at[1] + standAt[1]) / 2], half: 1.9 };
      const mid = [(standAt[0] + sunHome[0]) / 2, (standAt[1] + sunHome[1]) / 2];
      return { center: mid, half: Math.max(2.1, Math.hypot(standAt[0] - sunHome[0], standAt[1] - sunHome[1]) / 2 + 0.9) };
    },

    update(u, seconds) {
      reset();
      const pose = { x: standAt[0], y: standAt[1], heading: faceRack };
      // drips from wet washing; `wet` runs from 0 to 1
      const drip = (wet) => {
        for (let i = 0; i < 10; i++) {
          const age = (seconds * 1.5 + rnd(141, i)) % 1;
          if (rnd(142, i) < wet) fx.sphere(onRack(rnd(143, i) - 0.5, rnd(144, i) - 0.5, (height - 0.75) * (1 - age * age) + 0.03), [0.028, 0.045, 0.028], 0x4dabf7);
        }
      };

      if (outcome === 'FAIL') {
        shades.visible = false;
        sun.visible = false;
        beam.visible = false;
        // mushrooms pop up one after another, along the rails and on the washing itself
        cloths.forEach((c) => c.cloth.color.copy(c.color).lerp(WET, 0.25));
        const count = 13;
        for (let i = 0; i < count; i++) {
          const start = 0.18 + (i / count) * 0.4, grown = easeOutBack(seg(u, start, start + 0.08));
          if (grown <= 0) continue;
          const k = (((i * 5) % count) / (count - 1) - 0.5) * 0.95, side = [-0.42, 0.42, 0][i % 3];
          const s = (1.05 + 0.75 * rnd(152, i)) * grown * (1 + 0.04 * Math.sin(seconds * 5 + i)), foot = height + 0.02;
          fx.sphere(onRack(k, side, foot + 0.07 * s), [0.04 * s, 0.09 * s, 0.04 * s], 0xfff3dc);
          fx.sphere(onRack(k, side, foot + 0.16 * s), [0.12 * s, 0.07 * s, 0.12 * s], i % 3 === 2 ? 0xb5651d : 0xe03131);
          for (let j = 0; j < 4; j++) {
            const a = j * 1.57 + i, p = onRack(k, side, foot + 0.215 * s);
            p.x += Math.cos(a) * 0.06 * s;
            p.z += Math.sin(a) * 0.06 * s;
            fx.sphere(p, 0.02 * s, 0xffffff);
          }
        }
        const startled = seg(u, 0.24, 0.34);
        Object.assign(pose, { eyes: 1 + 0.6 * startled, mouth: 0.6 * startled, lean: -0.12 * startled });
        poseBean(resident, pose);
        return;
      }

      const k = sunIn(u), good = outcome === 'GOOD';
      const dry = good ? seg(u, 0.26, 0.46) : 0.45 * seg(u, 0.24, 0.44);
      const sx = lerp(sunAway[0], sunHome[0], k), sy = lerp(sunAway[1], sunHome[1], k), sh = lerp(3.8, 2.1, k);
      poseSunFace(sun, {
        x: sx, y: sy, h: sh, heading: lerpAngle(Math.atan2(at[1] - sy, at[0] - sx), ctx.towardCamera, 0.8),
        size: (good ? 1 : 0.7) * (1 + 0.04 * Math.sin(seconds * 9)), mood: good ? 0 : -0.7, spin: seconds * (good ? 1.6 : 0.5), visible: k > 0.02,
      });
      // the sunbeam onto the washing
      const shine = clamp01((k - 0.75) * 4);
      beam.visible = shine > 0;
      beam.scale.set(good ? 1.1 : 0.55, 0.7, 1);
      stretchBetween(beam, toWorld(sx, sy, sh), toWorld(at[0], at[1], height - 0.35));
      beam.material.opacity = (good ? 0.34 : 0.22) * shine * (0.88 + 0.12 * Math.sin(seconds * 20));

      const dance = good ? seg(u, 0.46, 0.56) : 0;
      cloths.forEach((c, i) => {
        c.cloth.color.copy(c.color).lerp(WET, 0.45 * (1 - dry));
        c.body.rotation.z = 0.28 * dance * Math.sin(seconds * 9 + i * 1.3);
        c.body.scale.setScalar(1 + 0.1 * dance);
      });
      drip(good ? 1 - dry * 1.2 : 1 - dry);
      // steam while it dries
      if (shine > 0 && (good ? dry < 1 : true)) {
        for (let i = 0; i < 10; i++) {
          const age = (seconds * 1.3 + i / 10) % 1;
          fx.sphere(onRack(rnd(153, i) - 0.5, rnd(154, i) - 0.5, height + 0.7 * age), (good ? 0.09 : 0.05) * Math.sin(Math.PI * age), 0xffffff);
        }
      }

      if (good) {
        const cool = seg(u, 0.48, 0.58);
        shades.visible = cool > 0;
        shades.position.y = 0.5 * (1 - easeOut(cool)); // they drop onto the nose
        Object.assign(pose, { heading: lerpAngle(faceRack, ctx.towardCamera, easeInOut(cool)), cheer: easeOut(cool), mouth: 0.6 * cool, bounce: 0.1, stride: seconds * 8, step: 0.4 * cool });
        for (let i = 0; i < 14 && dance > 0; i++) {
          const a = rnd(155, i) * 6.28, tw = 0.5 + 0.5 * Math.sin(seconds * 10 + i * 2);
          fx.box(toWorld(at[0] + Math.cos(a) * 0.85, at[1] + Math.sin(a) * 0.85, 0.8 + 1.1 * rnd(156, i)), [0.11 * tw * dance, 0.11 * tw * dance, 0.02], 0xffffff, 0, a, 0.785);
        }
      } else {
        // the sun has gone: fan the washing by hand
        const flap = seg(u, 0.54, 0.62);
        shades.visible = false;
        const beat = Math.sin(seconds * 16);
        Object.assign(pose, { reach: flap, cheer: 0.25 * flap * (1 + beat), eyes: 1 - 0.25 * flap, mouth: 0.5 * flap, lean: 0.12 * flap * beat, tint: 0xff6b6b, tintAmount: 0.35 * flap });
        if (flap > 0) {
          const c = Math.cos(faceRack), s = Math.sin(faceRack);
          fx.box(toWorld(standAt[0] + c * 0.45, standAt[1] + s * 0.45, 0.95 + 0.22 * beat), [0.5 * flap, 0.03, 0.34], 0xffffff, 0, faceRack + Math.PI / 2, 0.5 * beat);
          for (let i = 0; i < 6; i++) {
            const age = (seconds * 2 + i / 6) % 1, a = faceRack + Math.PI + (rnd(157, i) - 0.5) * 1.6;
            fx.sphere(toWorld(standAt[0] + Math.cos(a) * (0.2 + 0.5 * age), standAt[1] + Math.sin(a) * (0.2 + 0.5 * age), 1.15 - 0.5 * age * age), [0.03, 0.045, 0.03], 0x74c0fc);
          }
        }
      }
      poseBean(resident, pose);
    },

    drawHud(hud, u) {
      if (u < 0.1 || u > stampAt + 0.02) return;
      const a = clamp01((u - 0.1) * 12);
      if (outcome === 'FAIL') hud.badge(`DAY ${1 + Math.floor(seg(u, 0.12, 0.6) * 8.99)}: still wet`, '#c92a2a', a);
      else hud.badge(`${h} h of direct sun a day`, outcome === 'GOOD' ? '#2f9e44' : '#e8890c', a);
    },
  };
}
