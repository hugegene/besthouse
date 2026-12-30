// Copies a house description field by field, keeping only what the format knows and
// refusing anything oversized. The skill uses it so that nothing but the layout is ever
// sent to the benchmark website, and the website uses it so that nothing else is stored.

export const SUBMIT_LIMITS = {
  bytes: 100_000, // size of the request
  rooms: 40,
  corners: 40, // per room
  doors: 80,
  windows: 80,
  fixtures: 150,
  span: 30, // meters across, each way: bigger homes take too long to score
  nameLength: 60,
  counted: 400, // surfaces, and legs
  cabinets: 150,
};

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const WORD = /^[a-z_]{1,30}$/;

export function cleanHouse(raw) {
  const problems = [];
  const bad = (text) => { problems.push(text); return undefined; };
  const num = (v, what, min = -1000, max = 1000) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 1000) / 1000 : bad(`${what} must be a number between ${min} and ${max}`));
  const point = (v, what) => (Array.isArray(v) && v.length === 2 ? [num(v[0], what), num(v[1], what)] : bad(`${what} must be a pair of numbers`));
  const id = (v, what) => (typeof v === 'string' && ID.test(v) ? v : bad(`${what} must be 1 to 40 letters, digits, "_" or "-"`));
  const listOf = (v, what, max) => {
    if (!Array.isArray(v)) { bad(`${what} must be a list`); return []; }
    if (v.length > max) { bad(`${what}: at most ${max} are accepted`); return []; }
    return v;
  };

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { house: null, problems: ['the house must be a JSON object'] };
  if (raw.schema !== 'besthouse/1') bad('"schema" must be "besthouse/1"');
  if (raw.units !== 'meters') bad('"units" must be "meters"');
  const level = Array.isArray(raw.levels) && raw.levels[0] && typeof raw.levels[0] === 'object' ? raw.levels[0] : null;
  if (!level) return { house: null, problems: [...problems, '"levels" must hold one level'] };

  let name = typeof raw.name === 'string' ? raw.name : '';
  name = name.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SUBMIT_LIMITS.nameLength) || 'Unnamed home';

  const house = {
    schema: 'besthouse/1',
    units: 'meters',
    name,
    north: num(raw.north, '"north"', 0, 359.999),
    storey: Number.isInteger(raw.storey) && raw.storey >= 1 && raw.storey <= 200 ? raw.storey : bad('"storey" must be a whole number from 1 to 200'),
    entrance: id(raw.entrance, '"entrance"'),
    levels: [{
      id: 'main',
      ceilingHeight: level.ceilingHeight === undefined ? 2.6 : num(level.ceilingHeight, '"ceilingHeight"', 2, 6),
      rooms: listOf(level.rooms, 'rooms', SUBMIT_LIMITS.rooms).map((r, i) => ({
        ...(r?.walls !== undefined ? { walls: r.walls === 'full' ? 'full' : bad(`room ${i + 1} "walls" can only be "full"`) } : {}),
        id: id(r?.id, `room ${i + 1} "id"`),
        type: typeof r?.type === 'string' && WORD.test(r.type) ? r.type : bad(`room ${i + 1} "type" is not a word`),
        outline: listOf(r?.outline, `room ${i + 1} outline corners`, SUBMIT_LIMITS.corners).map((p) => point(p, `a corner of room ${i + 1}`)),
      })),
      doors: listOf(level.doors, 'doors', SUBMIT_LIMITS.doors).map((d, i) => {
        const out = {
          id: id(d?.id, `door ${i + 1} "id"`),
          between: Array.isArray(d?.between) && d.between.length === 2 ? d.between.map((r) => (r === 'outside' ? r : id(r, `door ${i + 1} "between"`))) : bad(`door ${i + 1} "between" must name two rooms`),
          at: point(d?.at, `door ${i + 1} "at"`),
          width: num(d?.width, `door ${i + 1} "width"`, 0, 20),
        };
        if (d?.height !== undefined) out.height = num(d.height, `door ${i + 1} "height"`, 1, 6);
        if (d?.kind !== undefined) out.kind = d.kind === 'door' || d.kind === 'opening' ? d.kind : bad(`door ${i + 1} "kind" must be "door" or "opening"`);
        return out;
      }),
      windows: listOf(level.windows ?? [], 'windows', SUBMIT_LIMITS.windows).map((w, i) => {
        const out = { room: id(w?.room, `window ${i + 1} "room"`), at: point(w?.at, `window ${i + 1} "at"`), width: num(w?.width, `window ${i + 1} "width"`, 0, 20) };
        if (w?.sill !== undefined) out.sill = num(w.sill, `window ${i + 1} "sill"`, 0, 6);
        if (w?.head !== undefined) out.head = num(w.head, `window ${i + 1} "head"`, 0, 6);
        if (w?.shaded !== undefined) out.shaded = w.shaded === true;
        return out;
      }),
      fixtures: listOf(level.fixtures ?? [], 'fixtures', SUBMIT_LIMITS.fixtures).map((f, i) => {
        const out = {
          type: typeof f?.type === 'string' && WORD.test(f.type) ? f.type : bad(`fixture ${i + 1} "type" is not a word`),
          room: f?.room === 'outside' ? 'outside' : id(f?.room, `fixture ${i + 1} "room"`),
          at: point(f?.at, `fixture ${i + 1} "at"`),
          rotation: f?.rotation === undefined ? 0 : num(f.rotation, `fixture ${i + 1} "rotation"`, -360, 720),
        };
        if (f?.size !== undefined) out.size = Array.isArray(f.size) && f.size.length === 3 ? f.size.map((v) => num(v, `fixture ${i + 1} "size"`, 0.05, 10)) : bad(`fixture ${i + 1} "size" must be three numbers`);
        if (f?.mount !== undefined) out.mount = typeof f.mount === 'string' && WORD.test(f.mount) ? f.mount : bad(`fixture ${i + 1} "mount" is not a word`);
        if (f?.railing !== undefined) out.railing = f.railing === true;
        if (f?.ledge !== undefined) out.ledge = listOf(f.ledge, `fixture ${i + 1} ledge corners`, SUBMIT_LIMITS.corners).map((p) => point(p, `a ledge corner of fixture ${i + 1}`));
        return out;
      }),
    }],
  };
  if (raw.cleaning !== undefined && raw.cleaning !== null) {
    // counted in a furnished 3D model by measure.mjs
    const ids = new Set(house.levels[0].rooms.map((r) => r.id));
    const spot = (s, what) => ({ room: ids.has(s?.room) ? s.room : bad(`${what} "room" is not a room of this home`), at: point(s?.at, `${what} "at"`) });
    house.cleaning = {
      source: '3d-model',
      ...(raw.cleaning.dust === undefined ? {} : { dust: num(raw.cleaning.dust, 'the dust area', 0, 5000) }), // m²
      surfaces: listOf(raw.cleaning.surfaces, 'surfaces', SUBMIT_LIMITS.counted).map((s) => ({
        ...spot(s, 'a surface'), height: num(s?.height, 'a surface "height"', 0, 6), area: num(s?.area, 'a surface "area"', 0, 900), ...(s?.slanted === true ? { slanted: true } : {}),
      })),
      legs: listOf(raw.cleaning.legs, 'legs', SUBMIT_LIMITS.counted).map((l) => ({ ...spot(l, 'a leg'), size: num(l?.size, 'a leg "size"', 0, 1) })),
    };
    // listed from the same model and checked by measure.mjs; without a furnished model they mean nothing
    if (raw.cabinets !== undefined && raw.cabinets !== null) {
      house.cabinets = listOf(raw.cabinets, 'cabinets', SUBMIT_LIMITS.cabinets).map((c) => ({
        ...spot(c, 'a cabinet'), size: Array.isArray(c?.size) && c.size.length === 2 ? c.size.map((v) => num(v, 'a cabinet "size"', 0.1, 10)) : bad('a cabinet "size" must be a pair of numbers'),
        bottom: num(c?.bottom, 'a cabinet "bottom"', -1, 6), top: num(c?.top, 'a cabinet "top"', 0, 6), ...(c?.open === true ? { open: true } : {}),
      }));
    }
  }
  if (problems.length) return { house: null, problems };

  const xs = [], ys = [];
  for (const r of house.levels[0].rooms) for (const p of r.outline) { xs.push(p[0]); ys.push(p[1]); }
  if (xs.length && (Math.max(...xs) - Math.min(...xs) > SUBMIT_LIMITS.span || Math.max(...ys) - Math.min(...ys) > SUBMIT_LIMITS.span)) {
    return { house: null, problems: [`this website scores homes up to ${SUBMIT_LIMITS.span} m across`] };
  }
  return { house, problems };
}
