// Loads a 3D model file and stands it on the plan: Y up, in meters. Used by the reader
// (import.js) and by the counter of surfaces and legs (measure.js).

import * as THREE from 'three';

const LOADERS = {
  glb: ['GLTFLoader', (r) => r.scene], gltf: ['GLTFLoader', (r) => r.scene],
  obj: ['OBJLoader', (r) => r], fbx: ['FBXLoader', (r) => r], dae: ['ColladaLoader', (r) => r.scene],
  stl: ['STLLoader', (g) => new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xcccccc }))],
  ply: ['PLYLoader', (g) => new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xcccccc }))],
  '3ds': ['TDSLoader', (r) => r],
};

// `model`: { url, ext, up, scale, floor }, the last three null when they are to be guessed.
export async function loadModel(model) {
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
  return { holder, box, size, across, scale, unit, unitGuessed, up, upGuessed, floor, ox, oz, W, D, plan };
}
