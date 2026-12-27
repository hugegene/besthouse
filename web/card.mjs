// Draws the picture that shows when a home's page is shared on Facebook, YouTube or in a
// chat: the floor plan, the score in big blocky digits and one coloured dot per criterion,
// in the jieeo brand colours on white.
// It is drawn dot by dot here, with no drawing library and no fonts, and saved as a PNG.

import zlib from 'node:zlib';

const FLOOR = {
  bedroom: [205, 216, 246], bathroom: [189, 234, 228], kitchen: [251, 226, 160], living: [236, 217, 184], dining: [236, 217, 184],
  corridor: [228, 225, 218], study: [220, 208, 238], store: [216, 216, 216], yard: [207, 227, 196], balcony: [207, 227, 196],
  utility: [216, 216, 216], entry: [228, 225, 218],
};
const OUTCOME = { GOOD: [47, 158, 68], BARELY: [240, 140, 0], FAIL: [224, 49, 49] };
// The jieeo brand colours, and its purple-tinted shades for text, borders and panels.
const PURPLE = [76, 21, 125], CYAN = [37, 185, 219], YELLOW = [252, 195, 22], WHITE = [255, 255, 255];
const INK = [42, 26, 61], SOFT = [91, 75, 110], TINT = [246, 242, 251], LINE = [230, 221, 241], ASSUMED = [203, 191, 221];
const CLOUD = [216, 242, 249]; // a lighter cyan
const HIGHLIGHT = [253, 219, 109]; // yellow at 60 % strength over white

// Letters and digits on a grid 5 dots wide and 7 dots tall.
const GLYPHS = {
  0: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], 3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['01110', '10001', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '10001', '01110'],
  '/': ['00001', '00001', '00010', '00100', '01000', '10000', '10000'], ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'], E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'], O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
};

function canvas(width, height, color) {
  const data = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) data.set(color, i * 3);
  const rect = (x, y, w, h, c) => {
    const x0 = Math.max(0, Math.round(x)), x1 = Math.min(width, Math.round(x + w)), y0 = Math.max(0, Math.round(y)), y1 = Math.min(height, Math.round(y + h));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) data.set(c, (j * width + i) * 3);
  };
  const polygon = (pts, c) => {
    let minY = Infinity, maxY = -Infinity;
    for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
    for (let j = Math.max(0, Math.floor(minY)); j <= Math.min(height - 1, Math.ceil(maxY)); j++) {
      const y = j + 0.5, xs = [];
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k], b = pts[(k + 1) % pts.length];
        if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let i = Math.max(0, Math.round(xs[k])); i < Math.min(width, Math.round(xs[k + 1])); i++) data.set(c, (j * width + i) * 3);
      }
    }
  };
  const circle = (cx, cy, r, c) => {
    for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(height - 1, Math.ceil(cy + r)); j++) {
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(width - 1, Math.ceil(cx + r)); i++) {
        if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cy) ** 2 <= r * r) data.set(c, (j * width + i) * 3);
      }
    }
  };
  const line = (a, b, thick, c) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = (-dy / len) * thick / 2, ny = (dx / len) * thick / 2;
    polygon([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]], c);
    circle(a[0], a[1], thick / 2, c);
    circle(b[0], b[1], thick / 2, c);
  };
  const roundRect = (x, y, w, h, r, c) => {
    rect(x + r, y, w - 2 * r, h, c);
    rect(x, y + r, w, h - 2 * r, c);
    for (const [cx, cy] of [[x + r, y + r], [x + w - r, y + r], [x + r, y + h - r], [x + w - r, y + h - r]]) circle(cx, cy, r, c);
  };
  const text = (s, x, y, dot, c) => {
    let at = x;
    for (const ch of String(s)) {
      const g = GLYPHS[ch] || GLYPHS[' '];
      g.forEach((row, j) => [...row].forEach((bit, i) => { if (bit === '1') rect(at + i * dot, y + j * dot, dot, dot, c); }));
      at += 6 * dot;
    }
    return at - dot;
  };
  const textWidth = (s, dot) => String(s).length * 6 * dot - dot;
  return { width, height, data, rect, polygon, circle, line, roundRect, text, textWidth };
}

// Halves the picture, averaging each 2 by 2 block, which smooths the edges.
function halve(big) {
  const w = big.width / 2, h = big.height / 2, out = new Uint8Array(w * h * 3);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      for (let c = 0; c < 3; c++) {
        const at = (y, x) => big.data[(y * big.width + x) * 3 + c];
        out[(j * w + i) * 3 + c] = (at(j * 2, i * 2) + at(j * 2, i * 2 + 1) + at(j * 2 + 1, i * 2) + at(j * 2 + 1, i * 2 + 1) + 2) >> 2;
      }
    }
  }
  return { width: w, height: h, data: out };
}

function toPng({ width, height, data }) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let j = 0; j < height; j++) Buffer.from(data.buffer, j * width * 3, width * 3).copy(raw, j * (width * 3 + 1) + 1);
  const chunk = (type, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
    return Buffer.concat([head, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits per colour
  header[9] = 2; // red, green, blue
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export function shareCard(house, result) {
  const S = 2, W = 1200 * S, H = 630 * S;
  const g = canvas(W, H, WHITE);
  // clouds, in a lighter cyan
  for (const [x, y, r] of [[150, 570, 90], [260, 600, 70], [60, 610, 60], [1085, 615, 60], [1160, 600, 80], [640, 620, 50], [720, 640, 70]]) g.circle(x * S, y * S, r * S, CLOUD);
  // the brand's stripe across the top: purple, cyan, yellow
  [PURPLE, CYAN, YELLOW].forEach((c, i) => g.rect((i * W) / 3, 0, W / 3 + 1, 14 * S, c));

  // the plan, on a tinted panel at the left
  const card = { x: 50 * S, y: 50 * S, w: 560 * S, h: 530 * S };
  g.roundRect(card.x - 2 * S, card.y - 2 * S, card.w + 4 * S, card.h + 4 * S, 30 * S, LINE);
  g.roundRect(card.x, card.y, card.w, card.h, 28 * S, TINT);
  const rooms = house.levels[0].rooms;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of rooms) for (const [x, y] of r.outline) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const pad = 40 * S, k = Math.min((card.w - 2 * pad) / Math.max(maxX - minX, 1), (card.h - 2 * pad) / Math.max(maxY - minY, 1));
  const ox = card.x + (card.w - (maxX - minX) * k) / 2, oy = card.y + (card.h - (maxY - minY) * k) / 2;
  const at = ([x, y]) => [ox + (x - minX) * k, oy + (maxY - y) * k];
  for (const r of rooms) g.polygon(r.outline.map(at), FLOOR[r.type] || [221, 221, 221]);
  for (const r of rooms) r.outline.forEach((p, i) => g.line(at(p), at(r.outline[(i + 1) % r.outline.length]), 5 * S, INK));

  // the score, at the right
  const right = 660 * S, rightW = 490 * S;
  const centred = (s, y, dot, c) => g.text(s, right + (rightW - g.textWidth(s, dot)) / 2, y, dot, c);
  const nameWidth = g.textWidth('BESTHOUSE', 7 * S);
  g.rect(right + (rightW - nameWidth) / 2 - 10 * S, 100 * S, nameWidth + 20 * S, 26 * S, HIGHLIGHT); // the highlighter mark
  centred('BESTHOUSE', 70 * S, 7 * S, PURPLE);
  centred(String(result.total), 170 * S, 26 * S, PURPLE);
  centred(`/ ${result.maxTotal}`, 380 * S, 9 * S, SOFT);
  const n = result.scenarios.length, gap = Math.min(50 * S, (rightW - 36 * S) / (n - 1)), r0 = Math.min(18 * S, gap * 0.42), x0 = right + (rightW - (n - 1) * gap) / 2;
  result.scenarios.forEach((s, i) => g.circle(x0 + i * gap, 520 * S, r0, OUTCOME[s.outcome] || ASSUMED));
  return toPng(halve(g));
}
