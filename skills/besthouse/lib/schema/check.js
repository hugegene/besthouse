// Checks a house.json object: structure first, then realism rules.
// Returns { errors, warnings }. A house with errors cannot be scored.

import { SCHEMA_ID, ROOM_TYPES, FIXTURE_SIZES, LIMITS, OUTDOOR_ROOM_TYPES, NON_BLOCKING_FIXTURES } from './defaults.js';
import { polygonArea, pointInPolygon, boundsOf, levelWalls, levelBounds, distPointSegment, distPointFixture, roomAt, roomBeside } from './geometry.js';
import { buildWalkGrid, cellsNear, spreadFrom } from './walk.js';

const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v));

// Roughly how many square meters two room outlines share. Works for any shape: it counts
// sample points, 10 cm apart, that lie inside both. Outlines that merely touch share none.
function overlapArea(a, b) {
  const A = boundsOf(a), B = boundsOf(b);
  const minX = Math.max(A.minX, B.minX), maxX = Math.min(A.maxX, B.maxX);
  const minY = Math.max(A.minY, B.minY), maxY = Math.min(A.maxY, B.maxY);
  if (minX >= maxX || minY >= maxY) return 0;
  const step = 0.1;
  let hits = 0;
  for (let y = minY + step * 0.37; y < maxY; y += step) {
    for (let x = minX + step * 0.37; x < maxX; x += step) {
      if (pointInPolygon([x, y], a) && pointInPolygon([x, y], b)) hits++;
    }
  }
  return hits * step * step;
}

function distToOutline(p, outline) {
  let best = Infinity;
  for (let i = 0; i < outline.length; i++) best = Math.min(best, distPointSegment(p, outline[i], outline[(i + 1) % outline.length]));
  return best;
}

export function checkHouse(house) {
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);
  const warn = (m) => warnings.push(m);

  if (!house || typeof house !== 'object') return { errors: ['house.json is not an object'], warnings };
  if (house.schema !== SCHEMA_ID) err(`"schema" must be "${SCHEMA_ID}"`);
  if (house.units !== 'meters') err('"units" must be "meters"');
  if (!Array.isArray(house.levels) || house.levels.length === 0) {
    err('"levels" must list at least one level');
    return { errors, warnings };
  }
  if (house.levels.length > 1) warn('only the first level is scored in this version; stairs are not supported yet');
  if (typeof house.north !== 'number' || house.north < 0 || house.north >= 360) {
    err('"north" must be a number from 0 to 359: the compass bearing of the plan\'s "up" direction (0 when north is up, 90 when east is up)');
  }
  if (house.storey === undefined) warn('"storey" is missing; the home is taken to be on the ground (storey 1)');
  else if (!Number.isInteger(house.storey) || house.storey < 1 || house.storey > 200) err('"storey" must be a whole number, 1 for the ground storey');

  const level = house.levels[0];
  if (!Array.isArray(level.rooms) || level.rooms.length === 0) {
    err('the level has no rooms');
    return { errors, warnings };
  }

  const roomIds = new Set();
  let totalArea = 0;
  for (const room of level.rooms) {
    if (!room.id) { err('a room has no "id"'); continue; }
    if (roomIds.has(room.id)) err(`room id "${room.id}" is used twice`);
    roomIds.add(room.id);
    if (!ROOM_TYPES.includes(room.type)) err(`room "${room.id}" has unknown type "${room.type}"`);
    if (!Array.isArray(room.outline) || room.outline.length < 3 || !room.outline.every(isPoint)) {
      err(`room "${room.id}" needs an "outline" of at least 3 [x, y] points`);
      continue;
    }
    if (room.walls !== undefined && !(room.walls === 'full' && OUTDOOR_ROOM_TYPES.has(room.type))) err(`room "${room.id}": "walls" can only be "full", and only for a yard or balcony that a 3D model shows with full walls`);
    const area = Math.abs(polygonArea(room.outline));
    totalArea += area;
    const min = LIMITS.minRoomArea[room.type];
    if (min && area < min) err(`room "${room.id}" (${room.type}) is ${area.toFixed(1)} m²; the minimum for a ${room.type} is ${min} m²`);
  }
  if (errors.length) return { errors, warnings };

  for (let i = 0; i < level.rooms.length; i++) {
    for (let j = i + 1; j < level.rooms.length; j++) {
      const shared = overlapArea(level.rooms[i].outline, level.rooms[j].outline);
      if (shared > 0.05) err(`rooms "${level.rooms[i].id}" and "${level.rooms[j].id}" overlap by about ${shared.toFixed(1)} m²`);
    }
  }

  if (totalArea < LIMITS.minHouseArea) err(`the house is ${totalArea.toFixed(1)} m²; the minimum is ${LIMITS.minHouseArea} m²`);
  const b = levelBounds(level);
  if (b.maxX - b.minX > LIMITS.maxHouseSpan || b.maxY - b.minY > LIMITS.maxHouseSpan) {
    err(`the house is wider than ${LIMITS.maxHouseSpan} m; are the units really meters?`);
  }

  const doorIds = new Set();
  for (const door of level.doors || []) {
    if (!door.id) { err('a door has no "id"'); continue; }
    if (doorIds.has(door.id)) err(`door id "${door.id}" is used twice`);
    doorIds.add(door.id);
    if (!isPoint(door.at)) { err(`door "${door.id}" needs an "at" [x, y] point`); continue; }
    if (!Array.isArray(door.between) || door.between.length !== 2) { err(`door "${door.id}" needs "between": [roomA, roomB]`); continue; }
    for (const r of door.between) {
      if (r !== 'outside' && !roomIds.has(r)) err(`door "${door.id}" refers to unknown room "${r}"`);
    }
    if (typeof door.width !== 'number') { err(`door "${door.id}" needs a "width"`); continue; }
    if (door.width < LIMITS.minDoorWidth) err(`door "${door.id}" is ${door.width} m wide; the minimum is ${LIMITS.minDoorWidth} m`);
    if (door.width > LIMITS.maxDoorWidth) err(`door "${door.id}" is ${door.width} m wide; that is not a door`);
    if (door.kind && !['door', 'opening'].includes(door.kind)) err(`door "${door.id}" has unknown kind "${door.kind}"`);
    // A door must sit on the edge of each room it connects.
    for (const r of door.between) {
      const room = level.rooms.find((x) => x.id === r);
      if (room && distToOutline(door.at, room.outline) > 0.2) err(`door "${door.id}" at [${door.at}] is not on the edge of room "${r}"`);
    }
  }

  for (const win of level.windows || []) {
    if (!isPoint(win.at)) { err('a window needs an "at" [x, y] point'); continue; }
    const room = level.rooms.find((x) => x.id === win.room);
    if (!room) { err(`the window at [${win.at}] refers to unknown room "${win.room}"`); continue; }
    if (typeof win.width !== 'number' || win.width < 0.2 || win.width > 12) err(`the window at [${win.at}] needs a "width" between 0.2 and 12 m`);
    if (distToOutline(win.at, room.outline) > 0.2) err(`the window at [${win.at}] is not on the edge of its room "${win.room}"`);
    const sill = win.sill ?? 0.9, head = win.head ?? 2.1;
    if (!(head > sill) || sill < 0 || head > 6) err(`the window at [${win.at}] needs "sill" below "head" (heights above the floor, in meters)`);
  }

  const wallsInfo = levelWalls(level);
  for (const p of wallsInfo.problems) err(p);
  for (const w of wallsInfo.ignoredWindows) warn(`the window at [${w.at}] is ignored: the outer wall of a yard or balcony is half height and has no windows`);

  const entrance = (level.doors || []).find((d) => d.id === house.entrance);
  if (!entrance) err('"entrance" must name a door');
  else if (!entrance.between.includes('outside')) err(`the entrance door "${entrance.id}" must connect a room to "outside"`);

  // Every room must be reachable from the entrance through doors.
  if (entrance) {
    const reached = new Set(entrance.between.filter((r) => r !== 'outside'));
    let grew = true;
    while (grew) {
      grew = false;
      for (const d of level.doors || []) {
        const [p, q] = d.between;
        if (reached.has(p) && q !== 'outside' && !reached.has(q)) { reached.add(q); grew = true; }
        if (reached.has(q) && p !== 'outside' && !reached.has(p)) { reached.add(p); grew = true; }
      }
    }
    for (const id of roomIds) if (!reached.has(id)) err(`room "${id}" cannot be reached from the entrance through doors`);
  }

  for (const fx of level.fixtures || []) {
    if (!FIXTURE_SIZES[fx.type]) { err(`unknown fixture type "${fx.type}"`); continue; }
    if (!isPoint(fx.at)) { err(`fixture "${fx.type}" needs an "at" [x, y] point`); continue; }
    if (fx.type === 'aircon_outdoor_unit') {
      if (fx.mount && !['ledge', 'bracket', 'ground', 'roof', 'corridor'].includes(fx.mount)) err(`the air-conditioner outdoor unit has unknown "mount" "${fx.mount}"`);
      if (fx.railing !== undefined && typeof fx.railing !== 'boolean') err('"railing" of the air-conditioner outdoor unit must be true or false');
      if (fx.ledge !== undefined) {
        if (!Array.isArray(fx.ledge) || fx.ledge.length < 3 || !fx.ledge.every(isPoint)) { err('"ledge" of the air-conditioner outdoor unit must list at least 3 [x, y] corners'); continue; }
        if (!pointInPolygon(fx.at, fx.ledge)) err(`the air-conditioner outdoor unit at [${fx.at}] does not stand on its own "ledge"`);
      }
      if (fx.room === 'outside' && fx.mount !== 'ground' && fx.mount !== 'roof' && fx.mount !== 'corridor' && (house.storey ?? 1) > 1 && !fx.railing) warn('the air-conditioner outdoor unit hangs outside without a railing: unless it is within reach over the low wall of a yard or balcony, its scenario will FAIL; set "railing": true if the plan shows one');
      if (fx.room === 'outside') {
        if (roomAt(level, fx.at)) err(`the air-conditioner outdoor unit at [${fx.at}] is marked "outside" but lies inside room "${roomAt(level, fx.at)}"`);
        else if (!wallsInfo.walls.some((w) => distPointSegment(fx.at, w.a, w.b) <= 1.5)) err(`the air-conditioner outdoor unit at [${fx.at}] is more than 1.5 m from every wall of the home`);
        continue;
      }
      const home = level.rooms.find((r) => r.id === fx.room);
      if (home && !OUTDOOR_ROOM_TYPES.has(home.type)) err(`the air-conditioner outdoor unit must be "outside", in a yard or on a balcony, not in ${home.type} "${home.id}"`);
    } else if (fx.type === 'drying_rack' && fx.room === 'outside') {
      if (roomAt(level, fx.at)) err(`the drying rack at [${fx.at}] is marked "outside" but lies inside room "${roomAt(level, fx.at)}"`);
      else if (!roomBeside(level, fx)) err(`the drying rack at [${fx.at}] is more than 1 m from every room`);
      continue;
    } else if (fx.room === 'outside') {
      err(`fixture "${fx.type}" cannot be "outside"; only an air-conditioner outdoor unit or a drying rack can`);
      continue;
    }
    const room = level.rooms.find((r) => r.id === fx.room);
    if (!room) { err(`fixture "${fx.type}" refers to unknown room "${fx.room}"`); continue; }
    if (!pointInPolygon(fx.at, room.outline)) err(`fixture "${fx.type}" at [${fx.at}] is not inside room "${fx.room}"`);
  }

  // Can a person actually walk from the front door into every room, past the furniture?
  if (errors.length === 0) {
    const front = wallsInfo.doors.find((d) => d.id === house.entrance);
    const grid = buildWalkGrid(level, wallsInfo);
    const first = level.rooms.findIndex((r) => front.between.includes(r.id));
    const seeds = cellsNear(grid, front.at, 0.7, first);
    if (seeds.length === 0) {
      err('there is no room to stand just inside the front door: move the furniture that is in the way');
    } else {
      const { time } = spreadFrom(grid, seeds, { speed: 1 });
      const cut = level.rooms.filter((room, index) => {
        for (let c = 0; c < grid.roomOf.length; c++) if (grid.roomOf[c] === index && time[c] < Infinity) return false;
        return true;
      });
      if (cut.length) {
        // Which furniture stands close to a door of one of those rooms? That is the likely cause.
        const ids = new Set(cut.map((r) => r.id));
        const suspects = [];
        for (const d of wallsInfo.doors) {
          if (!d.between.some((r) => ids.has(r))) continue;
          for (const fx of level.fixtures || []) {
            if (NON_BLOCKING_FIXTURES.has(fx.type) || fx.room === 'outside') continue;
            const gap = distPointFixture(d.at, fx);
            if (gap < 0.6) suspects.push(`${fx.type} in "${fx.room}" is ${gap.toFixed(2)} m from the middle of door "${d.id}"`);
          }
        }
        const names = cut.map((r) => `${r.type} "${r.id}"`).join(', ');
        const text = `nobody can walk into ${names} from the front door: a person needs a way at least 0.5 m wide`
          + (suspects.length ? `. Likely cause: ${[...new Set(suspects)].join('; ')}` : '. Furniture blocks a doorway, or the way between furniture is too narrow');
        if (cut.every((r) => r.type === 'store' || r.type === 'utility')) warn(text);
        else err(text);
      }
    }
  }

  // Things every scenario needs. Without them a scenario scores zero.
  const has = (...types) => (level.fixtures || []).some((f) => types.includes(f.type));
  const need = [
    [['toilet'], 'toilet', 'the toilet dash'],
    [['bed', 'sofa', 'desk'], 'bed, sofa or desk', 'the toilet dash'],
    [['shower', 'bathtub'], 'shower or bathtub', 'dirty legs'],
    [['refrigerator'], 'refrigerator', 'the refrigerator delivery'],
    [['stove'], 'stove', 'cooking fumes'],
    [['washing_machine'], 'washing machine', 'the laundry trek'],
    [['drying_rack', 'dryer'], 'drying rack or dryer', 'the laundry trek'],
  ];
  for (const [types, name, scenario] of need) if (!has(...types)) warn(`the home has no ${name}; ${scenario} will score zero`);
  if (!has('drying_rack')) warn('the home has no drying rack; the sunny laundry will score zero');
  if (!level.rooms.some((r) => r.type === 'bedroom')) warn('the home has no bedroom; the mattress delivery will score zero');
  if (!has('aircon_outdoor_unit')) warn('no air-conditioner outdoor unit is listed; the air-conditioner scenario will score the best place one could go');

  return { errors, warnings };
}
