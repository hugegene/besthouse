// Draws a house.json file as a labelled top-down plan (an SVG picture): rooms, walls, doors,
// windows, furniture, a north arrow and a one-meter grid with coordinates. The skill shows
// this picture to the person so they can confirm the layout was read correctly.

import { levelWalls, wallSpans, airconLedge, levelBounds, mainLevel, fixtureFootprint, fixtureAxes, polygonArea, planDirection } from './geometry.js';

const FLOOR = {
  bedroom: '#cdd8f6', bathroom: '#bdeae4', kitchen: '#fbe2a0', living: '#ecd9b8', dining: '#ecd9b8', corridor: '#e4e1da',
  study: '#dcd0ee', store: '#d8d8d8', yard: '#cfe3c4', balcony: '#cfe3c4', utility: '#d8d8d8', entry: '#e4e1da',
};
const NAMES = {
  aircon_outdoor_unit: 'air-con unit', washing_machine: 'washer', drying_rack: 'drying rack', kitchen_sink: 'kitchen sink', sink: 'basin',
  dining_table: 'table', cooker_hood: 'hood', refrigerator: 'fridge',
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r1 = (v) => Math.round(v * 10) / 10;

function centroid(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    const f = x0 * y1 - x1 * y0;
    a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-9) return poly[0];
  return [cx / (3 * a), cy / (3 * a)];
}

export function planSvg(house, { width = 1500 } = {}) {
  const level = mainLevel(house);
  const info = levelWalls(level);
  const b = levelBounds(level);
  const pad = 1.6; // meters of space around the plan, for outdoor units and labels
  const minX = Math.floor(b.minX - pad), maxX = Math.ceil(b.maxX + pad), minY = Math.floor(b.minY - pad), maxY = Math.ceil(b.maxY + pad);
  const k = width / (maxX - minX); // pixels per meter
  const head = 96; // room above the plan for the title and two lines of notes
  const height = Math.round((maxY - minY) * k) + head;
  const X = (x) => r1((x - minX) * k), Y = (y) => r1((maxY - y) * k + head);
  const pts = (list) => list.map((p) => `${X(p[0])},${Y(p[1])}`).join(' ');
  const out = [];
  const text = (x, y, s, size = 15, extra = '') => out.push(`<text x="${X(x)}" y="${Y(y)}" font-size="${size}" text-anchor="middle" dominant-baseline="middle" ${extra}>${esc(s)}</text>`);

  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="DejaVu Sans, Arial, sans-serif">`);
  out.push(`<rect width="${width}" height="${height}" fill="#ffffff"/>`);
  out.push(`<text x="20" y="30" font-size="24" font-weight="bold">${esc(house.name || 'House')}</text>`);
  const north = house.north ?? null;
  const compass = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const upIs = north === null ? 'north is not set' : `up the page is ${compass[Math.round((((north % 360) + 360) % 360) / 45) % 8]} (north = ${north}${house.northAssumed ? ', assumed: the side with the most window faces north' : ''})`;
  out.push(`<text x="20" y="56" font-size="16" fill="#555">storey ${house.storey ?? 1} · ${upIs}</text>`);
  out.push(`<text x="20" y="78" font-size="14" fill="#777">grid squares are 1 m · numbers are meters · the short tick on furniture marks its front</text>`);

  // one-meter grid with coordinates
  for (let x = minX; x <= maxX; x++) {
    out.push(`<line x1="${X(x)}" y1="${Y(minY)}" x2="${X(x)}" y2="${Y(maxY)}" stroke="${x === 0 ? '#9aa' : '#e3e6ea'}" stroke-width="1"/>`);
    if (x < maxX) out.push(`<text x="${X(x)}" y="${Y(minY) - 6}" font-size="12" fill="#889" text-anchor="middle">${x}</text>`);
  }
  for (let y = minY; y <= maxY; y++) {
    out.push(`<line x1="${X(minX)}" y1="${Y(y)}" x2="${X(maxX)}" y2="${Y(y)}" stroke="${y === 0 ? '#9aa' : '#e3e6ea'}" stroke-width="1"/>`);
    if (y > minY) out.push(`<text x="${X(minX) + 6}" y="${Y(y) + 4}" font-size="12" fill="#889">${y}</text>`);
  }

  // rooms
  for (const room of level.rooms) out.push(`<polygon points="${pts(room.outline)}" fill="${FLOOR[room.type] || '#dddddd'}" stroke="none"/>`);

  // furniture
  for (const fx of level.fixtures || []) {
    const foot = fixtureFootprint(fx);
    const { front } = fixtureAxes(fx);
    const outside = fx.type === 'aircon_outdoor_unit';
    out.push(`<polygon points="${pts(foot)}" fill="${outside ? '#ffe3e3' : '#ffffff'}" fill-opacity="0.85" stroke="${outside ? '#e03131' : '#6b7280'}" stroke-width="1.5"/>`);
    if (fx.type === 'bed') {
      // the pillow end (the back of the footprint)
      const strip = [foot[0], foot[1], [foot[1][0] + front[0] * 0.35, foot[1][1] + front[1] * 0.35], [foot[0][0] + front[0] * 0.35, foot[0][1] + front[1] * 0.35]];
      out.push(`<polygon points="${pts(strip)}" fill="#d1d5db" stroke="#6b7280" stroke-width="1"/>`);
    }
    // a tick sticking out of the front side
    const mid = [(foot[2][0] + foot[3][0]) / 2, (foot[2][1] + foot[3][1]) / 2];
    out.push(`<line x1="${X(mid[0])}" y1="${Y(mid[1])}" x2="${X(mid[0] + front[0] * 0.15)}" y2="${Y(mid[1] + front[1] * 0.15)}" stroke="#6b7280" stroke-width="3"/>`);
    text(fx.at[0], fx.at[1], NAMES[fx.type] || fx.type.replace(/_/g, ' '), 12, 'fill="#374151"');
  }

  // walls
  const spans = wallSpans(level, info);
  info.walls.forEach((w, k) => {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1, at = (m) => [w.a[0] + ((w.b[0] - w.a[0]) * m) / len, w.a[1] + ((w.b[1] - w.a[1]) * m) / len];
    for (const sp of spans[k]) {
      const p = at(sp.from), q = at(sp.to);
      out.push(`<line x1="${X(p[0])}" y1="${Y(p[1])}" x2="${X(q[0])}" y2="${Y(q[1])}" stroke="${sp.low ? '#8a94a3' : '#1f2430'}" stroke-width="${sp.low ? 4 : 6}" stroke-linecap="square"/>`);
      if (sp.low && sp.to - sp.from > 1) text((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 'half-height wall', 11, 'fill="#5b6675"');
    }
  });
  // air-conditioner ledges
  for (const fx of level.fixtures || []) {
    const ledge = fx.type === 'aircon_outdoor_unit' ? airconLedge(level, info, fx) : null;
    if (!ledge) continue;
    out.push(`<polygon points="${ledge.outline.map((p) => `${X(p[0])},${Y(p[1])}`).join(' ')}" fill="none" stroke="#5b6675" stroke-width="3" stroke-dasharray="${ledge.railing ? '2 3' : '10 6'}"/>`);
    const low = Math.min(...ledge.outline.map((p) => p[1])), mx = ledge.outline.reduce((m, p) => m + p[0], 0) / ledge.outline.length;
    text(mx, low - 0.2, ledge.railing ? 'ledge with railing' : 'ledge, no railing', 12, 'fill="#5b6675"');
  }

  // windows
  for (const w of info.windows) {
    out.push(`<line x1="${X(w.a[0])}" y1="${Y(w.a[1])}" x2="${X(w.b[0])}" y2="${Y(w.b[1])}" stroke="#1c7ed6" stroke-width="8"/>`);
    text(w.at[0] + w.outward[0] * 0.38, w.at[1] + w.outward[1] * 0.38, `window ${w.width} m`, 12, 'fill="#1c7ed6"');
  }

  // doors
  for (const d of info.doors) {
    const entrance = d.id === house.entrance;
    const color = entrance ? '#e03131' : d.kind === 'opening' ? '#9ca3af' : '#b45309';
    out.push(`<line x1="${X(d.a[0])}" y1="${Y(d.a[1])}" x2="${X(d.b[0])}" y2="${Y(d.b[1])}" stroke="${color}" stroke-width="${d.kind === 'opening' ? 3 : 5}" ${d.kind === 'opening' ? 'stroke-dasharray="6 5"' : ''}/>`);
    text(d.at[0] + d.normal[0] * 0.28, d.at[1] + d.normal[1] * 0.28, `${d.id} ${d.width} m`, 11, `fill="${color}"`);
    if (entrance) {
      // an arrow pointing in through the front door, from the outside
      const inside = level.rooms.find((r) => d.between.includes(r.id));
      const c = inside ? centroid(inside.outline) : d.at;
      const s = (c[0] - d.at[0]) * d.normal[0] + (c[1] - d.at[1]) * d.normal[1] >= 0 ? 1 : -1;
      const from = [d.at[0] - d.normal[0] * s * 1.1, d.at[1] - d.normal[1] * s * 1.1], to = [d.at[0] - d.normal[0] * s * 0.45, d.at[1] - d.normal[1] * s * 0.45];
      out.push(`<line x1="${X(from[0])}" y1="${Y(from[1])}" x2="${X(to[0])}" y2="${Y(to[1])}" stroke="#e03131" stroke-width="4" marker-end="url(#arrow)"/>`);
      text(from[0] - d.normal[0] * s * 0.25, from[1] - d.normal[1] * s * 0.25, 'FRONT DOOR', 13, 'fill="#e03131" font-weight="bold"');
    }
  }

  // room names
  for (const room of level.rooms) {
    const c = centroid(room.outline);
    text(c[0], c[1] + 0.16, room.id, 17, 'font-weight="bold" fill="#111827" stroke="#ffffff" stroke-width="4" paint-order="stroke"');
    text(c[0], c[1] - 0.16, `${room.type} · ${r1(Math.abs(polygonArea(room.outline)))} m²`, 12, 'fill="#374151" stroke="#ffffff" stroke-width="3" paint-order="stroke"');
  }

  // north arrow, top right
  if (typeof house.north === 'number') {
    const n = planDirection(house, 0);
    const cx = width - 70, cy = 60, len = 34;
    out.push(`<circle cx="${cx}" cy="${cy}" r="${len + 10}" fill="#ffffff" stroke="#9aa" stroke-width="1"/>`);
    out.push(`<line x1="${r1(cx - n[0] * len)}" y1="${r1(cy + n[1] * len)}" x2="${r1(cx + n[0] * len)}" y2="${r1(cy - n[1] * len)}" stroke="#111827" stroke-width="4" marker-end="url(#arrowDark)"/>`);
    out.push(`<text x="${r1(cx + n[0] * (len - 14) + 14)}" y="${r1(cy - n[1] * (len - 14) + 5)}" font-size="16" font-weight="bold">N</text>`);
    if (house.northAssumed) out.push(`<text x="${cx - len - 18}" y="${cy + 5}" font-size="13" fill="#555" text-anchor="end">assumed</text>`);
  }

  out.push('<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="5" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#e03131"/></marker>' +
    '<marker id="arrowDark" markerWidth="8" markerHeight="8" refX="5" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#111827"/></marker></defs>');
  out.push('</svg>');
  return out.join('\n');
}
