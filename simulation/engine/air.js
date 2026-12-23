// The air inside the house on a 10 cm grid, shared by the daylight and cooking-fumes
// scenarios. A cell is "air" when its center lies inside a room. Two neighbouring air cells
// are connected unless a wall runs between them; where a door stands between them the
// connection remembers which door, so each scenario can decide what a door lets through.

import { levelBounds, pointInPolygon, segmentsIntersect } from '../../skills/besthouse/lib/schema/geometry.js';

export function buildAirGrid(level, wallsInfo, step = 0.1) {
  const b = levelBounds(level);
  // Cell centers sit half a step in from the outer walls, plus a hair. Plans are rounded to 5 cm,
  // so without that hair an inside wall can run exactly through a line of cell centers,
  // which would then be walled in on both sides and count as floor that no daylight reaches.
  const nudge = 1e-5;
  const x0 = b.minX + step / 2 + nudge, y0 = b.minY + step / 2 + nudge;
  const nx = Math.max(1, Math.round((b.maxX - b.minX) / step)), ny = Math.max(1, Math.round((b.maxY - b.minY) / step));
  const n = nx * ny;
  const roomOf = new Int16Array(n).fill(-1);
  const center = (idx) => [x0 + (idx % nx) * step, y0 + Math.floor(idx / nx) * step];
  for (let idx = 0; idx < n; idx++) {
    const p = center(idx);
    for (let r = 0; r < level.rooms.length; r++) {
      if (pointInPolygon(p, level.rooms[r].outline)) { roomOf[idx] = r; break; }
    }
  }

  // right[idx]: the link from cell idx to the cell on its right; up[idx]: to the cell above.
  // 1 = open air, 0 = wall (or no cell there). rightDoor / upDoor: index of the door in the way, or -1.
  const right = new Uint8Array(n), up = new Uint8Array(n);
  const rightDoor = new Int16Array(n).fill(-1), upDoor = new Int16Array(n).fill(-1);
  for (let idx = 0; idx < n; idx++) {
    if (roomOf[idx] < 0) continue;
    const i = idx % nx, j = Math.floor(idx / nx);
    if (i + 1 < nx && roomOf[idx + 1] >= 0) right[idx] = 1;
    if (j + 1 < ny && roomOf[idx + nx] >= 0) up[idx] = 1;
  }
  const cellsAlong = (a, b2, visit) => {
    const i0 = Math.max(0, Math.floor((Math.min(a[0], b2[0]) - x0) / step) - 1), i1 = Math.min(nx - 1, Math.ceil((Math.max(a[0], b2[0]) - x0) / step) + 1);
    const j0 = Math.max(0, Math.floor((Math.min(a[1], b2[1]) - y0) / step) - 1), j1 = Math.min(ny - 1, Math.ceil((Math.max(a[1], b2[1]) - y0) / step) + 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) visit(j * nx + i, i, j);
  };
  for (const w of wallsInfo.walls) {
    cellsAlong(w.a, w.b, (idx, i, j) => {
      const p = center(idx);
      if (right[idx] && segmentsIntersect(p, [p[0] + step, p[1]], w.a, w.b)) right[idx] = 0;
      if (up[idx] && segmentsIntersect(p, [p[0], p[1] + step], w.a, w.b)) up[idx] = 0;
    });
  }
  wallsInfo.doors.forEach((d, k) => {
    cellsAlong(d.a, d.b, (idx) => {
      const p = center(idx);
      if (right[idx] && segmentsIntersect(p, [p[0] + step, p[1]], d.a, d.b)) rightDoor[idx] = k;
      if (up[idx] && segmentsIntersect(p, [p[0], p[1] + step], d.a, d.b)) upDoor[idx] = k;
    });
  });

  const cellAt = (p) => {
    const i = Math.max(0, Math.min(nx - 1, Math.round((p[0] - x0) / step))), j = Math.max(0, Math.min(ny - 1, Math.round((p[1] - y0) / step)));
    return j * nx + i;
  };
  return { step, x0, y0, nx, ny, n, roomOf, right, up, rightDoor, upDoor, center, cellAt };
}

// Calls visit(neighbourCell, doorIndex) for each of the four linked neighbours of a cell.
export function eachLink(grid, idx, visit) {
  const { nx, ny, right, up, rightDoor, upDoor } = grid;
  const i = idx % nx, j = Math.floor(idx / nx);
  if (i + 1 < nx && right[idx]) visit(idx + 1, rightDoor[idx]);
  if (i > 0 && right[idx - 1]) visit(idx - 1, rightDoor[idx - 1]);
  if (j + 1 < ny && up[idx]) visit(idx + nx, upDoor[idx]);
  if (j > 0 && up[idx - nx]) visit(idx - nx, upDoor[idx - nx]);
}
