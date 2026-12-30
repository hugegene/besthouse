// Builds the cartoon 3D model of a house from house.json, as a three.js object tree.
// Runs in the browser. The video player films this model; the export page saves it as house.glb.
//
// Plan coordinates (x, y) map to three.js world coordinates (x, height, -y), so the plan's
// "up" direction points away from a camera that stands on the plan's bottom edge.

import * as THREE from 'three';
import { levelWalls, levelBounds, fixtureSize, mainLevel, wallSpans, airconLedge, distPointSegment, distPointFixture, roomAt } from '../schema/geometry.js';
import { STANDARD_REFRIGERATOR, DEFAULTS } from '../schema/defaults.js';

export const PALETTE = {
  ground: 0xbfdc9f,
  wall: 0xfdf9f1,
  wallTop: 0x565664,
  frame: 0x9a6a44,
  entranceFrame: 0xe0483a,
  glass: 0x8fd3f4,
  windowFrame: 0x3d4a5c,
  sill: 0xd9d2c3,
  floors: {
    bedroom: 0xcdd8f6, bathroom: 0xbdeae4, kitchen: 0xfbe2a0, living: 0xecd9b8, dining: 0xecd9b8,
    corridor: 0xe4e1da, study: 0xdcd0ee, store: 0xd8d8d8, yard: 0xc8cbc0, balcony: 0xc8cbc0,
    utility: 0xd8d8d8, entry: 0xe4e1da,
  },
};

export function toWorld(x, y, h = 0) {
  return new THREE.Vector3(x, h, -y);
}

const materials = new Map();
export function mat(color, extra) {
  if (extra) return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra });
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0 }));
  return materials.get(color);
}

// A box whose center sits at (x, y, z) inside `parent`.
export function addBox(parent, w, h, d, color, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'number' ? mat(color) : color);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function addCylinder(parent, rTop, rBottom, h, color, x = 0, y = 0, z = 0, segments = 20) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segments), typeof color === 'number' ? mat(color) : color);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------------------
// Furniture. Inside a fixture group: +X runs along the width, +Z points out of the front.
// ---------------------------------------------------------------------------

export function makeRefrigerator() {
  const { width: w, depth: d, height: h } = STANDARD_REFRIGERATOR;
  const g = new THREE.Group();
  addBox(g, w, h, d, 0xe3ebf2, 0, h / 2, 0);
  addBox(g, w + 0.004, 0.025, 0.02, 0x8fa2b3, 0, 1.18, d / 2); // gap between freezer and fridge doors
  addBox(g, 0.035, 0.34, 0.04, 0x8fa2b3, 0.32, 1.45, d / 2 + 0.02);
  addBox(g, 0.035, 0.5, 0.04, 0x8fa2b3, 0.32, 0.82, d / 2 + 0.02);
  addBox(g, 0.12, 0.12, 0.012, 0xffd43b, -0.2, 1.5, d / 2 + 0.006); // a note stuck on the door
  addBox(g, 0.1, 0.1, 0.012, 0xff8787, -0.05, 1.42, d / 2 + 0.006);
  g.name = 'refrigerator';
  return g;
}

// Bright colours for the washing, chosen to stand out against every floor colour.
export const LAUNDRY_COLORS = [0xff4d6d, 0x2f9bff, 0xffc300, 0x8f5bff, 0x2fd17a, 0xff8a1f, 0xff6fb5, 0x16c5c0];

// One piece of washing hanging from a rail. Its top edge is at the group's origin and it
// hangs down along -Y, facing +Z. Kinds: shirt, trousers, towel, socks.
function makeGarment(kind, color) {
  const cloth = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0 });
  const body = new THREE.Group();
  const part = (w, h, t, x, y, z = 0, tilt = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), cloth);
    mesh.position.set(x, y, z);
    mesh.rotation.z = tilt;
    mesh.castShadow = true;
    body.add(mesh);
    return mesh;
  };
  const t = 0.07; // thick enough to be seen from above
  if (kind === 'shirt') {
    part(0.4, 0.5, t, 0, -0.3);
    part(0.2, 0.17, t, -0.27, -0.14, 0, 0.5);
    part(0.2, 0.17, t, 0.27, -0.14, 0, -0.5);
  } else if (kind === 'trousers') {
    part(0.36, 0.2, t, 0, -0.14);
    part(0.16, 0.5, t, -0.1, -0.47);
    part(0.16, 0.5, t, 0.1, -0.47);
  } else if (kind === 'towel') {
    part(0.5, 0.62, t, 0, -0.33);
    part(0.5, 0.05, t + 0.012, 0, -0.52).material = mat(0xffffff); // a white stripe
  } else {
    part(0.11, 0.3, t, -0.09, -0.19);
    part(0.11, 0.3, t, 0.09, -0.19);
    part(0.17, 0.1, t, -0.12, -0.36);
    part(0.17, 0.1, t, 0.06, -0.36);
  }
  // two pegs hold it on the rail
  for (const sx of [-1, 1]) {
    const peg = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.09, 0.05), mat(0xfff3bf));
    peg.position.set(sx * (kind === 'socks' ? 0.09 : 0.13), -0.02, 0);
    body.add(peg);
  }
  const hang = new THREE.Group(); // swings from the rail
  const holder = new THREE.Group(); // the animations squash and twist `body`; this keeps its size
  holder.scale.setScalar(1.15); // a little larger than life, so that it reads in a small picture
  holder.add(body);
  hang.add(holder);
  return { hang, body, cloth, color: new THREE.Color(color), kind };
}

// A drying rack with three rails full of washing. The washing leans as if in a breeze, so
// that its colours can be seen from above as well as from the side.
// g.garments lists the pieces: { hang, body, cloth, color, kind, rail, tilt }.
// `outside`: rods on brackets outside a low wall, instead of a rack standing on the floor.
export function makeDryingRack(g, w, d, h, outside = false) {
  const metal = 0x9aa5b1;
  const rails = [-1, 0, 1].map((k) => k * Math.max(0.16, d / 2 - 0.08));
  for (const sx of [-1, 1]) {
    if (!outside) addBox(g, 0.05, h, 0.05, metal, sx * (w / 2 - 0.025), h / 2, 0);
    addBox(g, 0.05, 0.05, rails[2] * 2 + 0.1, metal, sx * (w / 2 - 0.025), h, 0);
    if (!outside) addBox(g, 0.05, 0.04, rails[2] * 2 + 0.3, metal, sx * (w / 2 - 0.025), 0.02, 0); // feet
  }
  for (const z of rails) addBox(g, w, 0.035, 0.035, metal, 0, h, z);
  const kinds = [['shirt', 'towel', 'socks'], ['trousers', 'shirt', 'towel'], ['towel', 'socks', 'shirt']];
  const garments = [];
  rails.forEach((z, r) => {
    const count = Math.max(1, Math.min(3, Math.floor((w - 0.1) / 0.5)));
    for (let i = 0; i < count; i++) {
      const kind = kinds[r][i % 3];
      const item = makeGarment(kind, LAUNDRY_COLORS[(r * 3 + i * 2 + (r === 1 ? 1 : 0)) % LAUNDRY_COLORS.length]);
      const x = count === 1 ? 0 : -w / 2 + 0.3 + (i * (w - 0.6)) / (count - 1) + (r === 1 ? 0.06 : 0);
      item.hang.position.set(x, h - 0.02, z);
      item.tilt = 0.42 + 0.06 * ((r + i) % 3); // leaning in the breeze
      item.rail = r;
      item.hang.rotation.x = item.tilt;
      g.add(item.hang);
      garments.push(item);
    }
  });
  g.garments = garments;
  return garments;
}

const BUILDERS = {
  bed(g, w, d) {
    addBox(g, w, 0.28, d, 0xb08968, 0, 0.14, 0);
    addBox(g, w - 0.08, 0.2, d - 0.08, 0xfafafa, 0, 0.38, 0);
    addBox(g, w - 0.06, 0.07, d * 0.62, 0x6f9ceb, 0, 0.5, d * 0.17);
    addBox(g, w * 0.36, 0.1, 0.34, 0xffffff, -w * 0.23, 0.53, -d / 2 + 0.3);
    addBox(g, w * 0.36, 0.1, 0.34, 0xffffff, w * 0.23, 0.53, -d / 2 + 0.3);
    addBox(g, w, 0.8, 0.08, 0x8a6a4a, 0, 0.4, -d / 2 + 0.04);
  },
  sofa(g, w, d) {
    addBox(g, w, 0.42, d, 0xe07a5f, 0, 0.21, 0);
    addBox(g, w, 0.45, 0.22, 0xd0664c, 0, 0.62, -d / 2 + 0.11);
    addBox(g, 0.2, 0.28, d, 0xd0664c, -w / 2 + 0.1, 0.56, 0);
    addBox(g, 0.2, 0.28, d, 0xd0664c, w / 2 - 0.1, 0.56, 0);
    addBox(g, w / 2 - 0.26, 0.1, d - 0.32, 0xf2a58f, -w / 4 + 0.05, 0.47, 0.08);
    addBox(g, w / 2 - 0.26, 0.1, d - 0.32, 0xf2a58f, w / 4 - 0.05, 0.47, 0.08);
  },
  desk(g, w, d) {
    addBox(g, w, 0.05, d, 0xc49a6c, 0, 0.73, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, 0.05, 0.7, 0.05, 0x8a6a4a, sx * (w / 2 - 0.05), 0.35, sz * (d / 2 - 0.05));
    addBox(g, 0.5, 0.32, 0.04, 0x2b2d42, 0, 0.98, -d / 2 + 0.14);
    addBox(g, 0.08, 0.1, 0.08, 0x2b2d42, 0, 0.8, -d / 2 + 0.14);
  },
  dining_table(g, w, d) {
    addBox(g, w, 0.05, d, 0xc49a6c, 0, 0.73, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, 0.06, 0.7, 0.06, 0x8a6a4a, sx * (w / 2 - 0.07), 0.35, sz * (d / 2 - 0.07));
  },
  tv(g, w, d) {
    addBox(g, w, 0.42, d, 0x7f5539, 0, 0.21, 0);
    addBox(g, w * 0.9, 0.55, 0.05, 0x1f2933, 0, 0.75, 0);
  },
  wardrobe(g, w, d, h) {
    addBox(g, w, h, d, 0xc9a27e, 0, h / 2, 0);
    addBox(g, 0.02, h - 0.1, 0.01, 0x8a6a4a, 0, h / 2, d / 2 + 0.005);
  },
  toilet(g, w, d) {
    addBox(g, w - 0.02, 0.38, 0.18, 0xffffff, 0, 0.6, -d / 2 + 0.09);
    addCylinder(g, 0.19, 0.14, 0.4, 0xffffff, 0, 0.2, 0.07);
    addCylinder(g, 0.2, 0.2, 0.03, 0xe9ecef, 0, 0.415, 0.07);
    addCylinder(g, 0.12, 0.12, 0.034, 0x74c0fc, 0, 0.416, 0.07);
  },
  shower(g, w, d, h) {
    addBox(g, w, 0.05, d, 0xd3eef6, 0, 0.025, 0);
    addCylinder(g, 0.02, 0.02, h, 0xadb5bd, -w / 2 + 0.08, h / 2, -d / 2 + 0.08, 8);
    addBox(g, 0.3, 0.02, 0.02, 0xadb5bd, -w / 2 + 0.22, h - 0.02, -d / 2 + 0.08);
    addCylinder(g, 0.1, 0.1, 0.03, 0xadb5bd, -w / 2 + 0.36, h - 0.05, -d / 2 + 0.08, 12);
  },
  bathtub(g, w, d) {
    addBox(g, w, 0.55, d, 0xffffff, 0, 0.275, 0);
    addBox(g, w - 0.14, 0.02, d - 0.14, 0x74c0fc, 0, 0.56, 0);
  },
  sink(g, w, d) {
    addBox(g, w, 0.8, d, 0xffffff, 0, 0.4, 0);
    addCylinder(g, 0.15, 0.15, 0.03, 0xa5d8ff, 0, 0.815, 0.02);
  },
  stove(g, w, d) {
    addBox(g, w, 0.9, d, 0xd5d8dc, 0, 0.45, 0);
    addBox(g, w, 0.02, d, 0x343a40, 0, 0.91, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCylinder(g, 0.085, 0.085, 0.02, 0x101214, sx * 0.14, 0.925, sz * 0.14, 14);
  },
  kitchen_sink(g, w, d) {
    addBox(g, w, 0.9, d, 0xf1eadb, 0, 0.45, 0);
    addBox(g, w * 0.6, 0.02, d * 0.6, 0x90a4ae, 0, 0.905, 0);
  },
  washing_machine(g, w, d, h) {
    addBox(g, w, h, d, 0xf8f9fa, 0, h / 2, 0);
    const door = addCylinder(g, 0.18, 0.18, 0.03, 0x495057, 0, h * 0.52, d / 2, 18);
    door.rotation.x = Math.PI / 2;
  },
  dryer(g, w, d, h) {
    BUILDERS.washing_machine(g, w, d, h);
  },
  drying_rack(g, w, d, h, fx) {
    makeDryingRack(g, w, d, h, fx.room === 'outside');
  },
  aircon_outdoor_unit(g, w, d, h) {
    addBox(g, w, h, d, 0xe9ecef, 0, h / 2, 0);
    const fan = addCylinder(g, 0.2, 0.2, 0.02, 0x495057, -w * 0.15, h / 2, d / 2, 16);
    fan.rotation.x = Math.PI / 2;
  },
  cooker_hood(g, w, d, h) { // see-through, so that the stove under it stays in view
    const steel = mat(0x9fb4c4, { transparent: true, opacity: 0.45, depthWrite: false });
    addBox(g, w, 0.08, d, steel, 0, 1.55, 0).castShadow = false;
    addBox(g, w * 0.4, 0.75, d * 0.35, 0xb8c4ce, 0, 1.97, -d / 2 + (d * 0.35) / 2);
    addBox(g, w, 0.09, 0.03, 0x6c7a86, 0, 1.55, d / 2);
  },
  equipment(g, w, d, h) {
    addBox(g, w, h, d, 0x5c7cfa, 0, h / 2, 0);
    addBox(g, w * 0.8, 0.02, d * 0.8, 0xbac8ff, 0, h + 0.01, 0);
    addBox(g, w * 0.7, h * 0.25, 0.02, 0xffd43b, 0, h * 0.7, d / 2 + 0.01);
  },
};

// A cabinet with doors, or open shelves with things on them. Its origin is the middle of its bottom
// and its front is +Z. g.userData.doors lists the doors: { pivot, way }; turn pivot.rotation.y by
// `way` times an angle to open one.
export function makeCabinet(w, d, h, { open = false, color = 0xd9b48f, trim = 0x8a6a4a } = {}) {
  const g = new THREE.Group(), doors = [], t = Math.min(0.03, d / 5, h / 5);
  addBox(g, w, h, t, color, 0, h / 2, -d / 2 + t / 2);
  for (const sx of [-1, 1]) addBox(g, t, h, d - t, color, sx * (w / 2 - t / 2), h / 2, t / 2);
  addBox(g, w - 2 * t, t, d - t, color, 0, t / 2, t / 2);
  addBox(g, w + 0.01, t, d + 0.01, color, 0, h - t / 2, 0);
  const boards = Math.max(open ? 1 : 0, Math.round(h / 0.38) - 1);
  for (let k = 0; k <= boards; k++) {
    const y = k * (h / (boards + 1));
    if (k) addBox(g, w - 2 * t, t, d - t, trim, 0, y, t / 2);
    if (!open) continue;
    for (let i = 0, x = -w / 2 + 0.08; x < w / 2 - 0.08; i++, x += 0.09) { // books, a gap here and there
      if ((i * 7 + k * 3) % 5 === 0) continue;
      const tall = Math.min(0.24, h / (boards + 1) - 2 * t) * (0.75 + 0.05 * ((i * 3 + k) % 6));
      if (tall > 0.03) addBox(g, 0.07, tall, d * 0.6, LAUNDRY_COLORS[(i * 5 + k * 2) % LAUNDRY_COLORS.length], x, y + t + tall / 2, 0.02);
    }
  }
  if (!open) {
    const leaves = Math.max(1, Math.round(w / 0.5)), wide = w / leaves;
    for (let i = 0; i < leaves; i++) {
      const way = i % 2 === 0 ? -1 : 1, pivot = new THREE.Group(); // hinged at its outer edge, two and two
      pivot.position.set(-w / 2 + i * wide + (way < 0 ? 0 : wide), 0, d / 2);
      addBox(pivot, wide - 0.015, h - t - 0.01, 0.025, color, (-way * wide) / 2, (h - t) / 2, 0.012);
      addBox(pivot, 0.03, Math.min(0.2, h * 0.4), 0.03, trim, -way * (wide - 0.07), h * 0.55, 0.035);
      g.add(pivot);
      doors.push({ pivot, way });
    }
  }
  g.userData.doors = doors;
  return g;
}

// Which way a cabinet of house.json faces, as a fixture's rotation (0, 90, 180 or 270): away from
// the wall it stands against, and with its long side to the front when there is a choice.
export function cabinetRotation(level, info, c) {
  let best = 0, most = -Infinity;
  for (const [rotation, dir] of [[0, [0, -1]], [90, [1, 0]], [180, [0, 1]], [270, [-1, 0]]]) {
    const k = dir[0] ? 0 : 1, p = [0, 1].map((i) => c.at[i] + dir[i] * (c.size[i] / 2 + 0.35));
    const wall = Math.min(0.8, ...info.walls.map((w) => distPointSegment(p, w.a, w.b)));
    const score = (roomAt(level, p) === c.room ? 2 : 0) + wall + (c.size[1 - k] > 1.15 * c.size[k] ? 0.6 : 0);
    if (score > most) { most = score; best = rotation; }
  }
  return best;
}

// Puts a cabinet of house.json where it belongs. `grow` makes it a little larger on every side.
export function placeCabinet(level, info, c, options = {}, grow = 0) {
  const rotation = cabinetRotation(level, info, c), turned = rotation % 180 !== 0, bottom = Math.max(0, c.bottom);
  const g = makeCabinet(c.size[turned ? 1 : 0] + grow, c.size[turned ? 0 : 1] + grow, c.top - bottom + grow / 2, { open: c.open, ...options });
  g.position.copy(toWorld(c.at[0], c.at[1], bottom));
  g.rotation.y = (rotation * Math.PI) / 180;
  g.name = c.open ? 'shelves' : 'cabinet';
  return g;
}

function makeFixture(fx) {
  const [w, d, h] = fixtureSize(fx);
  const g = new THREE.Group();
  if (fx.type === 'refrigerator') g.add(makeRefrigerator());
  else if (BUILDERS[fx.type]) BUILDERS[fx.type](g, w, d, h, fx);
  else addBox(g, w, h, d, 0xbbbbbb, 0, h / 2, 0);
  g.position.copy(toWorld(fx.at[0], fx.at[1], 0));
  g.rotation.y = ((fx.rotation || 0) * Math.PI) / 180;
  g.name = `fixture:${fx.type}`;
  return g;
}

// ---------------------------------------------------------------------------
// The house
// ---------------------------------------------------------------------------

/**
 * Options:
 *   wallHeight     how tall to draw the walls (the video and the exported model both use the
 *                  storey's ceiling height). A window is cut out of its wall as a real hole
 *                  wherever the wall is tall enough to reach it, and a door gets a piece of
 *                  wall above it.
 *   wallThickness  drawn thickness of walls
 * Returns { group, level, info, bounds, wallHeight, doors, windows, walls, fixtures, refrigerator, cabinets }.
 *   doors:   Map of door id -> { record, frame, over, jambs: [{ mesh, away, length, home }] }
 *            (over: the piece of wall above the door, or null)
 *   windows: [{ record, pane, frame }]
 *   walls:   [{ record, object, normal }]  (object: a group holding the wall's boxes)
 */
export function buildHouseScene(house, { wallHeight = 2.6, wallThickness = 0.1 } = {}) {
  const level = mainLevel(house);
  const info = levelWalls(level);
  const bounds = levelBounds(level);
  const group = new THREE.Group();
  group.name = house.name || 'house';

  // Floors
  level.rooms.forEach((room) => {
    const shape = new THREE.Shape(room.outline.map((p) => new THREE.Vector2(p[0], p[1])));
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat(PALETTE.floors[room.type] ?? 0xdddddd, { side: THREE.DoubleSide }));
    mesh.position.y = 0.01;
    mesh.receiveShadow = true;
    mesh.name = `floor:${room.id}`;
    group.add(mesh);
  });

  // Walls. Each wall is a group of boxes: full height between the windows, and a box under
  // and a box over every window, which leaves the window as a hole.
  const doors = new Map();
  for (const d of info.doors) doors.set(d.id, { record: d, frame: null, over: null, jambs: [] });
  const side = mat(PALETTE.wall), top = mat(PALETTE.wallTop);
  const wallMaterials = [side, side, top, side, side, side];
  const sillMaterials = [side, side, mat(PALETTE.sill), side, side, side];
  const t = wallThickness;
  const walls = [];
  const spans = wallSpans(level, info); // the outer wall of a yard or balcony is only half height
  const parapet = Math.min(DEFAULTS.parapetHeight, wallHeight);
  const lowAt = (k, m) => spans[k].some((s) => s.low && m >= s.from && m <= s.to);
  const onLowWall = new Set(); // windows drawn on such a wall: the space above it is open anyway
  for (const [wi, w] of info.walls.entries()) {
    const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1];
    const len = Math.hypot(dx, dy);
    const ux = dx / len, uy = dy / len;
    const extA = w.aDoor ? 0 : t / 2, extB = w.bDoor ? 0 : t / 2; // square off plain corners
    const length = len + extA + extB;
    const middle = (len + extB - extA) / 2; // how far along the wall, from its start, the group's middle is
    const object = new THREE.Group();
    object.position.copy(toWorld(w.a[0] + ux * middle, w.a[1] + uy * middle, 0));
    object.rotation.y = Math.atan2(uy, ux);
    object.name = 'wall';
    const piece = (from, to, bottom, topHeight, materials = wallMaterials) => {
      // split where the wall changes between full and half height
      const cut = spans[wi].slice(0, -1).map((s) => s.to).find((m) => m > from + 0.005 && m < to - 0.005);
      if (cut !== undefined) { piece(from, cut, bottom, topHeight, materials); piece(cut, to, bottom, topHeight, materials); return; }
      if (lowAt(wi, Math.max(0.001, Math.min(len - 0.001, (from + to) / 2)))) topHeight = Math.min(topHeight, parapet);
      if (to - from < 0.005 || topHeight - bottom < 0.005) return;
      const box = new THREE.Mesh(new THREE.BoxGeometry(to - from, topHeight - bottom, t), materials);
      box.position.set((from + to) / 2 - middle, (bottom + topHeight) / 2, 0);
      box.castShadow = true;
      box.receiveShadow = true;
      object.add(box);
    };
    const holes = [];
    for (const win of info.windows) {
      const along = (win.at[0] - w.a[0]) * ux + (win.at[1] - w.a[1]) * uy;
      const off = Math.abs((win.at[0] - w.a[0]) * uy - (win.at[1] - w.a[1]) * ux);
      if (off > 0.03 || along < 0 || along > len) continue;
      if (lowAt(wi, along)) { onLowWall.add(win); continue; }
      const sill = Math.min(win.sill, wallHeight), head = Math.min(win.head, wallHeight);
      if (head - sill < 0.05) continue; // the wall is drawn too low to reach this window
      holes.push({ from: Math.max(0, along - win.width / 2), to: Math.min(len, along + win.width / 2), sill, head });
    }
    holes.sort((p, q) => p.from - q.from);
    let at = -extA;
    for (const h of holes) {
      piece(at, h.from, 0, wallHeight);
      piece(h.from, h.to, 0, h.sill, sillMaterials);
      piece(h.from, h.to, h.head, wallHeight);
      at = Math.max(at, h.to);
    }
    piece(at, len + extB, 0, wallHeight);
    group.add(object);
    walls.push({ record: w, object, normal: [-uy, ux] });
    if (w.aDoor && doors.has(w.aDoor)) doors.get(w.aDoor).jambs.push({ mesh: object, away: [ux, uy], length, home: object.position.clone() });
    if (w.bDoor && doors.has(w.bDoor)) doors.get(w.bDoor).jambs.push({ mesh: object, away: [-ux, -uy], length, home: object.position.clone() });
  }

  // Door frames (plain openings have none), and the piece of wall above each door
  for (const d of info.doors) {
    if (d.kind !== 'door') continue;
    if (wallHeight - d.height > 0.01) {
      const over = new THREE.Mesh(new THREE.BoxGeometry(d.width, wallHeight - d.height, t), wallMaterials);
      over.position.copy(toWorld(d.at[0], d.at[1], (d.height + wallHeight) / 2));
      over.rotation.y = Math.atan2(d.dir[1], d.dir[0]);
      over.castShadow = true;
      over.name = 'wall';
      group.add(over);
      doors.get(d.id).over = over;
    }
    const height = Math.min(d.height, wallHeight);
    const frame = new THREE.Group();
    frame.position.copy(toWorld(d.at[0], d.at[1], 0));
    frame.rotation.y = Math.atan2(d.dir[1], d.dir[0]);
    const color = d.id === house.entrance ? PALETTE.entranceFrame : PALETTE.frame;
    const post = 0.07, depth = t + 0.06;
    addBox(frame, post, height, depth, color, -(d.width / 2 + post / 2), height / 2, 0);
    addBox(frame, post, height, depth, color, d.width / 2 + post / 2, height / 2, 0);
    addBox(frame, d.width + post * 2, post, depth, color, 0, height + post / 2, 0);
    frame.name = `door:${d.id}`;
    group.add(frame);
    doors.get(d.id).frame = frame;
  }

  // Windows: glass in the hole, with a frame round it
  const glass = mat(PALETTE.glass, { transparent: true, opacity: 0.45, roughness: 0.2, depthWrite: false });
  const windows = [];
  for (const w of info.windows) {
    if (onLowWall.has(w)) continue;
    const head = w.head, bottom = Math.min(w.sill, wallHeight - 0.05);
    const real = Math.min(head, wallHeight) - Math.min(w.sill, wallHeight) >= 0.05; // a hole was cut for it
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w.width, head - bottom, 0.04), glass);
    pane.position.copy(toWorld(w.at[0], w.at[1], (bottom + head) / 2));
    pane.rotation.y = Math.atan2(w.dir[1], w.dir[0]);
    pane.name = 'window';
    group.add(pane);
    let frame = null;
    if (real) {
      frame = new THREE.Group();
      frame.position.copy(toWorld(w.at[0], w.at[1], 0));
      frame.rotation.y = pane.rotation.y;
      const bar = 0.06, depth = t + 0.05, tall = Math.min(head, wallHeight) - w.sill;
      addBox(frame, w.width, bar, depth, PALETTE.windowFrame, 0, w.sill + bar / 2, 0);
      addBox(frame, w.width, bar, depth, PALETTE.windowFrame, 0, w.sill + tall - bar / 2, 0);
      for (const sx of [-1, 1]) addBox(frame, bar, tall, depth, PALETTE.windowFrame, sx * (w.width / 2 - bar / 2), w.sill + tall / 2, 0);
      if (w.width > 1.0) addBox(frame, bar * 0.7, tall, depth * 0.6, PALETTE.windowFrame, 0, w.sill + tall / 2, 0); // a middle bar
      frame.name = 'window-frame';
      group.add(frame);
    }
    windows.push({ record: w, pane, frame });
  }

  // Air-conditioner ledges: a slab, with a railing along the edges that do not touch the home
  for (const fx of level.fixtures || []) {
    const ledge = fx.type === 'aircon_outdoor_unit' ? airconLedge(level, info, fx) : null;
    if (!ledge) continue;
    const shape = new THREE.Shape(ledge.outline.map((p) => new THREE.Vector2(p[0], p[1])));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const slab = new THREE.Mesh(geo, mat(0xb0a79a));
    slab.position.y = -0.12;
    slab.receiveShadow = true;
    slab.castShadow = true;
    slab.name = 'ledge';
    group.add(slab);
    if (!ledge.railing) continue;
    ledge.outline.forEach((p, i) => {
      const q = ledge.outline[(i + 1) % ledge.outline.length], long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      if (long < 0.05 || info.walls.some((w) => distPointSegment(mid, w.a, w.b) < 0.12)) return;
      const rail = new THREE.Group();
      rail.position.copy(toWorld(mid[0], mid[1], 0));
      rail.rotation.y = Math.atan2(q[1] - p[1], q[0] - p[0]);
      for (const h of [0.08, 0.55, 1.0]) addBox(rail, long, 0.05, 0.05, PALETTE.windowFrame, 0, h, 0);
      const posts = Math.max(2, Math.round(long / 0.25) + 1);
      for (let k = 0; k < posts; k++) addBox(rail, 0.035, 1.0, 0.035, PALETTE.windowFrame, -long / 2 + (k * long) / (posts - 1), 0.5, 0);
      rail.name = 'railing';
      group.add(rail);
    });
  }

  // Furniture
  const fixtures = [];
  let refrigerator = null;
  for (const fx of level.fixtures || []) {
    const object = makeFixture(fx);
    group.add(object);
    fixtures.push({ fixture: fx, object });
    if (fx.type === 'refrigerator') refrigerator = { fixture: fx, object };
  }

  // Cabinets and shelves listed from a furnished 3D model, except those the furniture above already shows
  const cabinets = [];
  for (const c of house.cabinets || []) {
    const shown = (level.fixtures || []).some((f) => {
      const [w, d, h] = fixtureSize(f);
      return !['cooker_hood', 'shower'].includes(f.type) && c.bottom < h - 0.05 && w * d > 0.5 * c.size[0] * c.size[1] && distPointFixture(c.at, f) < 0.05;
    });
    const object = shown ? null : placeCabinet(level, info, c, {}, -0.01);
    if (object) group.add(object);
    cabinets.push({ cabinet: c, object });
  }

  return { group, level, info, bounds, wallHeight, doors, windows, walls, fixtures, refrigerator, cabinets };
}
