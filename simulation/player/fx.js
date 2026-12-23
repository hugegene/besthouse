// Small effects drawn as many copies of one sphere and one box: clouds, sparks, sweat,
// rubble, route dots. Nothing here remembers anything between frames: each frame the gags
// say again which blobs exist, computed from the time alone, so any frame can be drawn alone.

import * as THREE from 'three';

// A repeatable "random" number in 0..1 from a seed and an index.
export function rnd(seed, i = 0) {
  let t = (Math.imul(seed | 0, 374761393) + Math.imul(i | 0, 668265263)) | 0;
  t = Math.imul(t ^ (t >>> 13), 1274126177);
  t ^= t >>> 16;
  return (t >>> 0) / 4294967296;
}

export const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const seg = (u, a, b) => clamp01((u - a) / (b - a));
export const easeInOut = (x) => x * x * (3 - 2 * x);
export const easeOut = (x) => 1 - (1 - x) * (1 - x);
export const easeIn = (x) => x * x;
export const lerp = (a, b, t) => a + (b - a) * t;
// Overshoots a little, then settles at 1.
export const easeOutBack = (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color();

export class Fx {
  constructor(scene, max = 900) {
    this.max = max;
    const blobMat = new THREE.MeshStandardMaterial({ roughness: 1 });
    this.spheres = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), blobMat, max);
    this.boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), max);
    for (const mesh of [this.spheres, this.boxes]) {
      mesh.frustumCulled = false;
      mesh.setColorAt(0, col.set(0xffffff));
      mesh.count = 0;
      scene.add(mesh);
    }
    this.boxes.castShadow = true;
    this.ns = 0;
    this.nb = 0;
  }

  begin() {
    this.ns = 0;
    this.nb = 0;
  }

  // pos: THREE.Vector3; size: a number or [x, y, z]
  sphere(pos, size, color) {
    if (this.ns >= this.max) return;
    if (typeof size === 'number') s3.set(size, size, size); else s3.set(size[0], size[1], size[2]);
    m4.compose(pos, q.identity(), s3);
    this.spheres.setMatrixAt(this.ns, m4);
    this.spheres.setColorAt(this.ns, col.set(color));
    this.ns++;
  }

  box(pos, size, color, rx = 0, ry = 0, rz = 0) {
    if (this.nb >= this.max) return;
    s3.set(size[0], size[1], size[2]);
    m4.compose(pos, q.setFromEuler(e.set(rx, ry, rz)), s3);
    this.boxes.setMatrixAt(this.nb, m4);
    this.boxes.setColorAt(this.nb, col.set(color));
    this.nb++;
  }

  end() {
    this.spheres.count = this.ns;
    this.boxes.count = this.nb;
    for (const mesh of [this.spheres, this.boxes]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // A puffy cloud that swells out of `origin`, rises and fades. `age` is seconds since it began.
  cloud(origin, age, { seed = 1, count = 14, colors = [0xffffff], spread = 0.5, rise = 0.6, life = 1, size = 0.22 } = {}) {
    if (age < 0) return;
    for (let i = 0; i < count; i++) {
      const born = rnd(seed, i * 5) * life * 0.3;
      const a = (age - born) / (life * (0.7 + 0.6 * rnd(seed, i * 5 + 1)));
      if (a < 0 || a > 1) continue;
      const ang = rnd(seed, i * 5 + 2) * Math.PI * 2;
      const out = spread * (0.3 + 0.7 * rnd(seed, i * 5 + 3)) * easeOut(a);
      v3.set(origin.x + Math.cos(ang) * out, origin.y + rise * a * (0.5 + rnd(seed, i * 5 + 4)), origin.z + Math.sin(ang) * out);
      const swell = Math.sin(Math.PI * Math.min(1, a * 1.15)) ** 0.6;
      this.sphere(v3, size * (0.6 + 0.8 * rnd(seed, i * 5 + 1)) * swell, colors[i % colors.length]);
    }
  }

  // Bits that fly out of `origin` and fall. With `rest` they stay on the floor afterwards.
  burst(origin, age, { seed = 1, count = 16, colors = [0xffd43b], speed = 3, up = 2.5, life = 0.6, size = 0.05, rest = false, stretch = 1 } = {}) {
    if (age < 0) return;
    for (let i = 0; i < count; i++) {
      const ang = rnd(seed, i * 7) * Math.PI * 2;
      const sp = speed * (0.35 + 0.65 * rnd(seed, i * 7 + 1));
      const vy = up * (0.4 + 0.6 * rnd(seed, i * 7 + 2));
      const mine = life * (0.6 + 0.4 * rnd(seed, i * 7 + 3));
      let t = age;
      if (!rest && t > mine) continue;
      // time of landing: origin.y + vy t - 4.9 t^2 = floor
      const land = (vy + Math.sqrt(vy * vy + 19.6 * Math.max(0, origin.y - 0.04))) / 9.8;
      if (rest) t = Math.min(t, land);
      const y = Math.max(0.04, origin.y + vy * t - 4.9 * t * t);
      v3.set(origin.x + Math.cos(ang) * sp * t, y, origin.z + Math.sin(ang) * sp * t);
      const s = size * (0.6 + 0.9 * rnd(seed, i * 7 + 4)) * (rest ? 1 : 1 - (t / mine) * 0.6);
      const spin = rest && t >= land ? rnd(seed, i * 7 + 5) * 6 : t * 9 + rnd(seed, i * 7 + 5) * 6;
      this.box(v3, [s * stretch, s, s], colors[i % colors.length], spin, spin * 0.7, spin * 1.3);
    }
  }
}
