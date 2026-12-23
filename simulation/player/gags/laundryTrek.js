// The "laundry trek" animations: carrying wet washing from the washing machine to the
// drying spot. GOOD: one turn, everything hung in a blur, then a cup of tea. BARELY: huffs
// along dropping socks. FAIL: a towering basket, days pass on the way, and the resident
// arrives with a long white beard. update(u) receives u from 0 to 1 across the beat and
// sets everything from scratch.

import { toWorld } from '../../../skills/besthouse/lib/model/houseScene.js';
import { makeBean, poseBean } from '../bean.js';
import { seg, easeInOut, easeOut, lerp, clamp01, rnd, easeOutBack } from '../fx.js';
import { makePath, lerpAngle, smoothed } from '../route.js';
import { makeBasket, poseBasket, addCup, addBeard, CLOTH_COLORS } from '../props.js';

export function createLaundryTrek(ctx, scenario) {
  const { cues, outcome, measured } = scenario;
  const fx = ctx.fx;
  const path = makePath(cues.path.length > 1 ? cues.path : [cues.path[0], cues.path[0]]);
  const L = path.length;
  const start = path.at(0), end = path.at(L);
  const spot = cues.spot.at, washer = cues.washer.at;
  const faceSpot = Math.atan2(spot[1] - end[1], spot[0] - end[0]);
  const faceWasher = Math.atan2(washer[1] - start[1], washer[0] - start[0]);

  const carrier = makeBean({ color: 0xffa94d });
  const basket = makeBasket(14);
  basket.position.set(0, 0.42, 0.36);
  carrier.userData.body.add(basket);
  const cup = addCup(carrier);
  const beard = addBeard(carrier);
  ctx.scene.add(carrier);

  const typeOf = new Map(ctx.house.level.rooms.map((r) => [r.id, r.type]));
  const names = { bedroom: 'a bedroom', living: 'the living room', dining: 'the dining room', study: 'the study' };
  const through = [...new Set((measured.roomsCrossed || []).map((id) => names[typeOf.get(id)] || 'a room'))];
  const doors = measured.doors, doorText = doors === 0 ? 'no doors' : doors === 1 ? '1 door' : `${doors} doors`;
  const via = through.length ? `, through ${through.join(' and ')}` : '';
  const captions = {
    GOOD: `${measured.meters} m and ${doorText} to the drying spot. Time for tea.`,
    BARELY: `${measured.meters} m and ${doorText}${via}. Socks overboard.`,
    FAIL: `${measured.meters} m and ${doorText}${via}. Grew a beard on the way.`,
  };
  // The washing on the drying rack is part of the house model. In this scenario the rack
  // starts empty and fills as the washing is hung.
  const rack = cues.spot.type === 'drying_rack' ? (ctx.house.fixtures.find((f) => f.fixture.type === 'drying_rack' && f.fixture.at[0] === spot[0] && f.fixture.at[1] === spot[1]) || {}).object : null;
  const washing = rack ? rack.garments : [];
  const showWashing = (share) => washing.forEach((g, i) => {
    const k = clamp01(share * washing.length - i);
    g.hang.visible = k > 0;
    g.body.scale.setScalar(Math.max(0.001, easeOutBack(k)));
  });

  const stampAt = 0.7;
  const walkTo = outcome === 'GOOD' ? 0.36 : 0.62;
  const walked = (u) => (outcome === 'FAIL' ? seg(u, 0.1, walkTo) : easeInOut(seg(u, 0.08, walkTo))) * L;
  const fallDir = ctx.placer.fallAngle(end, 1.1, faceSpot + Math.PI);

  return {
    id: scenario.id,
    title: 'LAUNDRY TREK',
    subtitle: 'from the washing machine to the drying spot',
    outcome,
    stampAt,
    caption: captions[outcome],
    focus: [washer, ...cues.path, spot],
    sounds: {
      GOOD: [{ u: 0.08, name: 'patter', span: 0.26, gain: 0.5 }, { u: 0.36, name: 'whoosh', span: 0.18 }, { u: 0.4, name: 'pop', gain: 0.5 }, { u: 0.46, name: 'pop', gain: 0.5 }, { u: 0.52, name: 'pop', gain: 0.5 }, { u: 0.6, name: 'ding' }],
      BARELY: [{ u: 0.08, name: 'patter', span: 0.52, gain: 0.45 }, { u: 0.2, name: 'pop', gain: 0.5 }, { u: 0.32, name: 'pop', gain: 0.5 }, { u: 0.44, name: 'pop', gain: 0.5 }, { u: 0.56, name: 'pop', gain: 0.5 }, { u: 0.64, name: 'squeak', span: 0.05, gain: 0.4 }],
      FAIL: [{ u: 0.02, name: 'boing', gain: 0.6 }, { u: 0.1, name: 'patter', span: 0.5, gain: 0.5 }, { u: 0.2, name: 'tick' }, { u: 0.3, name: 'tick' }, { u: 0.4, name: 'tick' }, { u: 0.5, name: 'tick' }, { u: 0.6, name: 'tick' }, { u: 0.64, name: 'crash', gain: 0.6 }],
    }[outcome],

    setActive(on) {
      carrier.visible = on;
      if (!on) showWashing(1);
    },

    shake() {
      return 0;
    },

    view(u) {
      return { center: smoothed((v) => path.at(walked(v)), u), half: outcome === 'FAIL' ? 2.6 : 2.2 };
    },

    update(u, seconds) {
      const d = walked(u);
      const p = path.at(d);
      const moving = d > 0 && d < L;
      const lifted = easeOut(seg(u, 0.0, 0.08));
      cup.visible = false;
      beard.visible = false;
      const pose = {
        x: p[0], y: p[1], heading: d <= 0 ? lerpAngle(faceWasher, path.heading(0), seg(u, 0.04, 0.1)) : d >= L ? lerpAngle(path.heading(L), faceSpot, clamp01((u - walkTo) * 12)) : path.heading(d),
        stride: d * 8, step: moving ? 0.9 : 0, bounce: 0.05, reach: 1,
      };

      if (outcome === 'GOOD') {
        const hang = seg(u, 0.36, 0.56), tea = seg(u, 0.56, 0.66);
        Object.assign(pose, { bounce: 0.12, mouth: 0.4, reach: tea > 0 ? 0.7 : 1, squash: 1 + 0.03 * Math.sin(seconds * 6) * tea, eyes: lerp(1, 0.55, tea), lean: -0.08 * tea });
        pose.heading = lerpAngle(pose.heading, ctx.towardCamera, easeInOut(tea));
        const left = Math.round(4 * (1 - hang));
        poseBasket(basket, { count: left, visible: tea === 0 });
        showWashing(seg(u, 0.4, 0.58));
        // the washing flies onto the rack
        for (let i = 0; i < 8; i++) {
          const t = seg(u, 0.36 + i * 0.022, 0.44 + i * 0.022);
          if (t <= 0 || t >= 1) continue;
          const to = [spot[0] + (rnd(121, i) - 0.5) * 1.0, spot[1] + (rnd(122, i) - 0.5) * 0.3];
          fx.box(toWorld(lerp(end[0], to[0], t), lerp(end[1], to[1], t), lerp(0.9, 1.3, t) + 0.6 * Math.sin(Math.PI * t)), [0.3, 0.4, 0.06], CLOTH_COLORS[i % CLOTH_COLORS.length], t * 9, t * 5, 0);
        }
        cup.visible = tea > 0;
        cup.scale.setScalar(Math.max(0.001, easeOutBack(tea)));
        if (tea >= 1) {
          for (let i = 0; i < 3; i++) {
            const age = (seconds * 0.9 + i / 3) % 1;
            fx.sphere(toWorld(p[0] + Math.cos(ctx.towardCamera) * 0.4, p[1] + Math.sin(ctx.towardCamera) * 0.4, 1.05 + 0.5 * age), 0.04 * (1 - age) + 0.015, 0xffffff);
          }
          for (let i = 0; i < 8; i++) {
            const a = rnd(123, i) * 6.28, tw = 0.5 + 0.5 * Math.sin(seconds * 10 + i * 2);
            fx.box(toWorld(spot[0] + Math.cos(a) * 0.8, spot[1] + Math.sin(a) * 0.5, 0.9 + 0.8 * rnd(124, i)), [0.09 * tw, 0.09 * tw, 0.02], 0xffffff, 0, a, 0.785);
          }
        }
      } else if (outcome === 'BARELY') {
        const tired = seg(u, 0.2, 0.62), there = seg(u, 0.62, 0.74);
        const dropped = Math.floor(Math.max(0, d - 0.5) / 0.6);
        Object.assign(pose, {
          stride: d * 9, lean: 0.12 + 0.2 * tired, eyes: lerp(1, 0.7, tired), mouth: 0.3 + 0.5 * tired, roll: 0.07 * Math.sin(d * 8) * (moving ? 1 : 0),
          tint: 0xff6b6b, tintAmount: 0.45 * tired, squash: 1 - 0.18 * easeOut(there),
        });
        poseBasket(basket, { count: Math.max(1, 7 - dropped), sway: 0.6 * Math.sin(seconds * 8) });
        showWashing(0.45 * seg(u, 0.72, 0.9)); // only what was not dropped gets hung
        // socks dropped along the way
        for (let i = 0; i < dropped; i++) {
          const k = 0.5 + i * 0.6, at = path.at(k), h = path.heading(k) + Math.PI / 2, side = (i % 2 ? 1 : -1) * 0.22;
          const fallen = clamp01((d - k) / 0.3);
          fx.box(toWorld(at[0] + Math.cos(h) * side, at[1] + Math.sin(h) * side, lerp(0.7, 0.04, easeOut(fallen))), [0.2, 0.035, 0.08], CLOTH_COLORS[i % CLOTH_COLORS.length], 0, i * 1.3 + (1 - fallen) * 4, 0);
        }
        // sweat
        for (let i = 0; i < 5; i++) {
          const age = (seconds * 2 + i / 5) % 1, a = path.heading(d) + Math.PI + (rnd(125, i) - 0.5) * 1.4;
          if (tired > 0) fx.sphere(toWorld(p[0] + Math.cos(a) * (0.2 + 0.5 * age), p[1] + Math.sin(a) * (0.2 + 0.5 * age), 1.1 - 0.5 * age * age), [0.03, 0.045, 0.03], 0x74c0fc);
        }
      } else {
        const trek = seg(u, 0.1, walkTo), topple = seg(u, 0.62, 0.72);
        const age = easeInOut(trek);
        Object.assign(pose, {
          stride: d * 6, step: moving ? 0.6 : 0, lean: 0.1 + 0.3 * age - 1.2 * easeInOut(topple), eyes: lerp(1, 0.55, age), mouth: 0.2 + 0.5 * age, bounce: 0.03,
          roll: 0.06 * Math.sin(d * 5) * (moving ? 1 : 0), squash: 1 - 0.1 * age, tint: 0xadb5bd, tintAmount: 0.5 * age,
        });
        if (topple > 0) pose.heading = lerpAngle(faceSpot, fallDir + Math.PI, easeInOut(topple));
        showWashing(0); // nothing reaches the rack
        poseBasket(basket, { count: 14 * lifted, sway: (0.9 + 1.4 * age) * Math.sin(seconds * 6), visible: topple < 0.5 });
        beard.visible = age > 0.12;
        beard.scale.set(1, Math.max(0.05, age), 1);
        beard.position.y = 0.74 * (1 - Math.max(0.05, age)); // grows downward from the chin
        // drips from the wet tower early on
        for (let i = 0; i < 5; i++) {
          const a2 = (seconds * 1.6 + i / 5) % 1;
          if (age < 0.6) fx.sphere(toWorld(p[0] + (rnd(126, i) - 0.5) * 0.4, p[1] + (rnd(127, i) - 0.5) * 0.4, 1.3 - 1.25 * a2 * a2), [0.025, 0.045, 0.025], 0x74c0fc);
        }
        // the tower topples: clothes all over the floor, stiff and dry
        fx.burst(toWorld(end[0] + Math.cos(faceSpot) * 0.4, end[1] + Math.sin(faceSpot) * 0.4, 1.6), (u - 0.66) * ctx.beatSeconds, { seed: 128, count: 16, colors: CLOTH_COLORS, speed: 1.7, up: 1.8, life: 0.7, size: 0.2, rest: true, stretch: 1.4 });
      }
      poseBean(carrier, pose);
    },

    drawHud(hud, u) {
      if (u < 0.08 || u > stampAt + 0.02) return;
      const a = clamp01((u - 0.08) * 12);
      if (outcome === 'FAIL') {
        const day = 1 + Math.floor(seg(u, 0.1, walkTo) * 6.99);
        hud.badge(`DAY ${day}`, '#c92a2a', a);
      } else {
        hud.badge(`hassle: ${measured.seconds}`, outcome === 'GOOD' ? '#2f9e44' : '#e8890c', a);
      }
    },
  };
}
