// Furniture that a 3D model showed but the layout has no word for (a coffee table, a chair, a
// kitchen unit). The cartoon draws the home from the layout, so the animations that need such a
// piece put a plain stand-in where the model had it, for as long as they play.

import * as THREE from 'three';
import { addBox, toWorld } from '../../skills/besthouse/lib/model/houseScene.js';
import { distPointFixture } from '../../skills/besthouse/lib/schema/geometry.js';

const WOOD = 0xd2a679, DARK = 0x9c6b3f, WHITE = 0xf1ede4;

// Is a piece of the layout's own furniture drawn at this point?
export const drawnAt = (level, p, near = 0.05) => (level.fixtures || []).some((f) => distPointFixture(p, f) < near);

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

// Returns the group, whose origin is the middle of the cabinet's bottom.
export function addCabinet(group, c) {
  const h = c.top - c.bottom, g = new THREE.Group();
  g.position.copy(toWorld(c.at[0], c.at[1], c.bottom));
  addBox(g, c.size[0], h, c.size[1], WHITE, 0, h / 2, 0);
  addBox(g, c.size[0] + 0.01, 0.03, c.size[1] + 0.01, WOOD, 0, h, 0);
  group.add(g);
  return g;
}
