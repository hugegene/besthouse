// Furniture that a 3D model showed but the layout has no word for (a coffee table, a chair).
// The cartoon draws the home from the layout, so the animations that need such a piece put a plain stand-in where the model had it, for as long as they play.

import * as THREE from 'three';
import { addBox, toWorld } from '../../skills/besthouse/lib/model/houseScene.js';
import { distPointFixture } from '../../skills/besthouse/lib/schema/geometry.js';

const WOOD = 0xd2a679, DARK = 0x9c6b3f;

// Is a piece of the home's own furniture, or one of its cabinets, drawn at this point?
export const drawnAt = (house, p, near = 0.05) => (house.level.fixtures || []).some((f) => distPointFixture(p, f) < near)
  || house.cabinets.some(({ cabinet: c }) => [0, 1].every((k) => Math.abs(p[k] - c.at[k]) < c.size[k] / 2 + near));

// The middle of a room's floor, moved to where a person can stand.
export function middleOf(ctx, id) {
  const room = ctx.house.level.rooms.find((r) => r.id === id) || ctx.house.level.rooms[0];
  const n = room.outline.length;
  const mean = [0, 1].map((k) => room.outline.reduce((sum, p) => sum + p[k], 0) / n);
  return ctx.placer.near(mean, { room: room.id, radius: 4 });
}

// A small table whose top is a surface of the model.
export function addTableTop(group, s) {
  const side = Math.min(1.2, Math.sqrt(s.area)), g = new THREE.Group();
  g.position.copy(toWorld(s.at[0], s.at[1]));
  addBox(g, side, 0.05, side, WOOD, 0, s.height - 0.03, 0);
  addBox(g, 0.07, Math.max(0.02, s.height - 0.05), 0.07, DARK, 0, (s.height - 0.05) / 2, 0);
  group.add(g);
}

export function addLeg(group, leg) {
  const wide = Math.max(0.05, Math.min(0.12, leg.size)), g = new THREE.Group();
  g.position.copy(toWorld(leg.at[0], leg.at[1]));
  addBox(g, wide, 0.42, wide, DARK, 0, 0.21, 0);
  group.add(g);
}
