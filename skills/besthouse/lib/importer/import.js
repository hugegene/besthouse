// Reads a 3D model of a home (glTF, OBJ, FBX, Collada, STL, PLY or 3DS) in the browser and
// turns it into things a floor plan can be read from:
//   - its size, the guessed unit and the guessed "up" direction
//   - a top-down picture with the roof cut away, on a one-meter grid
//   - two horizontal cuts through the walls (one low, one at window height), as line pieces
//   - the named objects in the model, with their positions and sizes on the plan
// Plan coordinates are meters, with (0, 0) at the lower-left corner of the model seen from above.

import * as THREE from 'three';

const LOADERS = {
  glb: ['GLTFLoader', (r) => r.scene], gltf: ['GLTFLoader', (r) => r.scene],
  obj: ['OBJLoader', (r) => r], fbx: ['FBXLoader', (r) => r], dae: ['ColladaLoader', (r) => r.scene],
  stl: ['STLLoader', (g) => new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xcccccc }))],
  ply: ['PLYLoader', (g) => new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xcccccc }))],
  '3ds': ['TDSLoader', (r) => r],
};

const r2 = (v) => Math.round(v * 100) / 100;

try {
  const { model } = await (await fetch('/__besthouse/data.json')).json();
  const entry = LOADERS[model.ext];
  if (!entry) throw new Error(`files ending in .${model.ext} cannot be read; use one of: ${Object.keys(LOADERS).join(', ')}`);
  const module = await import(`three/addons/loaders/${entry[0]}.js`);
  const loader = new module[entry[0]]();
  const root = entry[1](await loader.loadAsync(model.url));
  root.updateMatrixWorld(true);

  // ---- which way is up, and what unit is it in?
  const raw = new THREE.Box3().setFromObject(root);
  if (raw.isEmpty()) throw new Error('the file contains no 3D shapes');
  const rawSize = raw.getSize(new THREE.Vector3());
  // Up is Y in glTF by definition. For other formats: a home is wider than it is tall, so if
  // Y is clearly the longest side and Z the shortest, the model was drawn with Z up.
  let up = model.up || 'y', upGuessed = !model.up;
  if (!model.up && !['glb', 'gltf', 'dae'].includes(model.ext) && rawSize.z < rawSize.y * 0.6 && rawSize.z < rawSize.x * 0.6) up = 'z';
  const holder = new THREE.Group();
  holder.add(root);
  if (up === 'z') holder.rotation.x = -Math.PI / 2; // turn Z-up into Y-up
  holder.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(holder);
  let size = box.getSize(new THREE.Vector3());
  // The unit: homes are between about 3 m and 60 m across.
  const across = Math.max(size.x, size.z);
  let scale = model.scale || 1, unit = 'meters', unitGuessed = !model.scale;
  if (!model.scale) {
    if (across > 3000) { scale = 0.001; unit = 'millimeters'; }
    else if (across > 150) { scale = 0.01; unit = 'centimeters'; }
    else if (across > 60 && size.y > 60) { scale = 0.0254; unit = 'inches'; }
  } else unit = `given scale ${model.scale}`;
  holder.scale.setScalar(scale);
  holder.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(holder);
  size = box.getSize(new THREE.Vector3());

  // Plan coordinates: x to the right, y "up the page" (world -z), origin at the lower-left corner.
  const floor = model.floor !== undefined && model.floor !== null ? box.min.y + Number(model.floor) : box.min.y;
  const ox = box.min.x, oz = box.max.z;
  const plan = (v) => [v.x - ox, oz - v.z];
  const W = size.x, D = size.z;

  // ---- named objects
  const objects = [];
  const tmp = new THREE.Box3(), v = new THREE.Vector3();
  let meshes = 0, triangles = 0;
  holder.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    triangles += o.geometry.index ? o.geometry.index.count / 3 : (o.geometry.attributes.position?.count || 0) / 3;
  });
  // List each named thing once: a named group stands for all its parts. Names that a program
  // made up by itself ("mesh_12", "Object.003") say nothing, so those are looked into instead.
  const AUTO_NAME = /^(mesh|object|node|group|geometry|primitive|default|untitled|shape|solid)?[\s_.\-]*\d*([\s_.\-]+\d+)*$/i;
  const seen = new Set();
  const visit = (parent) => {
    for (const o of parent.children) {
      tmp.setFromObject(o);
      if (tmp.isEmpty()) continue;
      const s = tmp.getSize(v.clone()), c = tmp.getCenter(v.clone());
      const shell = s.x > W * 0.85 && s.z > D * 0.85; // the whole home
      const collection = !o.isMesh && s.x > 3.5 && s.z > 3.5; // a group too big to be one piece of furniture
      if (shell || collection || !o.name || AUTO_NAME.test(o.name)) { visit(o); continue; }
      const p = plan(c);
      const key = `${o.name}|${r2(p[0])}|${r2(p[1])}`;
      if (seen.has(key)) continue;
      seen.add(key);
      objects.push({ name: o.name, at: [r2(p[0]), r2(p[1])], size: [r2(s.x), r2(s.z)], bottom: r2(tmp.min.y - floor), top: r2(tmp.max.y - floor) });
    }
  };
  visit(holder);
  objects.sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1]);

  // ---- horizontal cuts through everything, as line pieces on the plan
  function cut(height) {
    const y = floor + height;
    const pieces = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    holder.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      const pos = o.geometry.attributes.position, index = o.geometry.index;
      const count = index ? index.count : pos.count;
      const get = (i, out) => out.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld);
      for (let i = 0; i + 2 < count; i += 3) {
        get(i, a); get(i + 1, b); get(i + 2, c);
        const pts = [];
        for (const [p, q] of [[a, b], [b, c], [c, a]]) {
          if ((p.y - y) * (q.y - y) < 0) {
            const t = (y - p.y) / (q.y - p.y);
            pts.push(plan(new THREE.Vector3().lerpVectors(p, q, t)));
          }
        }
        if (pts.length === 2 && Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) > 0.004) pieces.push(pts);
      }
    });
    return mergePieces(pieces);
  }

  // Joins pieces that lie on the same line and touch or overlap, and drops crumbs.
  function mergePieces(pieces) {
    const groups = new Map();
    for (const [p, q] of pieces) {
      let dx = q[0] - p[0], dy = q[1] - p[1];
      const len = Math.hypot(dx, dy);
      dx /= len; dy /= len;
      if (dx < -1e-6 || (Math.abs(dx) <= 1e-6 && dy < 0)) { dx = -dx; dy = -dy; }
      const angle = Math.round((Math.atan2(dy, dx) * 180) / Math.PI); // whole degrees
      const rad = (angle * Math.PI) / 180, ux = Math.cos(rad), uy = Math.sin(rad);
      const off = Math.round((-uy * p[0] + ux * p[1]) / 0.02); // 2 cm bins
      const key = `${angle}|${off}`;
      const t0 = ux * p[0] + uy * p[1], t1 = ux * q[0] + uy * q[1];
      if (!groups.has(key)) groups.set(key, { ux, uy, off: off * 0.02, spans: [] });
      groups.get(key).spans.push([Math.min(t0, t1), Math.max(t0, t1)]);
    }
    const out = [];
    for (const g of groups.values()) {
      g.spans.sort((m, n) => m[0] - n[0]);
      let cur = null;
      const flush = () => {
        if (cur && cur[1] - cur[0] >= 0.08) {
          out.push([[r2(g.ux * cur[0] - g.uy * g.off), r2(g.uy * cur[0] + g.ux * g.off)], [r2(g.ux * cur[1] - g.uy * g.off), r2(g.uy * cur[1] + g.ux * g.off)]]);
        }
      };
      for (const s of g.spans) {
        if (cur && s[0] <= cur[1] + 0.03) cur[1] = Math.max(cur[1], s[1]);
        else { flush(); cur = [s[0], s[1]]; }
      }
      flush();
    }
    out.sort((m, n) => Math.hypot(n[0][0] - n[1][0], n[0][1] - n[1][1]) - Math.hypot(m[0][0] - m[1][0], m[0][1] - m[1][1]));
    return out;
  }

  const lowCut = cut(0.3), highCut = cut(1.2);

  // ---- pictures
  const pad = 1; // meters around the model
  const k = Math.min(110, Math.floor(1500 / (W + 2 * pad))); // pixels per meter
  const PW = Math.round((W + 2 * pad) * k), PH = Math.round((D + 2 * pad) * k);
  const X = (x) => (x + pad) * k, Y = (y) => (D + pad - y) * k;

  function frame(g, title) {
    g.font = '12px sans-serif';
    for (let x = Math.floor(-pad); x <= W + pad; x++) {
      g.strokeStyle = x === 0 ? '#8a94a6' : 'rgba(120,130,150,0.35)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), PH); g.stroke();
      g.fillStyle = '#5b6578';
      if (x >= 0 && x <= W) g.fillText(String(x), X(x) + 3, PH - 6);
    }
    for (let y = Math.floor(-pad); y <= D + pad; y++) {
      g.strokeStyle = y === 0 ? '#8a94a6' : 'rgba(120,130,150,0.35)';
      g.beginPath(); g.moveTo(0, Y(y)); g.lineTo(PW, Y(y)); g.stroke();
      g.fillStyle = '#5b6578';
      if (y >= 0 && y <= D) g.fillText(String(y), 4, Y(y) - 3);
    }
    g.fillStyle = '#111827';
    g.font = 'bold 16px sans-serif';
    g.fillText(title, 10, 20);
  }

  // top-down picture, with everything above 2 m cut away so ceilings and roofs do not hide the rooms
  const gl = document.getElementById('gl');
  gl.width = PW; gl.height = PH;
  const renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(PW, PH, false);
  renderer.setClearColor(0xffffff);
  renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), floor + 2.0)];
  const scene = new THREE.Scene();
  scene.add(holder);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcccccc, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(-3, 10, 4);
  scene.add(sun);
  holder.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m) m.side = THREE.DoubleSide; });
  const cam = new THREE.OrthographicCamera(-(W / 2 + pad), W / 2 + pad, D / 2 + pad, -(D / 2 + pad), 0.1, size.y + 200);
  cam.position.set(ox + W / 2, box.max.y + 50, oz - D / 2);
  cam.up.set(0, 0, -1);
  cam.lookAt(ox + W / 2, floor, oz - D / 2);
  renderer.render(scene, cam);
  const top = document.createElement('canvas');
  top.width = PW; top.height = PH;
  const tg = top.getContext('2d');
  tg.drawImage(gl, 0, 0);
  // Shade by height (the floor stays light, taller things get darker), so that furniture shows
  // even in a model that has no colours at all.
  const camHeight = cam.position.y;
  cam.near = camHeight - (floor + 2.0) - 0.01;
  cam.far = camHeight - (floor - 0.05);
  cam.updateProjectionMatrix();
  scene.overrideMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  renderer.setClearColor(0x000000);
  renderer.render(scene, cam);
  scene.overrideMaterial = null;
  const relief = document.createElement('canvas');
  relief.width = PW; relief.height = PH;
  const rg = relief.getContext('2d');
  rg.fillStyle = '#ffffff';
  rg.fillRect(0, 0, PW, PH);
  rg.globalCompositeOperation = 'difference'; // white minus the picture: high becomes dark
  rg.drawImage(gl, 0, 0);
  tg.globalAlpha = 0.45;
  tg.globalCompositeOperation = 'multiply';
  tg.drawImage(relief, 0, 0);
  tg.globalAlpha = 1;
  tg.globalCompositeOperation = 'source-over';
  // the low cut through the walls, drawn over the picture, so walls show even where the
  // model's walls are hollow
  tg.strokeStyle = 'rgba(17,24,39,0.75)';
  tg.lineWidth = 1.5;
  for (const [p, q] of lowCut) { tg.beginPath(); tg.moveTo(X(p[0]), Y(p[1])); tg.lineTo(X(q[0]), Y(q[1])); tg.stroke(); }
  frame(tg, 'Seen from above, cut at 2 m above the floor. Taller things are darker. Lines = cut at 0.3 m. Grid squares are 1 m.');

  // the two cuts, drawn as a plan
  const plans = document.createElement('canvas');
  plans.width = PW; plans.height = PH;
  const pg = plans.getContext('2d');
  pg.fillStyle = '#ffffff';
  pg.fillRect(0, 0, PW, PH);
  frame(pg, 'Cuts through the model. Orange = 0.3 m above the floor. Dark = 1.2 m. A wall has both. Orange alone = wall under a window, or low furniture. Thin dark alone = glass, shelves.');
  const draw = (list, color, width) => {
    pg.strokeStyle = color;
    pg.lineWidth = width;
    for (const [p, q] of list) { pg.beginPath(); pg.moveTo(X(p[0]), Y(p[1])); pg.lineTo(X(q[0]), Y(q[1])); pg.stroke(); }
  };
  draw(lowCut, '#f76707', 4.5);
  draw(highCut, '#0b2545', 2);

  const limit = (list, n) => list.slice(0, n);
  window.importResult = {
    report: {
      file: model.name,
      format: model.ext,
      up: { axis: up, guessed: upGuessed },
      unit: { name: unit, scale, guessed: unitGuessed },
      sizeMeters: { width: r2(W), depth: r2(D), height: r2(size.y) },
      meshes, triangles: Math.round(triangles),
      floorHeightUsed: r2(floor - box.min.y),
      warnings: [
        ...(size.y > 4.5 ? [`the model is ${r2(size.y)} m tall, so it probably has more than one storey (or a roof); only the lowest storey is cut. Use --floor <meters above the lowest point> to cut another storey.`] : []),
        ...(across * scale < 3 || across * scale > 80 ? [`the model is ${r2(Math.max(W, D))} m across, which is unusual for a home; check the unit and use --scale if it is wrong.`] : []),
      ],
      objects: limit(objects, 150),
      objectsLeftOut: Math.max(0, objects.length - 150),
      cutLow: limit(lowCut, 400),
      cutHigh: limit(highCut, 400),
      piecesLeftOut: Math.max(0, lowCut.length - 400) + Math.max(0, highCut.length - 400),
    },
    topPng: top.toDataURL('image/png'),
    planPng: plans.toDataURL('image/png'),
  };
} catch (err) {
  window.importError = String(err && err.stack ? err.stack : err);
}
