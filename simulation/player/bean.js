// The cartoon people in the video: a bean-shaped body with eyes, feet and hands.
// A bean stands on the floor at its origin and faces its own +Z direction.
// Every pose is set from scratch each frame by poseBean(), so frames do not depend on each other.

import * as THREE from 'three';
import { mat, toWorld } from '../../skills/besthouse/lib/model/houseScene.js';

export function makeBean({ color = 0xff8a3d, cap = null } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // leans and squashes around the feet
  root.add(body);

  const skin = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 6, 18), skin);
  torso.position.y = 0.655;
  torso.castShadow = true;
  body.add(torso);

  const white = mat(0xffffff), black = mat(0x111111);
  const eyes = [], pupils = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), white);
    eye.position.set(sx * 0.078, 0.93, 0.168);
    eye.scale.z = 0.6;
    body.add(eye);
    eyes.push(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.033, 10, 8), black);
    pupil.position.set(sx * 0.078, 0.93, 0.203);
    pupil.scale.z = 0.5;
    body.add(pupil);
    pupils.push(pupil);
  }
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), black);
  mouth.position.set(0, 0.8, 0.195);
  mouth.scale.set(1, 0.35, 0.3);
  body.add(mouth);

  const hands = [];
  const handMat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  for (const sx of [-1, 1]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 8), handMat);
    hand.castShadow = true;
    body.add(hand);
    hands.push(hand);
  }

  if (cap !== null) {
    const capMat = mat(cap);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.1, 18), capMat);
    crown.position.y = 1.13;
    body.add(crown);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.16), capMat);
    brim.position.set(0, 1.09, 0.22);
    body.add(brim);
  }

  const feet = [];
  const shoe = mat(0x343a40);
  for (const sx of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 8), shoe);
    foot.scale.set(1, 0.6, 1.45);
    foot.castShadow = true;
    root.add(foot);
    feet.push(foot);
  }

  root.scale.setScalar(1.15);
  root.userData = { body, torso, skin, handMat, eyes, pupils, mouth, hands, feet, baseColor: new THREE.Color(color) };
  return root;
}

const tintColor = new THREE.Color();

/**
 * pose fields (all optional except x, y):
 *   x, y       position on the plan, meters
 *   heading    plan angle the bean faces, radians (0 = plan +x)
 *   lift       height of the feet above the floor
 *   stride     walking phase in radians; drives the feet and the bounce
 *   step       0..1 how big the steps are
 *   bounce     bounce height per step
 *   lean       forward lean, radians (negative leans back; 1.57 is flat on the face)
 *   roll       sideways lean, radians
 *   squash     vertical scale of the body (1 = normal; the body widens as it squashes)
 *   eyes       eye size (1 = normal)
 *   mouth      0..1 how open the mouth is
 *   reach      0..1 hands held out in front
 *   cheer      0..1 hands in the air
 *   knock      0..1 knees knocked together
 *   tint, tintAmount   colour to fade the body toward
 */
export function poseBean(bean, p) {
  const u = bean.userData;
  const stride = p.stride || 0, step = p.step ?? 0, squash = p.squash ?? 1;
  const bob = (p.bounce ?? 0.04) * Math.abs(Math.sin(stride)) * step;
  bean.visible = p.visible !== false;
  bean.position.copy(toWorld(p.x, p.y, (p.lift || 0) + bob));
  bean.rotation.set(0, (p.heading || 0) + Math.PI / 2, 0);

  u.body.rotation.set(p.lean || 0, 0, p.roll || 0);
  const wide = 1 / Math.sqrt(squash);
  u.body.scale.set(wide, squash, wide);

  const eyes = p.eyes ?? 1;
  for (let i = 0; i < 2; i++) {
    u.eyes[i].scale.set(eyes, eyes, 0.6);
    u.pupils[i].scale.set(1 / Math.max(0.7, eyes * 0.8), 1 / Math.max(0.7, eyes * 0.8), 0.5);
    u.pupils[i].position.z = 0.168 + 0.035 * eyes;
  }
  const mouth = p.mouth ?? 0;
  u.mouth.scale.set(1 + mouth * 0.5, 0.35 + mouth * 1.3, 0.3);

  const reach = p.reach ?? 0, cheer = p.cheer ?? 0, knock = p.knock ?? 0;
  for (let i = 0; i < 2; i++) {
    const sx = i === 0 ? -1 : 1;
    const swing = Math.sin(stride + (i === 0 ? Math.PI : 0)) * 0.12 * step * (1 - reach) * (1 - cheer);
    const hx = sx * (0.25 - 0.12 * reach), hy = 0.6 + 0.12 * reach + 0.62 * cheer, hz = 0.02 + 0.3 * reach + swing;
    u.hands[i].position.set(hx, hy, hz);

    const phase = stride + (i === 0 ? 0 : Math.PI);
    const fx = sx * (0.1 - 0.065 * knock);
    u.feet[i].position.set(fx, 0.055 + 0.08 * Math.max(0, Math.cos(phase)) * step, 0.02 + 0.14 * Math.sin(phase) * step * (1 - 0.6 * knock));
  }

  if (p.tint !== undefined && p.tintAmount) {
    tintColor.set(p.tint);
    u.skin.color.copy(u.baseColor).lerp(tintColor, p.tintAmount);
  } else {
    u.skin.color.copy(u.baseColor);
  }
  u.handMat.color.copy(u.skin.color);
}
