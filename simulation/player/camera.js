// The camera looks down into the house at a fixed angle, like looking into a dollhouse with
// the roof off. Its direction never changes during a video; only its position does, which
// makes moving between scenarios a simple slide.

import * as THREE from 'three';

const DEG = Math.PI / 180;

export class CameraRig {
  constructor(aspect, { fov = 30, elevation = 48 } = {}) {
    this.aspect = aspect;
    this.fov = fov * DEG;
    this.elevation = elevation * DEG;
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.5, 500);
    this.shift = 0;
    this.setAzimuth(18 * DEG);
  }

  // Moves the middle of the view sideways in the picture (in screen units, -1 to 1), so that
  // the action can sit beside a panel of words and still be seen straight on.
  setShift(shift, width, height) {
    this.shift = shift;
    this.camera.setViewOffset(width, height, (-shift * width) / 2, 0, width, height);
  }

  // azimuth 0 puts the camera on the plan's bottom edge, looking toward the plan's top.
  setAzimuth(az) {
    this.azimuth = az;
    const el = this.elevation;
    this.back = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    this.forward = this.back.clone().negate();
    this.right = new THREE.Vector3().crossVectors(this.forward, new THREE.Vector3(0, 1, 0)).normalize();
    this.up = new THREE.Vector3().crossVectors(this.right, this.forward).normalize();
    this.camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.right, this.up, this.back));
  }

  /**
   * Where the camera must stand so that every point lands inside the `safe` part of the
   * picture. `safe` is given in screen units from -1 to 1 (left, right, bottom, top).
   * Returns { position, distance }.
   */
  fit(points, safe = { l: -0.86, r: 0.86, b: -0.42, t: 0.5 }) {
    const ty = Math.tan(this.fov / 2), tx = ty * this.aspect;
    const A = points.map((p) => p.dot(this.right));
    const B = points.map((p) => p.dot(this.up));
    const C = points.map((p) => p.dot(this.forward));
    const nearest = Math.min(...C);
    const windowAt = (cc) => {
      let aLo = -Infinity, aHi = Infinity, bLo = -Infinity, bHi = Infinity;
      for (let i = 0; i < points.length; i++) {
        const depth = C[i] - cc;
        aLo = Math.max(aLo, A[i] - (safe.r - this.shift) * depth * tx);
        aHi = Math.min(aHi, A[i] - (safe.l - this.shift) * depth * tx);
        bLo = Math.max(bLo, B[i] - safe.t * depth * ty);
        bHi = Math.min(bHi, B[i] - safe.b * depth * ty);
      }
      return { ok: aLo <= aHi && bLo <= bHi, ca: (aLo + aHi) / 2, cb: (bLo + bHi) / 2 };
    };
    let lo = 1, hi = 600;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (windowAt(nearest - mid).ok) hi = mid; else lo = mid;
    }
    const w = windowAt(nearest - hi);
    const position = new THREE.Vector3()
      .addScaledVector(this.right, w.ca)
      .addScaledVector(this.up, w.cb)
      .addScaledVector(this.forward, nearest - hi);
    return { position, distance: hi };
  }

  // Picks the viewing side from which the house fills the picture best. `penalty(azimuth)`
  // may return a factor above 1 for sides that should be avoided.
  chooseAzimuth(points, safe, penalty = () => 1) {
    let best = null;
    for (const deg of [18, 108, 198, 288]) {
      this.setAzimuth(deg * DEG);
      const distance = this.fit(points, safe).distance * penalty(deg * DEG);
      if (!best || distance < best.distance - 1e-6) best = { deg, distance };
    }
    this.setAzimuth(best.deg * DEG);
  }
}
