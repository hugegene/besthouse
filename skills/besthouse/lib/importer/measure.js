// Runs in the browser: loads a 3D model and counts its dust-catching surfaces and its
// furniture legs, room by room, with the layout of the home that was read from the same model.

import * as THREE from 'three';
import { loadModel } from './load.js';
import { measureCleaning } from '../schema/cleaning.js';

try {
  const { model, house } = await (await fetch('/__besthouse/data.json')).json();
  const { holder, floor, plan, W, D } = await loadModel(model);
  if (holder.getObjectByName('besthouse-drawn-from-plan')) throw new Error('this model was drawn by BestHouse from a floor plan. Its furniture is a stand-in, so there is nothing real to count.');

  // The layout uses the model's own coordinates, unless it was drawn from another corner: then
  // it lies partly outside the model, and is lined up if both have the same size.
  const xs = house.levels[0].rooms.flatMap((r) => r.outline.map((p) => p[0])), ys = house.levels[0].rooms.flatMap((r) => r.outline.map((p) => p[1]));
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  let dx = 0, dy = 0;
  if (minX < -0.4 || minY < -0.4 || maxX > W + 0.4 || maxY > D + 0.4) {
    if (Math.abs(maxX - minX - W) > 0.6 || Math.abs(maxY - minY - D) > 0.6) throw new Error(`the layout is ${(maxX - minX).toFixed(1)} x ${(maxY - minY).toFixed(1)} m and does not lie inside the model of ${W.toFixed(1)} x ${D.toFixed(1)} m: use the same --up, --scale and coordinates as when the model was read.`);
    dx = (minX + maxX - W) / 2;
    dy = (minY + maxY - D) / 2;
  }

  const out = [], v = new THREE.Vector3(), placed = new THREE.Matrix4(), one = new THREE.Matrix4();
  holder.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    const pos = o.geometry.attributes.position, index = o.geometry.index, count = index ? index.count : pos.count;
    for (let copy = 0; copy < (o.isInstancedMesh ? o.count : 1); copy++) {
      placed.copy(o.matrixWorld);
      if (o.isInstancedMesh) { o.getMatrixAt(copy, one); placed.multiply(one); }
      for (let i = 0; i + 2 < count; i += 3) {
        for (let k = 0; k < 3; k++) {
          v.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(placed);
          const [x, y] = plan(v);
          out.push(x + dx, y + dy, v.y - floor);
        }
      }
    }
  });
  window.measureResult = measureCleaning(Float64Array.from(out), house);
} catch (err) {
  window.measureError = String(err && err.message ? err.message : err);
}
