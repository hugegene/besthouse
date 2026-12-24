// Flat graphics drawn on top of the 3D picture: titles, captions, the FAIL / BARELY / GOOD
// stamp, the urgency gauge and the score card. All sizes are given for a picture whose
// shorter side is 1080 pixels, and scaled to the real size.
//
// In a vertical picture the words stand above and below the action. In a horizontal picture
// they stand in a dark panel on the left:
//
//   +-----------+--------------------------+
//   | title     |                  compass |
//   | number    |        the action        |
//   | STAMP     |                          |
//   | caption   |                          |
//   +-----------+--------------------------+

import { clamp01, easeOut, easeOutBack, easeInOut, rnd } from './fx.js';

const FONT = '"DejaVu Sans", "Arial Black", "Helvetica Neue", Arial, sans-serif';

export const OUTCOME_COLORS = { FAIL: '#e03131', BARELY: '#f08c00', GOOD: '#2f9e44', ASSUMED: '#adb5bd' };

// Width of the panel in a horizontal picture of 1920 x 1080.
export const PANEL_WIDTH = 640;

export class Hud {
  constructor(ctx, width, height) {
    this.g = ctx;
    this.W = width;
    this.H = height;
    this.s = Math.min(width, height) / 1080;
    this.wide = width > height;
    this.cx = this.wide ? (PANEL_WIDTH / 2) * this.s : width / 2; // the middle of the words
  }

  font(px, weight = 'bold') {
    this.g.font = `${weight} ${Math.round(px * this.s)}px ${FONT}`;
  }

  roundRect(x, y, w, h, r) {
    const g = this.g;
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // Horizontal pictures: the dark panel behind the words. `show` runs 0..1 as it slides in.
  panel(show = 1) {
    if (!this.wide || show <= 0) return;
    const g = this.g, s = this.s, w = PANEL_WIDTH * s, x = -w * (1 - easeOut(clamp01(show)));
    g.save();
    g.fillStyle = 'rgba(31,36,48,0.93)';
    g.fillRect(x, 0, w, this.H);
    g.fillStyle = '#ffd43b';
    g.fillRect(x + w, 0, 8 * s, this.H);
    g.restore();
  }

  // The largest size from `px` down at which `text` fits the panel in at most `most` lines.
  fitLines(text, px, most, width = (PANEL_WIDTH - 70) * this.s) {
    for (; ; px -= 2) {
      const lines = this.wrap(text, px, width);
      if (px <= 24 || (lines.length <= most && lines.every((l) => this.g.measureText(l).width <= width))) return { px, lines };
    }
  }

  // White text with a dark outline, readable over any background.
  outlined(text, x, y, px, { fill = '#ffffff', stroke = '#1f2430', align = 'center', alpha = 1 } = {}) {
    const g = this.g;
    g.save();
    g.globalAlpha = alpha;
    this.font(px);
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = px * this.s * 0.22;
    g.strokeStyle = stroke;
    g.strokeText(text, x, y);
    g.fillStyle = fill;
    g.fillText(text, x, y);
    g.restore();
  }

  // The scenario name in a dark pill near the top. `enter` runs 0..1 as it drops in.
  title(text, enter = 1, sub = '') {
    const g = this.g, s = this.s;
    const e = easeOutBack(clamp01(enter));
    if (this.wide) {
      const x = this.cx - PANEL_WIDTH * s * (1 - e), head = this.fitLines(text, 84, 3), gap = head.px * 1.12 * s;
      this.outlined('BESTHOUSE', this.cx, 62 * s, 34, { fill: '#ffd43b' });
      head.lines.forEach((line, i) => this.outlined(line, x, 160 * s + i * gap, head.px));
      if (sub) {
        const small = this.fitLines(sub, 36, 3), top = 160 * s + head.lines.length * gap + 6 * s;
        small.lines.forEach((line, i) => this.outlined(line, this.cx, top + i * small.px * 1.25 * s, small.px, { fill: '#ced4da', alpha: clamp01(enter * 2 - 0.6) }));
      }
      return;
    }
    const y = (150 - 260 * (1 - e)) * s;
    this.font(64);
    const w = g.measureText(text).width + 110 * s, h = 116 * s;
    g.save();
    g.globalAlpha = clamp01(enter * 3);
    g.fillStyle = '#1f2430';
    this.roundRect(this.W / 2 - w / 2, y - h / 2, w, h, h / 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, this.W / 2, y + 3 * s);
    g.restore();
    if (sub) {
      // shrink a long line until it fits the width of the picture
      let px = 40;
      this.font(px);
      const wide = g.measureText(sub).width;
      if (wide > this.W * 0.9) px = Math.max(26, (px * this.W * 0.9) / wide);
      this.outlined(sub, this.W / 2, y + 108 * s, px, { alpha: clamp01(enter * 2 - 0.6) });
    }
  }

  // Splits text into lines no wider than `maxWidth` pixels at font size `px`. A sentence
  // break is preferred over a break in the middle of a sentence.
  wrap(text, px, maxWidth) {
    const g = this.g;
    this.font(px);
    if (g.measureText(text).width <= maxWidth) return [text];
    const cut = text.indexOf('. ');
    if (cut > 0) {
      const a = text.slice(0, cut + 1), b = text.slice(cut + 2);
      if (g.measureText(a).width <= maxWidth && g.measureText(b).width <= maxWidth) return [a, b];
    }
    const lines = [];
    let line = '';
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > maxWidth) { lines.push(line); line = word; } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  // The sentence under the stamp. Long sentences wrap onto more lines.
  caption(text, alpha = 1, y = 1765) {
    if (alpha <= 0) return;
    if (this.wide) {
      const { px, lines } = this.fitLines(text, 44, 5);
      lines.forEach((line, i) => this.outlined(line, this.cx, 915 * this.s + (i - (lines.length - 1) / 2) * px * 1.25 * this.s, px, { alpha }));
      return;
    }
    const px = 50, gap = 64 * this.s;
    const lines = this.wrap(text, px, this.W * 0.92);
    lines.forEach((line, i) => this.outlined(line, this.W / 2, y * this.s + (i - (lines.length - 1) / 2) * gap, px, { alpha }));
  }

  // The big stamp. `age` is seconds since it landed (negative: not yet).
  stamp(outcome, age, y = 1525) {
    if (age < 0) return;
    const g = this.g, s = this.s;
    if (this.wide) y = 660;
    const land = clamp01(age / 0.16);
    const scale = 1 + 2.4 * (1 - easeOut(land));
    const shake = age < 0.3 ? (1 - age / 0.3) * 9 * s : 0;
    const color = OUTCOME_COLORS[outcome];
    g.save();
    g.translate(this.cx + shake * Math.sin(age * 90), y * s + shake * Math.cos(age * 70));
    g.rotate(-0.14);
    g.scale(scale * (this.wide ? 0.72 : 1), scale * (this.wide ? 0.72 : 1));
    g.globalAlpha = clamp01(age / 0.05);
    this.font(150);
    const w = g.measureText(outcome).width + 120 * s, h = 220 * s;
    g.fillStyle = 'rgba(255,255,255,0.93)';
    this.roundRect(-w / 2, -h / 2, w, h, 34 * s);
    g.fill();
    g.lineWidth = 16 * s;
    g.strokeStyle = color;
    this.roundRect(-w / 2, -h / 2, w, h, 34 * s);
    g.stroke();
    g.lineWidth = 5 * s;
    this.roundRect(-w / 2 + 20 * s, -h / 2 + 20 * s, w - 40 * s, h - 40 * s, 20 * s);
    g.stroke();
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(outcome, 0, 8 * s);
    g.restore();
  }

  // A small bar above a character's head that fills up and turns red. x, y in pixels.
  gauge(x, y, value, label = '') {
    const g = this.g, s = this.s;
    const v = clamp01(value);
    const w = 170 * s, h = 34 * s;
    const jitter = v > 0.8 ? (v - 0.8) * 5 * 7 * s : 0;
    const jx = jitter * Math.sin(value * 400 + x), jy = jitter * Math.cos(value * 330 + y);
    const hue = 120 - 120 * Math.min(1, v * 1.1); // green to red
    g.save();
    g.translate(x + jx, y + jy);
    g.fillStyle = '#1f2430';
    this.roundRect(-w / 2 - 6 * s, -h / 2 - 6 * s, w + 12 * s, h + 12 * s, h / 2 + 6 * s);
    g.fill();
    g.fillStyle = '#f1f3f5';
    this.roundRect(-w / 2, -h / 2, w, h, h / 2);
    g.fill();
    if (v > 0.02) {
      g.fillStyle = `hsl(${hue}, 85%, 48%)`;
      this.roundRect(-w / 2, -h / 2, Math.max(h, w * v), h, h / 2);
      g.fill();
    }
    g.restore();
    if (label) this.outlined(label, x + jx, y + jy - 52 * s, 36);
  }

  // A pill with a live number in it ("3.4 m2"), under the title.
  badge(text, color = '#1f2430', alpha = 1, y = 372) {
    if (alpha <= 0 || this.quiet) return; // quiet: the opening words are using that part of the picture
    const g = this.g, s = this.s;
    if (this.wide) y = 500;
    this.font(this.wide ? this.fitLines(text, 46, 1, (PANEL_WIDTH - 110) * s).px : 50);
    const w = g.measureText(text).width + 70 * s, h = 84 * s;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = color;
    this.roundRect(this.cx - w / 2, y * s - h / 2, w, h, h / 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, this.cx, y * s + 2 * s);
    g.restore();
  }

  // A thermometer standing at the right edge. value runs 0..1; `burst` 0..1 pops the top off.
  thermometer(value, burst = 0, alpha = 1) {
    if (alpha <= 0) return;
    const g = this.g, s = this.s;
    const x = this.W - 115 * s, top = (this.wide ? 300 : 520) * s, bottom = (this.wide ? 860 : 1180) * s, w = 46 * s, bulb = 52 * s;
    const v = clamp01(value);
    const shake = v > 0.85 ? (v - 0.85) * 60 * s * Math.sin(value * 900) : 0;
    const hue = 210 - 210 * Math.min(1, v * 1.15); // blue to red
    g.save();
    g.globalAlpha = alpha;
    g.translate(shake, 0);
    g.fillStyle = '#1f2430';
    this.roundRect(x - w / 2 - 8 * s, top - 8 * s, w + 16 * s, bottom - top + 16 * s, w / 2 + 8 * s);
    g.fill();
    g.beginPath();
    g.arc(x, bottom + bulb * 0.45, bulb + 8 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f1f3f5';
    this.roundRect(x - w / 2, top, w, bottom - top, w / 2);
    g.fill();
    g.fillStyle = `hsl(${hue}, 85%, 52%)`;
    const level = bottom - (bottom - top - w / 2) * v;
    this.roundRect(x - w / 2 + 7 * s, level, w - 14 * s, bottom - level + bulb * 0.4, (w - 14 * s) / 2);
    g.fill();
    g.beginPath();
    g.arc(x, bottom + bulb * 0.45, bulb, 0, Math.PI * 2);
    g.fill();
    if (burst > 0) {
      // the top pops: drops fly out
      for (let i = 0; i < 12; i++) {
        const a = -Math.PI / 2 + (rnd(71, i) - 0.5) * 2.4, d = (60 + 260 * rnd(72, i)) * s * easeOut(burst);
        g.beginPath();
        g.arc(x + Math.cos(a) * d, top + Math.sin(a) * d + 300 * s * burst * burst, (10 + 12 * rnd(73, i)) * s * (1 - burst * 0.5), 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
  }

  // A white flash over the whole picture (a camera flash, or a cut between scenes).
  flash(alpha) {
    if (alpha <= 0) return;
    const g = this.g;
    g.save();
    g.globalAlpha = clamp01(alpha);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, this.W, this.H);
    g.restore();
  }

  // A small compass: which way north and west are in this picture. `north` and `west` are
  // unit directions on the screen (y down). `assumed`: the plan did not say where north is.
  compass(north, west, alpha = 1, assumed = false, x = this.wide ? this.W / this.s - 115 : 120, y = this.wide ? 115 : 540) {
    if (alpha <= 0) return;
    const g = this.g, s = this.s, r = 74 * s;
    g.save();
    g.globalAlpha = alpha;
    g.translate(x * s, y * s);
    g.fillStyle = 'rgba(31,36,48,0.88)';
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    this.font(34);
    for (const [word, d, color] of [['N', north, '#ffffff'], ['W', west, '#ffa94d'], ['S', [-north[0], -north[1]], '#868e96'], ['E', [-west[0], -west[1]], '#868e96']]) {
      g.fillStyle = color;
      g.fillText(word, d[0] * r * 0.7, d[1] * r * 0.7 + 2 * s);
    }
    g.strokeStyle = '#ff6b6b';
    g.lineWidth = 7 * s;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-north[0] * r * 0.32, -north[1] * r * 0.32);
    g.lineTo(north[0] * r * 0.4, north[1] * r * 0.4);
    g.stroke();
    g.restore();
    if (assumed) this.outlined('assumed', x * s, y * s + r + 24 * s, 28, { alpha });
  }

  // The opening words. Over a replayed scene (`overScene`) they stay until the cut.
  intro(u, overScene = false) {
    const g = this.g, s = this.s;
    const a = clamp01(u * 5) * (overScene ? 1 : clamp01((1 - u) * 6));
    if (this.wide) {
      const pop = 0.6 + 0.4 * easeOutBack(clamp01(u * 3.5));
      this.outlined('BESTHOUSE', this.cx, 62 * s, 34, { alpha: a, fill: '#ffd43b' });
      g.save();
      g.translate(this.cx, 540 * s);
      g.scale(pop, pop);
      [['CAN THIS', 96], ['HOME SURVIVE', 72], ['A NORMAL', 96], ['DAY?', 150]].forEach(([line, px], i) => this.outlined(line, 0, [-200, -90, 20, 165][i] * s, px, { alpha: a, fill: i === 3 ? '#ffd43b' : '#ffffff' }));
      g.restore();
      return;
    }
    this.outlined('BESTHOUSE', this.W / 2, 150 * s, 46, { alpha: a, fill: '#ffd43b' });
    const pop = easeOutBack(clamp01(u * 3.5));
    g.save();
    g.translate(this.W / 2, 330 * s);
    g.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop);
    g.translate(-this.W / 2, -330 * s);
    this.outlined('CAN THIS HOME', this.W / 2, 280 * s, 84, { alpha: a });
    this.outlined('SURVIVE A NORMAL DAY?', this.W / 2, 385 * s, 70, { alpha: a });
    g.restore();
  }

  // The closing card: one row per scenario, then the total.
  scoreCard(result, u, note = '') {
    const g = this.g, s = this.s;
    const show = easeInOut(clamp01(u * 5));
    g.save();
    g.globalAlpha = 0.25 * show;
    g.fillStyle = '#10131a';
    g.fillRect(0, 0, this.W, this.H);
    g.restore();

    const rows = result.scenarios;
    const wide = this.wide, tight = wide ? 0.72 : 1; // a horizontal picture has less height: the head and total are set closer
    const rowH = Math.min(150, (wide ? 640 : 936) / rows.length) * s, padTop = 150 * tight * s, totalH = (note ? 310 : 270) * tight * s;
    const w = 900 * s + (wide ? 0 : 60 * s), h = padTop + rows.length * rowH + totalH;
    const x = wide ? 40 * s : (this.W - w) / 2, y = (wide ? (this.H - h) / 2 : this.H - h - 90 * s) + (1 - show) * 700 * s;
    const mid = x + w / 2;
    g.save();
    g.globalAlpha = show;
    g.fillStyle = '#ffffff';
    this.roundRect(x, y, w, h, 46 * s);
    g.fill();
    g.fillStyle = '#1f2430';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    this.font(wide ? 48 : 56);
    g.fillText('BESTHOUSE SCORE', mid, y + 84 * tight * s);

    const step = 0.42 / Math.max(rows.length, 1); // all rows are in by 42% of the card's time
    rows.forEach((row, i) => {
      const ry = y + padTop + i * rowH + rowH / 2;
      const appear = clamp01((u - 0.1 - i * step) * 14);
      g.globalAlpha = show * appear;
      const slide = (1 - easeOut(appear)) * 60 * s;
      g.fillStyle = '#1f2430';
      g.textAlign = 'left';
      // a long name is set smaller, so that it stops short of the points
      let px = Math.min(46, rowH / s * 0.42);
      this.font(px);
      const room = w - 52 * s * 2 - 230 * s - 26 * s - 95 * s;
      const long = g.measureText(row.title).width;
      if (long > room) this.font((px * room) / long);
      g.fillText(row.title, x + 52 * s + slide, ry);
      this.font(Math.min(row.assumed ? 32 : 38, rowH / s * 0.36));
      const label = row.outcome;
      const pw = 230 * s, ph = Math.min(78 * s, rowH * 0.7);
      g.fillStyle = OUTCOME_COLORS[row.outcome];
      this.roundRect(x + w - 52 * s - pw, ry - ph / 2, pw, ph, ph / 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.fillText(label, x + w - 52 * s - pw / 2, ry + 2 * s);
      g.fillStyle = '#868e96';
      g.textAlign = 'right';
      g.fillText(`${row.points}`, x + w - 52 * s - pw - 26 * s, ry + 2 * s);
    });

    const ty = y + padTop + rows.length * rowH;
    const appear = clamp01((u - 0.16 - rows.length * step) * 7);
    g.globalAlpha = show * appear;
    g.fillStyle = '#1f2430';
    g.textAlign = 'center';
    const pop = (0.7 + 0.3 * easeOutBack(appear)) * tight;
    g.save();
    g.translate(mid, ty + 125 * tight * s);
    g.scale(pop, pop);
    this.font(150);
    const totalText = `${result.total}`;
    const tw = g.measureText(totalText).width;
    this.font(64);
    const ofText = ` / ${result.maxTotal}`;
    const ow = g.measureText(ofText).width;
    const left = -(tw + ow) / 2;
    this.font(150);
    g.textAlign = 'left';
    g.fillText(totalText, left, 0);
    this.font(64);
    g.fillStyle = '#868e96';
    g.fillText(ofText, left + tw, 24 * s);
    g.restore();
    if (note) {
      let px = wide ? 28 : 34; // smaller when the address is too long for the card
      do this.font(px, 'normal'); while (g.measureText(note).width > w - 70 * s && --px > 14);
      g.fillStyle = '#868e96';
      g.textAlign = 'center';
      g.fillText(note, mid, ty + 250 * tight * s);
    }
    g.restore();
  }
}
