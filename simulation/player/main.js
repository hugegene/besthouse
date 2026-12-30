// The video player page. It builds the 3D house, then exposes window.drawFrame(n), which
// draws frame n of the video, and window.renderFrame(n), which also returns it as a JPEG. Every frame is computed from its
// frame number alone, so the same house always produces exactly the same video.

import * as THREE from 'three';
import { buildHouseScene, toWorld, PALETTE, mat } from '../../skills/besthouse/lib/model/houseScene.js';
import { makeFreeRegion, distPointSegment, planDirection, fixtureAxes, fixtureSize } from '../../skills/besthouse/lib/schema/geometry.js';
import { VIDEO_DEFAULTS } from './videoSettings.js';
import { CameraRig } from './camera.js';
import { Fx, easeInOut, easeOut, clamp01, lerp, rnd } from './fx.js';
import { Hud, PANEL_WIDTH } from './hud.js';
import { makePlacer } from './place.js';
import { createToiletDash } from './gags/toiletDash.js';
import { createDirtyLegs } from './gags/dirtyLegs.js';
import { createFridgeDelivery } from './gags/fridgeDelivery.js';
import { createMattressDelivery } from './gags/mattressDelivery.js';
import { createDaylight } from './gags/daylight.js';
import { createSun } from './gags/sun.js';
import { createAircon } from './gags/aircon.js';
import { createFumes } from './gags/fumes.js';
import { createLaundryTrek } from './gags/laundryTrek.js';
import { createDryingSun } from './gags/dryingSun.js';
import { createDustCatchers } from './gags/dustCatchers.js';
import { createFloorLegs } from './gags/floorLegs.js';
import { createCabinets } from './gags/cabinets.js';
import { createHandWash } from './gags/handWash.js';

const GAGS = {
  toilet_dash: createToiletDash, dirty_legs: createDirtyLegs, fridge_delivery: createFridgeDelivery,
  mattress_delivery: createMattressDelivery, daylight: createDaylight, sun: createSun, aircon: createAircon,
  fumes: createFumes, laundry_trek: createLaundryTrek, drying_sun: createDryingSun,
  // measured, and so played, only when the home was sent as a furnished 3D model
  dust_catchers: createDustCatchers, floor_legs: createFloorLegs, cabinets: createCabinets, hand_wash: createHandWash,
};

// The parts of the picture the 3D action must stay inside, in screen units from -1 to 1.
// Vertical: the title is above the action and the stamp below it. Horizontal: all words are
// in a panel on the left (see hud.js) and the action fills the rest.
const AREAS = {
  vertical: { safe: { l: -0.9, r: 0.9, b: -0.5, t: 0.58 }, overview: { l: -0.92, r: 0.92, b: -0.6, t: 0.5 }, outro: { l: -0.7, r: 0.7, b: 0.58, t: 0.93 }, shift: 0 },
  horizontal: { safe: { l: -0.27, r: 0.96, b: -0.92, t: 0.9 }, overview: { l: -0.26, r: 0.95, b: -0.86, t: 0.86 }, outro: { l: 0, r: 0.95, b: -0.8, t: 0.8 }, shift: PANEL_WIDTH / 1920 },
};

// How much wider than the action itself the camera's view is while it follows the action.
const FOLLOW_WIDTH = 1.35;

try {
  // Where the house, its score and the video settings come from. A page may name another
  // address on this same website with <html data-source="/...">.
  const named = document.documentElement.dataset.source || '';
  const source = /^\/[A-Za-z0-9_\-./]+(\?shape=[a-z]+)?$/.test(named) && !named.startsWith('//') ? named : '/__besthouse/data.json';
  const answer = await fetch(source);
  if (!answer.ok) throw new Error(`the house could not be loaded (${answer.status})`);
  const data = await answer.json();
  const { house: houseData, result, video } = data;
  const W = video.width, H = video.height, fps = video.fps;
  const area = W > H ? AREAS.horizontal : AREAS.vertical, SAFE = area.safe;

  const glCanvas = document.getElementById('gl');
  glCanvas.width = W;
  glCanvas.height = H;
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.autoClear = false; // each frame is cleared by hand, because the sky is drawn as a separate layer

  const out = document.getElementById('frame');
  out.width = W;
  out.height = H;
  const g2 = out.getContext('2d');
  const hud = new Hud(g2, W, H);

  const scene = new THREE.Scene();
  // Walls stand at their full height, with the windows cut out of them. The camera looks
  // down steeply so that the rooms can still be seen over the walls.
  const wallHeight = Number(video.wallHeight) || houseData.levels?.[0]?.ceilingHeight || 2.6;
  const house = buildHouseScene(houseData, { wallHeight });
  scene.add(house.group);
  const b = house.bounds;
  const region = makeFreeRegion(house.level, house.info, houseData.entrance);

  // A home on the ground stands on a lawn. A home on an upper storey floats in the sky on
  // its own floor slab, with clouds below, so that height can be seen.
  const sky = (houseData.storey ?? 1) >= 2;
  const backdrop = new THREE.Color(sky ? 0xa8d8f8 : PALETTE.ground);
  // The clouds are a backdrop: they are drawn first, in a scene of their own, so that a
  // cloud can never hide the home or somebody falling past it.
  const skyScene = sky ? new THREE.Scene() : null;
  (skyScene || scene).background = backdrop.clone();
  if (sky) {
    skyScene.add(new THREE.HemisphereLight(0xffffff, 0x9ec5e8, 2.2));
    // the floor slab follows the outline of the rooms, so that there is only air beside them
    for (const room of house.level.rooms) {
      const shape = new THREE.Shape(room.outline.map((p) => new THREE.Vector2(p[0], p[1])));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.09, bevelSegments: 1 });
      geo.rotateX(-Math.PI / 2);
      const slab = new THREE.Mesh(geo, mat(0xcfc8bb));
      slab.position.y = -0.46;
      slab.receiveShadow = true;
      scene.add(slab);
    }
    const puff = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.45 });
    const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), puff, 400);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, span = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) / 2;
    let count = 0;
    for (let k = 0; k < 64; k++) {
      // a ring of clouds around the home, and a wide layer far below it
      const near = k < 22;
      const ang = rnd(301, k) * Math.PI * 2, far = near ? span + 3 + 9 * rnd(302, k) : 30 * Math.sqrt(rnd(302, k));
      const height = near ? -2.5 - 6 * rnd(303, k) : -13 - 14 * rnd(303, k);
      const size = near ? 0.7 + 0.7 * rnd(304, k) : 1.4 + 1.6 * rnd(304, k);
      for (let i = 0; i < 5; i++) {
        v.copy(toWorld(cx + Math.cos(ang) * far + (i - 2) * size * 0.8, cy + Math.sin(ang) * far + (rnd(305, k * 7 + i) - 0.5) * size, height + (rnd(306, k * 7 + i) - 0.5) * size * 0.4));
        const r = size * (0.6 + 0.5 * rnd(307, k * 7 + i)) * (i === 2 ? 1.25 : 1);
        m4.compose(v, q.identity(), sc.set(r, r * 0.62, r));
        clouds.setMatrixAt(count++, m4);
      }
    }
    clouds.count = count;
    clouds.frustumCulled = false;
    skyScene.add(clouds);
  } else {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mat(PALETTE.ground));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
  }

  // A paved landing outside the front door.
  if (region.porch) {
    const p = region.porch;
    const thick = sky ? 0.45 : 0.04;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(p.halfAlong * 2, thick, p.depth), mat(0xd9d4c7));
    slab.position.copy(toWorld(p.at[0] + p.outward[0] * (p.depth / 2 + 0.05), p.at[1] + p.outward[1] * (p.depth / 2 + 0.05), sky ? -0.225 : 0.02));
    slab.rotation.y = Math.atan2(p.dir[1], p.dir[0]);
    slab.receiveShadow = true;
    scene.add(slab);
  }

  // Camera: pick the side from which the whole house fills the picture best.
  const rig = new CameraRig(W / H, { elevation: Number(video.elevation) || VIDEO_DEFAULTS.elevation });
  if (area.shift) rig.setShift(area.shift, W, H);
  const camera = rig.camera;
  const boxPoints = (minX, minY, maxX, maxY, top, base = 0) => {
    const pts = [];
    for (const x of [minX, maxX]) for (const y of [minY, maxY]) for (const h of [base, base + top]) pts.push(toWorld(x, y, h));
    return pts;
  };
  const housePoints = boxPoints(b.minX - 0.4, b.minY - 0.4, b.maxX + 0.4, b.maxY + 0.4, wallHeight);
  // Prefer a side from which the air-conditioner outdoor unit is not hidden behind the home.
  const unit = result.scenarios.find((s) => s.id === 'aircon' && s.cues)?.cues;
  let unitSide = null;
  if (unit) {
    unitSide = unit.outward || [unit.unit.at[0] - (b.minX + b.maxX) / 2, unit.unit.at[1] - (b.minY + b.maxY) / 2];
    const len = Math.hypot(unitSide[0], unitSide[1]) || 1;
    unitSide = [unitSide[0] / len, unitSide[1] / len];
  }
  rig.chooseAzimuth(housePoints, SAFE, (az) => (unitSide && unitSide[0] * Math.sin(az) - unitSide[1] * Math.cos(az) < -0.25 ? 1.5 : 1));
  const overview = rig.fit(housePoints, area.overview).position;
  const farAway = overview.clone().addScaledVector(rig.back, 7);

  // Light from over the viewer's left shoulder.
  const hemi = new THREE.HemisphereLight(0xffffff, 0xb9a98f, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
  const center = toWorld((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, 0);
  const flatBack = new THREE.Vector3(rig.back.x, 0, rig.back.z).normalize();
  // High in the sky, so that the full-height walls throw only short shadows into the rooms.
  sun.position.copy(center).addScaledVector(rig.right, -9).addScaledVector(flatBack, 6).add(new THREE.Vector3(0, 36, 0));
  sun.target.position.copy(center);
  sun.castShadow = true;
  const reach = Math.max(b.maxX - b.minX, b.maxY - b.minY) / 2 + 5;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 120 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // The washing on every drying rack leans toward the camera, as if in a breeze, and sways.
  const washing = [];
  for (const f of house.fixtures) {
    if (!f.object.garments) continue;
    const turn = f.object.rotation.y;
    const towardCamera = Math.sin(turn) * rig.back.x + Math.cos(turn) * rig.back.z >= 0 ? -1 : 1;
    f.object.garments.forEach((g, i) => washing.push({ g, sign: towardCamera, phase: i * 1.7 }));
  }

  const fx = new Fx(scene);
  // How bright the daylight is this frame (1 = normal). A gag may turn it down; it is reset every frame.
  let daylight = 1;
  const ctx = {
    scene, house, houseData, result, fx, rig, sky, beatSeconds: video.beatSeconds,
    placer: makePlacer(house.level, house.info, houseData.cabinets),
    towardCamera: Math.atan2(-rig.back.z, rig.back.x), // the plan angle that faces the camera
    setDaylight(v) { daylight = v; },
  };

  // One beat per scenario that has an animation.
  const wanted = video.only && video.only.length ? new Set(video.only) : null;
  const beats = result.scenarios.filter((s) => s.cues && GAGS[s.id] && (!wanted || wanted.has(s.id)))
    .map((s) => Object.assign(GAGS[s.id](ctx, s), { points: s.points, maxPoints: s.maxPoints }));
  for (const beat of beats) {
    const xs = beat.focus.map((p) => p[0]), ys = beat.focus.map((p) => p[1]);
    let minX = Math.min(...xs) - 1.5, maxX = Math.max(...xs) + 1.5, minY = Math.min(...ys) - 1.5, maxY = Math.max(...ys) + 1.5;
    const grow = (lo, hi, min) => (hi - lo < min ? [(lo + hi) / 2 - min / 2, (lo + hi) / 2 + min / 2] : [lo, hi]);
    [minX, maxX] = grow(minX, maxX, 7.5);
    [minY, maxY] = grow(minY, maxY, 7.5);
    beat.cameraAt = rig.fit(boxPoints(minX, minY, maxX, maxY, 1.9), SAFE).position;
    beat.setActive(false);
  }

  // A full-height wall hides the floor just behind it from the camera. A wall that would
  // hide the action of the moment turns see-through; every other wall stays solid.
  const flat = Math.hypot(rig.back.x, rig.back.z) || 1;
  const toCamera = [rig.back.x / flat, -rig.back.z / flat]; // on the plan
  const hiddenDepth = wallHeight / Math.tan(rig.elevation); // how far behind a wall the floor is hidden
  const fadeable = [];
  const addFadeable = (meshes, a, c) => {
    const copies = new Map();
    for (const mesh of meshes) {
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const mine = list.map((m) => copies.get(m) || copies.set(m, m.clone()).get(m));
      mesh.material = Array.isArray(mesh.material) ? mine : mine[0];
    }
    const back = [toCamera[0] * hiddenDepth, toCamera[1] * hiddenDepth];
    fadeable.push({ materials: [...copies.values()], hidden: [a, c, [c[0] - back[0], c[1] - back[1]], [a[0] - back[0], a[1] - back[1]]] });
  };
  for (const w of house.walls) addFadeable(w.object.children, w.record.a, w.record.b);
  for (const d of house.doors.values()) if (d.over) addFadeable([d.over], d.record.a, d.record.b);
  // Furniture, equipment and cabinets that stand close behind a wall would never be seen: when a
  // wall hides most of one, that wall is see-through all the time.
  const wallTops = house.walls.map((w) => Math.max(0, ...w.object.children.map((m) => m.position.y + m.geometry.parameters.height / 2)));
  const hiddenBy = (k, p, height) => { // does wall k stand between this point and the camera that shows the whole home?
    const to = [overview.x - p[0], -overview.z - p[1]]; // on the plan
    const { a, b: c } = house.walls[k].record, dir = [c[0] - a[0], c[1] - a[1]], det = to[0] * -dir[1] + to[1] * dir[0];
    if (Math.abs(det) < 1e-6) return false;
    const q = [a[0] - p[0], a[1] - p[1]];
    const far = (q[0] * -dir[1] + q[1] * dir[0]) / det, along = (to[0] * q[1] - to[1] * q[0]) / det;
    return far > 0 && along >= 0 && along <= 1 && height + far * (overview.y - height) < wallTops[k];
  };
  const things = [
    ...house.fixtures.map((f) => ({ size: fixtureSize(f.fixture), at: f.fixture.at, ...fixtureAxes(f.fixture) })),
    ...house.cabinets.map(({ cabinet: c }) => ({ size: [c.size[0], c.size[1], c.top], at: c.at, ...fixtureAxes({}) })),
  ];
  for (const { size: [w, d, h], at, across, front } of things) {
    const spots = [-0.4, -0.2, 0, 0.2, 0.4].flatMap((i) => [-0.4, 0, 0.4].map((j) => [0, 1].map((k) => at[k] + across[k] * w * i + front[k] * d * j)));
    const by = house.walls.map((_, k) => spots.map((p) => hiddenBy(k, p, h)));
    const hidden = spots.filter((_, i) => by.some((list) => list[i])).length;
    if (hidden > spots.length / 2) by.forEach((list, k) => { if (list.some(Boolean)) fadeable[k].most = 0.3; });
  }
  // How far a point on the plan is from a four-cornered patch (0 when inside it).
  const distToPatch = (p, patch) => {
    let inside = true, turn = 0, nearest = Infinity;
    for (let i = 0; i < patch.length; i++) {
      const a = patch[i], c = patch[(i + 1) % patch.length];
      const cross = (c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0]);
      if (Math.abs(cross) > 1e-9) {
        if (turn === 0) turn = Math.sign(cross);
        else if (Math.sign(cross) !== turn) inside = false;
      }
      nearest = Math.min(nearest, distPointSegment(p, a, c));
    }
    return inside ? 0 : nearest;
  };
  // 1 = solid. The patch of floor around the action that must stay in view is about a
  // meter across, a little more when the camera stands further back.
  const wallShown = (item, beat, u) => {
    const most = item.most ?? 1;
    if (!beat) return most;
    const v = beat.view(u);
    if (v.whole) return v.reveal.some((p) => distToPatch(p, item.hidden) < 0.1) ? 0.16 : most;
    const k = clamp01((distToPatch(v.center, item.hidden) - Math.min(1.2, v.half * 0.45)) / 0.6);
    return Math.min(most, lerp(0.16, 1, k * k * (3 - 2 * k)));
  };
  const showWall = (item, shown) => {
    const see = shown < 0.995;
    for (const m of item.materials) {
      if (m.transparent !== see) {
        m.transparent = see;
        m.depthWrite = !see;
        m.needsUpdate = true;
      }
      m.opacity = see ? shown : 1;
    }
  };

  // During a beat the camera first shows the whole route, then moves in and follows the action.
  // view(u) gives the patch of floor to frame: its center, half its width, and optionally its
  // height above (or below) the floor. { whole: true, reveal: [points] } frames the whole home
  // instead and keeps those points clear of walls.
  // The patch is widened, so that the rooms around the action can be seen, and slid toward the
  // home where it would show only the outside. All of the scenario's own patch stays in it.
  const wholeHome = Math.max(b.maxX - b.minX, b.maxY - b.minY) / 2 + 0.5; // never wider than the home
  const followAt = (beat, u) => {
    const v = beat.view(u);
    if (v.whole) return rig.fit(housePoints, SAFE).position;
    const half = Math.max(v.half, Math.min(v.half * FOLLOW_WIDTH, wholeHome)), spare = half - v.half;
    const slide = (c, lo, hi) => {
      const inside = hi - lo > 2 * half ? Math.max(lo + half, Math.min(hi - half, c)) : (lo + hi) / 2;
      return c + Math.max(-spare, Math.min(spare, inside - c));
    };
    const x = slide(v.center[0], b.minX - 0.4, b.maxX + 0.4), y = slide(v.center[1], b.minY - 0.4, b.maxY + 0.4);
    return rig.fit(boxPoints(x - half, y - half, x + half, y + half, 1.9, v.height || 0), SAFE).position;
  };
  const beatCamera = (beat, u) => new THREE.Vector3().lerpVectors(beat.cameraAt, followAt(beat, u), easeInOut(clamp01((u - 0.08) / 0.2)));
  // For the score card the house sits above the card, or beside it in a horizontal video.
  const outroView = rig.fit(housePoints, area.outro).position;

  const I = video.introSeconds, D = video.beatSeconds, O = video.outroSeconds;
  const total = I + beats.length * D + O;
  const project = (v) => {
    const n = v.clone().project(camera);
    return { x: (n.x * 0.5 + 0.5) * W, y: (-n.y * 0.5 + 0.5) * H };
  };
  const camPos = new THREE.Vector3();

  // The video opens on the whole home seen from above. With `hook` on, it opens on the climax
  // of the home's worst scenario instead.
  let hook = null;
  if (video.hook === true) for (const beat of beats) if (!hook || beat.points / beat.maxPoints < hook.points / hook.maxPoints) hook = beat;
  const hookFrom = hook ? Math.max(0.1, hook.stampAt - 0.34) : 0, hookTo = hook ? hook.stampAt - 0.02 : 0;

  // Draws frame n onto the visible canvas.
  window.drawFrame = (n) => {
    const t = n / fps;
    let beat = null, u = 0, outro = -1;
    let before = null, beforeU = 1, settle = 1; // for the walls: what was on screen just before, and how far the change has got
    if (t < I) {
      if (hook) {
        beat = hook;
        u = lerp(hookFrom, hookTo, t / I);
        camPos.copy(followAt(beat, u));
      } else camPos.lerpVectors(farAway, overview, easeOut(clamp01(t / (I * 0.6))));
    } else if (t < I + beats.length * D) {
      const index = Math.min(beats.length - 1, Math.floor((t - I) / D));
      beat = beats[index];
      u = (t - I - index * D) / D;
      const from = index === 0 ? overview : beatCamera(beats[index - 1], 1);
      const moved = easeInOut(clamp01((u * D) / Math.min(0.4, D * 0.25)));
      camPos.lerpVectors(from, beatCamera(beat, u), moved);
      before = index === 0 ? null : beats[index - 1];
      settle = moved;
    } else {
      outro = (t - I - beats.length * D) / O;
      const from = beats.length ? beatCamera(beats[beats.length - 1], 1) : overview;
      settle = easeInOut(clamp01((outro * O) / 0.5));
      camPos.lerpVectors(from, outroView, settle);
      before = beats.length ? beats[beats.length - 1] : null;
    }
    if (!video.solidWalls) for (const item of fadeable) showWall(item, lerp(wallShown(item, before, beforeU), wallShown(item, beat, u), settle));

    for (const w of washing) w.g.hang.rotation.x = w.sign * (w.g.tilt + 0.09 * Math.sin(t * 2.4 + w.phase));
    fx.begin();
    daylight = 1;
    for (const other of beats) other.setActive(other === beat);
    if (beat) {
      beat.update(u, u * D);
      const shake = beat.shake();
      if (shake) camPos.addScaledVector(rig.right, shake * Math.sin(t * 93)).addScaledVector(rig.up, shake * Math.cos(t * 71));
    }
    fx.end();
    hemi.intensity = 1.25 * daylight;
    sun.intensity = 2.2 * daylight;
    (skyScene || scene).background.copy(backdrop).multiplyScalar(0.25 + 0.75 * Math.min(1, daylight));

    camera.position.copy(camPos);
    camera.updateMatrixWorld();
    renderer.clear();
    if (skyScene) {
      renderer.render(skyScene, camera);
      renderer.clearDepth();
    }
    renderer.render(scene, camera);
    g2.drawImage(glCanvas, 0, 0);

    if (outro < 0) hud.panel(t < I ? clamp01(t / 0.25) : 1);
    if (beat && t >= I) hud.title(beat.title, clamp01((u * D) / 0.22), beat.subtitle);
    hud.quiet = t < I;
    if (beat) beat.drawHud(hud, u, project, n);
    const compassShown = t < I && !hook ? clamp01((t / I) * 4) : beat && beat.compass && t >= I ? clamp01((u * D) / 0.3) : 0;
    if (compassShown > 0) {
      const from = project(center), onScreen = (bearing) => {
        const d = planDirection(houseData, bearing), q = project(center.clone().add(new THREE.Vector3(d[0], 0, -d[1]))), len = Math.hypot(q.x - from.x, q.y - from.y) || 1;
        return [(q.x - from.x) / len, (q.y - from.y) / len];
      };
      hud.compass(onScreen(0), onScreen(270), compassShown, !!houseData.northAssumed);
    }
    if (beat && t >= I) {
      const age = (u - beat.stampAt) * D;
      hud.stamp(beat.outcome, age);
      hud.caption(beat.caption, clamp01((age - 0.14) / 0.12)); // after the stamp has landed
    }
    if (t < I) hud.intro(t / I, !!hook);
    else if (hook) hud.flash(1 - (t - I) / 0.14);
    if (outro >= 0) hud.scoreCard(result, outro, video.note || '');
  };
  // Draws frame n and returns it as a JPEG picture, for the video file.
  window.renderFrame = (n) => {
    window.drawFrame(n);
    return out.toDataURL('image/jpeg', video.jpegQuality ?? 0.92);
  };

  // When each sound plays, in seconds from the start of the video.
  const soundEvents = [{ t: 0, name: 'whoosh', dur: 0.5 }, { t: 0.2, name: 'pop' }];
  if (hook) {
    for (const e of hook.sounds || []) {
      if (e.u < hookFrom || e.u > hookTo) continue;
      soundEvents.push({ t: ((e.u - hookFrom) / (hookTo - hookFrom)) * I, name: e.name, dur: e.span ? Math.min(e.span * D, I * 0.8) : undefined, gain: (e.gain ?? 1) * 0.8 });
    }
    soundEvents.push({ t: I, name: 'whoosh', dur: 0.25 });
  }
  beats.forEach((beat, k) => {
    const start = I + k * D;
    for (const e of beat.sounds || []) soundEvents.push({ t: start + e.u * D, name: e.name, dur: e.span ? e.span * D : undefined, gain: e.gain });
    soundEvents.push({ t: start + beat.stampAt * D, name: 'stamp' });
    soundEvents.push({ t: start + beat.stampAt * D + 0.05, name: beat.outcome.toLowerCase() });
  });
  const outroStart = I + beats.length * D;
  const rows = result.scenarios.length, rowStep = 0.42 / Math.max(rows, 1);
  soundEvents.push({ t: outroStart, name: 'whoosh', dur: 0.4 });
  result.scenarios.forEach((_, i) => soundEvents.push({ t: outroStart + (0.1 + i * rowStep) * O + 0.03, name: 'tick' }));
  soundEvents.push({ t: outroStart + (0.16 + rows * rowStep) * O + 0.08, name: 'tada' });
  window.soundEvents = soundEvents;
  window.totalSeconds = total;
  // One good moment per scenario (just after its stamp lands) and one of the score card.
  window.beatTimes = beats.map((beat, k) => ({ id: beat.id, at: Math.min(I + (k + 1) * D - 0.05, I + k * D + beat.stampAt * D + 0.3) }));
  window.beatStarts = beats.map((beat, k) => ({ id: beat.id, at: I + k * D })); // the marks on the website's slider
  window.beatStarts.push({ id: 'score_card', at: outroStart });
  window.beatTimes.push({ id: 'score_card', at: total - 0.4 });

  window.totalFrames = Math.round(total * fps);
  window.playerReady = true;
} catch (err) {
  window.playerError = String(err && err.stack ? err.stack : err);
}
