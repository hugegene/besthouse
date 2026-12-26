// Cartoon props shared by the animations: a dog, a houseplant, the sun with
// a face, fans, a laundry basket, a bendable mattress, a parachute and small things the
// characters hold or wear. Like the characters, every prop is posed from scratch each frame.

import * as THREE from 'three';
import { mat, addBox, addCylinder, toWorld, LAUNDRY_COLORS } from '../../skills/besthouse/lib/model/houseScene.js';

// A material that ignores the lights (it glows in the dark).
export function glow(color, opacity = 1, extra = {}) {
  return new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, ...extra });
}

// Puts an object on the plan at (x, y), `h` meters up, with its own +Z facing plan angle `heading`.
export function place(object, x, y, h = 0, heading = 0) {
  object.position.copy(toWorld(x, y, h));
  object.rotation.y = heading + Math.PI / 2;
}

// Stretches a mesh whose shape is one unit long along its own Z axis so that it runs from a to b.
const up = new THREE.Vector3(0, 1, 0);
export function stretchBetween(mesh, a, b) {
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.up.copy(up);
  mesh.lookAt(b);
  mesh.scale.z = Math.max(0.001, a.distanceTo(b));
}
export function makeRope(color = 0xe8590c, thick = 0.03) {
  const rope = new THREE.Mesh(new THREE.BoxGeometry(thick, thick, 1), mat(color));
  rope.castShadow = true;
  return rope;
}

// ---------------------------------------------------------------------------
// Animals and machines
// ---------------------------------------------------------------------------

export function makeDog(color = 0xb07a4a) {
  const root = new THREE.Group();
  const dark = 0x7a5230;
  addBox(root, 0.24, 0.22, 0.52, color, 0, 0.36, 0);
  addBox(root, 0.25, 0.06, 0.06, 0xe03131, 0, 0.45, 0.22); // collar
  const head = new THREE.Group();
  head.position.set(0, 0.52, 0.3);
  addBox(head, 0.22, 0.2, 0.22, color, 0, 0, 0);
  addBox(head, 0.12, 0.09, 0.12, 0xe9c9a0, 0, -0.04, 0.15);
  addBox(head, 0.05, 0.04, 0.03, 0x111111, 0, 0, 0.22);
  for (const sx of [-1, 1]) {
    addBox(head, 0.06, 0.14, 0.05, dark, sx * 0.11, 0.05, -0.04).rotation.z = sx * -0.3;
    addBox(head, 0.035, 0.035, 0.02, 0x111111, sx * 0.055, 0.04, 0.115);
  }
  root.add(head);
  const tail = new THREE.Group();
  tail.position.set(0, 0.45, -0.26);
  addBox(tail, 0.05, 0.22, 0.05, dark, 0, 0.1, -0.02);
  root.add(tail);
  const legs = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.08, 0.26, sz * 0.19);
    addBox(leg, 0.07, 0.26, 0.07, dark, 0, -0.13, 0);
    root.add(leg);
    legs.push(leg);
  }
  root.userData = { head, tail, legs };
  return root;
}

export function poseDog(dog, { x, y, heading = 0, stride = 0, step = 1, wag = 0, sit = 0, visible = true }) {
  dog.visible = visible;
  place(dog, x, y, 0.02 * Math.abs(Math.sin(stride * 2)) * step, heading);
  dog.rotation.x = -0.5 * sit;
  dog.userData.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(stride + (i % 3 === 0 ? 0 : Math.PI)) * 0.7 * step; });
  dog.userData.tail.rotation.z = Math.sin(wag) * 0.7;
  dog.userData.tail.rotation.x = -0.5;
  dog.userData.head.rotation.z = Math.sin(wag * 0.5) * 0.12;
}


export function makePlant() {
  const root = new THREE.Group();
  addCylinder(root, 0.15, 0.11, 0.22, 0xc9744a, 0, 0.11, 0, 14);
  const stem = new THREE.Group();
  stem.position.y = 0.2;
  addCylinder(stem, 0.022, 0.03, 0.62, 0x2f9e44, 0, 0.31, 0, 8);
  const leaf = mat(0x40c057);
  for (const [sx, h, tilt] of [[-1, 0.26, 0.7], [1, 0.4, -0.7], [-1, 0.52, 0.5]]) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), leaf);
    l.scale.set(1.1, 0.22, 0.55);
    l.position.set(sx * 0.12, h, 0);
    l.rotation.z = tilt;
    l.castShadow = true;
    stem.add(l);
  }
  const flower = new THREE.Group();
  flower.position.y = 0.66;
  for (let i = 0; i < 6; i++) {
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mat(0xff6b9d));
    petal.scale.set(1, 0.4, 1);
    petal.position.set(Math.cos((i * Math.PI) / 3) * 0.085, 0, Math.sin((i * Math.PI) / 3) * 0.085);
    flower.add(petal);
  }
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), mat(0xffd43b));
  eye.scale.y = 0.6;
  flower.add(eye);
  stem.add(flower);
  root.add(stem);
  root.userData = { stem, flower };
  return root;
}

// toward: plan angle the plant leans to; lean in radians; bloom 0..1.
export function posePlant(plant, { x, y, toward = 0, lean = 0, bloom = 0, droop = 0, visible = true }) {
  plant.visible = visible;
  place(plant, x, y, 0, toward);
  plant.userData.stem.rotation.x = lean;
  plant.userData.stem.scale.y = 1 - 0.25 * droop;
  plant.userData.flower.scale.setScalar(Math.max(0.001, bloom));
  plant.userData.flower.rotation.x = 0.6; // the flower looks up at the camera a little
}

// ---------------------------------------------------------------------------
// The sun, as a character
// ---------------------------------------------------------------------------

export function makeSunFace() {
  const root = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xffc928, emissive: 0xff9500, emissiveIntensity: 0.75, roughness: 0.6 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.55, 28, 20), skin);
  root.add(ball);
  const rays = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const ray = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.36, 8), skin);
    const a = (i / 10) * Math.PI * 2;
    ray.position.set(Math.cos(a) * 0.76, Math.sin(a) * 0.76, 0);
    ray.rotation.z = a - Math.PI / 2;
    rays.add(ray);
  }
  root.add(rays);
  const black = glow(0x1f2430), white = glow(0xffffff);
  const eyes = [], brows = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), white);
    eye.position.set(sx * 0.2, 0.12, 0.47);
    eye.scale.z = 0.5;
    root.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), black);
    pupil.position.set(sx * 0.2, 0.11, 0.52);
    pupil.scale.z = 0.5;
    root.add(pupil);
    eyes.push(eye, pupil);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.04), black);
    brow.position.set(sx * 0.2, 0.27, 0.5);
    root.add(brow);
    brows.push(brow);
  }
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 10), black);
  mouth.position.set(0, -0.17, 0.48);
  root.add(mouth);
  const cheeks = [];
  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), glow(0xff7b54));
    cheek.position.set(sx * 0.36, -0.05, 0.42);
    cheek.scale.z = 0.4;
    root.add(cheek);
    cheeks.push(cheek);
  }
  root.userData = { rays, brows, mouth, eyes };
  return root;
}

// mood: 1 = wicked grin (burning the house), 0 = neutral, -1 = sad (cannot get in).
export function poseSunFace(sun, { x, y, h, heading, size = 1, mood = 0, spin = 0, visible = true }) {
  sun.visible = visible;
  place(sun, x, y, h, heading);
  sun.scale.setScalar(Math.max(0.001, size));
  const d = sun.userData;
  d.rays.rotation.z = spin;
  d.brows.forEach((b, i) => {
    const sx = i === 0 ? -1 : 1;
    b.rotation.z = sx * -0.45 * mood; // angry brows slope toward the nose; sad brows slope away
    b.position.y = 0.27 - 0.03 * Math.abs(mood);
  });
  d.mouth.scale.set(1 + 0.5 * Math.max(0, mood), mood >= 0 ? 0.3 + 0.55 * mood : 0.22, 0.25);
  d.mouth.position.y = -0.17 - 0.04 * Math.max(0, -mood);
}

// ---------------------------------------------------------------------------
// A melted person: a wobbly puddle with eyes and a mouth floating in it
// ---------------------------------------------------------------------------

export function makePuddle(color) {
  const root = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color, roughness: 0.12 });
  // a flat dome whose edge runs out into lobes
  const geo = new THREE.SphereGeometry(1, 48, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), a = Math.atan2(z, x);
    const lobe = 1 + 0.13 * Math.sin(3 * a + 0.6) + 0.1 * Math.sin(5 * a + 2) + 0.05 * Math.sin(8 * a);
    pos.setX(i, x * lobe);
    pos.setZ(i, z * lobe);
  }
  geo.computeVertexNormals();
  const pool = new THREE.Mesh(geo, skin);
  pool.receiveShadow = true;
  root.add(pool);
  const drops = [[1.25, 0.5, 0.13], [1.3, 2.7, 0.1], [1.22, 4.1, 0.15], [1.4, 5.4, 0.08]].map(([r, a, size]) => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), skin);
    root.add(d);
    return { d, r, a, size };
  });
  const face = new THREE.Group();
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), mat(0xffffff));
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), mat(0x111111));
    pupil.position.set(0, 0.085, 0.055);
    eye.add(white, pupil);
    eye.position.set(sx * 0.17, 0.06, -0.08);
    face.add(eye);
    eyes.push(eye);
  }
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 8), mat(0x111111));
  mouth.position.set(0, 0.06, 0.2);
  face.add(mouth);
  root.add(face);
  root.userData = { skin, pool, drops, face, eyes, mouth };
  return root;
}

// spread: 0..1 how far it has run out; face: 0..1 how far the eyes and mouth have come up.
export function posePuddle(puddle, { x, y, spread = 1, face = 1, heading = 0, seconds = 0, size = 0.68 }) {
  const d = puddle.userData;
  puddle.visible = spread > 0;
  place(puddle, x, y, 0.05, heading); // above the sunny patch painted on the floor
  const r = size * spread;
  d.pool.scale.set(r * (1 + 0.04 * Math.sin(seconds * 6)) + 0.001, 0.07, r * (1 - 0.04 * Math.sin(seconds * 6)) + 0.001);
  for (const o of d.drops) {
    const out = Math.max(0, spread - 0.6) / 0.4;
    o.d.position.set(Math.cos(o.a) * size * o.r, 0, Math.sin(o.a) * size * o.r);
    o.d.scale.set(o.size * out + 0.001, 0.035, o.size * out + 0.001);
  }
  d.face.visible = face > 0;
  d.face.scale.setScalar(Math.max(0.001, face));
  d.eyes.forEach((eye, i) => {
    eye.position.y = 0.06 + 0.025 * Math.sin(seconds * 5 + i * 2);
    eye.rotation.y = 0.5 * Math.sin(seconds * 2.5);
    eye.scale.y = Math.sin(seconds * 3.1) > 0.94 ? 0.3 : 1; // a slow blink
  });
  d.mouth.scale.set(1.2, 0.3, 0.55 + 0.2 * Math.sin(seconds * 4));
}

// ---------------------------------------------------------------------------
// Things for keeping cool
// ---------------------------------------------------------------------------

export function makeFan() {
  const root = new THREE.Group();
  addCylinder(root, 0.16, 0.19, 0.04, 0x495057, 0, 0.02, 0, 16);
  addCylinder(root, 0.025, 0.025, 0.85, 0x868e96, 0, 0.45, 0, 8);
  const head = new THREE.Group();
  head.position.set(0, 0.92, 0.05);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.02, 8, 24), mat(0x868e96));
  head.add(ring);
  const blades = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.012), mat(0x4dabf7));
    blade.position.set(Math.cos((i * 2 * Math.PI) / 3) * 0.11, Math.sin((i * 2 * Math.PI) / 3) * 0.11, 0);
    blade.rotation.z = (i * 2 * Math.PI) / 3;
    blades.add(blade);
  }
  head.add(blades);
  root.add(head);
  root.userData = { blades, head };
  return root;
}

export function makeUmbrella() {
  const root = new THREE.Group();
  addCylinder(root, 0.015, 0.015, 1.0, 0x495057, 0, 0.5, 0, 8);
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.3, 10, 1, true), mat(0xff6b6b, { side: THREE.DoubleSide }));
  canopy.position.y = 1.05;
  canopy.castShadow = true;
  root.add(canopy);
  return root;
}

export function makeParachute() {
  const root = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xff6b6b, { side: THREE.DoubleSide }));
  canopy.scale.y = 0.62;
  canopy.position.y = 1.5;
  root.add(canopy);
  const stripe = new THREE.Mesh(new THREE.SphereGeometry(0.96, 20, 6, 0, Math.PI * 2, Math.PI / 5, Math.PI / 8), mat(0xffffff, { side: THREE.DoubleSide }));
  stripe.scale.y = 0.62;
  stripe.position.y = 1.5;
  root.add(stripe);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const line = makeRope(0xf8f9fa, 0.012);
    root.add(line);
    stretchBetween(line, new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(a) * 0.92, 1.5, Math.sin(a) * 0.92));
  }
  return root;
}

// ---------------------------------------------------------------------------
// Laundry
// ---------------------------------------------------------------------------

export const CLOTH_COLORS = LAUNDRY_COLORS;

export function makeBasket(maxPile = 14) {
  const root = new THREE.Group();
  addBox(root, 0.5, 0.24, 0.34, 0xd9b382, 0, 0.12, 0);
  addBox(root, 0.54, 0.04, 0.38, 0xb98b56, 0, 0.24, 0);
  const pile = [];
  for (let i = 0; i < maxPile; i++) {
    const item = addBox(root, 0.4 - 0.012 * i, 0.13, 0.28 - 0.008 * i, CLOTH_COLORS[i % CLOTH_COLORS.length], 0, 0.3 + i * 0.125, 0);
    pile.push(item);
  }
  root.userData = { pile };
  return root;
}

// count: how many clothes are in the basket; sway: sideways wobble of the tower.
export function poseBasket(basket, { count = 3, sway = 0, visible = true }) {
  basket.visible = visible;
  basket.userData.pile.forEach((item, i) => {
    item.visible = i < Math.round(count);
    item.position.x = sway * i * i * 0.0016;
    item.rotation.y = i * 0.5;
    item.rotation.z = -sway * i * 0.012;
  });
}

// ---------------------------------------------------------------------------
// A mattress carried on its edge that can bend like a banana or fold like a taco
// ---------------------------------------------------------------------------

export function makeMattress(length, height, thickness, slices = 12) {
  const root = new THREE.Group();
  const parts = [];
  const top = mat(0xf8f0e3), edge = mat(0x8ecae6);
  for (let i = 0; i < slices; i++) {
    const part = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(thickness, height, length / slices + 0.004), top);
    box.castShadow = true;
    part.add(box);
    const band = new THREE.Mesh(new THREE.BoxGeometry(thickness + 0.012, 0.06, length / slices + 0.004), edge);
    band.position.y = height / 2 - 0.12;
    part.add(band);
    const band2 = band.clone();
    band2.position.y = -height / 2 + 0.12;
    part.add(band2);
    root.add(part);
    parts.push(part);
  }
  root.userData = { parts, length, height, thickness };
  return root;
}

/**
 * x, y: plan position of the middle; theta: plan angle of the long side; h: height of the middle
 * bend: how far the two ends turn toward each other, in radians (0 = flat board, 2.6 = taco)
 * flat: 0 = carried on its edge, 1 = lying down (on a bed)
 * thin: thickness scale (squashed in a tight spot)
 */
export function poseMattress(m, { x, y, theta, h, bend = 0, flat = 0, thin = 1, wobble = 0, visible = true }) {
  const { parts, length } = m.userData;
  m.visible = visible;
  place(m, x, y, h, theta);
  m.rotation.z = (Math.PI / 2) * flat + wobble;
  const n = parts.length;
  let mid = 0;
  const xs = [];
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) / n - 0.5) * length; // distance along the mattress from its middle
    let px = 0, pz = s, turn = 0;
    if (Math.abs(bend) > 1e-4) {
      const radius = length / bend;
      turn = s / radius;
      px = radius * (1 - Math.cos(turn));
      pz = radius * Math.sin(turn);
    }
    xs.push([px, pz, turn]);
    mid += px / n;
  }
  parts.forEach((part, i) => {
    part.position.set(xs[i][0] - mid, 0, xs[i][1]);
    part.rotation.y = -xs[i][2];
    part.scale.x = thin;
  });
}

// ---------------------------------------------------------------------------
// Small things the characters wear or hold. Each is added to a character's body.
// ---------------------------------------------------------------------------

export function addSunglasses(bean) {
  const g = new THREE.Group();
  addBox(g, 0.36, 0.035, 0.03, 0x111111, 0, 0.955, 0.2);
  for (const sx of [-1, 1]) addBox(g, 0.15, 0.1, 0.035, 0x111111, sx * 0.085, 0.925, 0.215);
  bean.userData.body.add(g);
  return g;
}

export function addBook(bean) {
  const g = new THREE.Group();
  addBox(g, 0.34, 0.24, 0.03, 0x4263eb, 0, 0, 0);
  addBox(g, 0.3, 0.2, 0.012, 0xffffff, 0, 0, -0.02);
  g.position.set(0, 0.78, 0.36);
  g.rotation.x = -0.5;
  bean.userData.body.add(g);
  return g;
}

export function addDrink(bean) {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.16, 12), mat(0x9bdcf7, { transparent: true, opacity: 0.8 }));
  g.add(glass);
  addCylinder(g, 0.008, 0.008, 0.2, 0xff6b6b, 0.02, 0.08, 0, 6).rotation.z = -0.3;
  addBox(g, 0.045, 0.045, 0.045, 0xffffff, -0.01, 0.06, 0.01);
  g.position.set(0.14, 0.78, 0.34);
  bean.userData.body.add(g);
  return g;
}

export function addCup(bean) {
  const g = new THREE.Group();
  addCylinder(g, 0.06, 0.05, 0.1, 0xffffff, 0, 0, 0, 12);
  addCylinder(g, 0.05, 0.05, 0.01, 0x8d5524, 0, 0.05, 0, 12);
  g.position.set(0.12, 0.74, 0.34);
  bean.userData.body.add(g);
  return g;
}

export function addBeard(bean) {
  const g = new THREE.Group();
  const hair = mat(0xf1f3f5);
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), hair);
  chin.scale.set(1.15, 0.7, 0.6);
  chin.position.set(0, 0.74, 0.17);
  g.add(chin);
  const long = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.7, 12), hair);
  long.rotation.x = Math.PI;
  long.position.set(0, 0.42, 0.2);
  g.add(long);
  bean.userData.body.add(g);
  g.userData = { long };
  return g;
}

export function addHelmetLamp(bean) {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.215, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffd43b));
  shell.position.y = 1.02;
  g.add(shell);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12), glow(0xfff3bf));
  lamp.rotation.x = Math.PI / 2;
  lamp.position.set(0, 1.1, 0.2);
  g.add(lamp);
  bean.userData.body.add(g);
  return g;
}

export function addMop(bean) {
  const g = new THREE.Group();
  addCylinder(g, 0.018, 0.018, 1.25, 0xc49a6c, 0, 0.62, 0, 8);
  addBox(g, 0.3, 0.1, 0.1, 0xdee2e6, 0, 0.04, 0);
  g.position.set(0.32, 0, 0.12);
  bean.userData.body.add(g);
  return g;
}

export function addToolbox(bean) {
  const g = new THREE.Group();
  addBox(g, 0.26, 0.14, 0.12, 0xe03131, 0, 0, 0);
  addBox(g, 0.12, 0.03, 0.03, 0x343a40, 0, 0.09, 0);
  g.position.set(-0.3, 0.45, 0.05);
  bean.userData.body.add(g);
  return g;
}

// ---------------------------------------------------------------------------
// Flat shapes painted on the floor
// ---------------------------------------------------------------------------

// A strip of colour along a route on the floor (a sunbeam, for example). reveal(t) draws
// it from the start of the route up to share t of its length.
export function makeFloorStrip(points, width, material, height = 0.035) {
  const root = new THREE.Group();
  const pieces = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const pivot = new THREE.Group();
    pivot.position.copy(toWorld(a[0], a[1], height));
    pivot.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len + width * 0.5, 0.004, width), material);
    mesh.position.x = len / 2;
    pivot.add(mesh);
    root.add(pivot);
    pieces.push({ pivot, from: total, len });
    total += len;
  }
  root.userData = {
    reveal(t) {
      for (const p of pieces) {
        const share = Math.max(0, Math.min(1, (t * total - p.from) / p.len));
        p.pivot.visible = share > 0;
        p.pivot.scale.x = Math.max(0.001, share);
      }
    },
  };
  return root;
}

export function makeFloorDisc(radius, material, height = 0.03) {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.userData.height = height;
  return mesh;
}
