#!/usr/bin/env node
// The BestHouse benchmark website: the leaderboard, one page per home, the rules, and the
// address the skill sends layouts to. Every score shown here is worked out on this
// server from the layout itself, never taken from the sender.
//
//   node web/server.mjs
//
// Settings (environment variables):
//   PORT                   port to listen on (default 8787)
//   HOST                   address to listen on (default 127.0.0.1; use 0.0.0.0 on a server)
//   BESTHOUSE_STORE        where homes are kept: "file" (default) or "firestore" (Google Firestore, for Cloud Run)
//   BESTHOUSE_DB           with "file": the database file (default web/data/besthouse.db)
//   BESTHOUSE_GCP_PROJECT  with "firestore": the Google Cloud project (on Cloud Run it is found by itself)
//   BESTHOUSE_SITE_URL     the public address of this website, used in links (default http://localhost:PORT)
//   BESTHOUSE_REPO         where the skill is published, as owner/repository, shown on the "Add your home" page
//   BESTHOUSE_TRUST_PROXY  set to 1 when the website sits behind a proxy that sets X-Forwarded-For

import http from 'node:http';
import zlib from 'node:zlib';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { RULES_VERSION, OLDER_RULES } from '../simulation/engine/index.js';
import { openStore, storeFromSettings } from './store.mjs';
import { VIDEO_DEFAULTS, VIDEO_SHAPES } from '../simulation/player/videoSettings.js';
import { makeScorer } from './scorer.mjs';
import { cleanHouse, houseFacts, layoutHash, SUBMIT_LIMITS } from './clean.mjs';
import { parseVideoLink, resolveVideoLink } from './videoLinks.mjs';
import { shareCard } from './card.mjs';
import { captionText } from '../simulation/caption.js';
import { describeScenario } from '../simulation/describe.js';
import { leaderboardPage, housePage, playPage, savePage, rulesPage, joinPage, messagePage } from './views.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = {
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};
const CODE = /^[2-9a-hj-km-np-z]{6}$/;
const CODE_LETTERS = '23456789abcdefghjkmnpqrstuvwxyz';
const MAX_VIDEOS = 5;
const PAGE_SIZE = 50;

class Problem extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

export async function startWebsite({
  port = 0, host = '127.0.0.1', dbFile = ':memory:', store = openStore(dbFile), siteUrl = null, repo = '', trustProxy = false,
  submitsPerHour = 12, changesPerHour = 60, scorer = makeScorer(),
  videoFetch = null, // tests put a stand-in for Facebook here
} = {}) {
  const threeRoot = path.resolve(path.dirname(createRequire(import.meta.url).resolve('three')), '..');
  const library = (name) => path.resolve(here, '../node_modules', name);
  const folders = [
    ['/static/', path.join(here, 'public')],
    // What the visitor's browser needs to draw a replay. simulation/engine, the scoring, is
    // not in this list: browsers have no use for it. Scores are always worked out here.
    ['/simulation/player/', path.resolve(here, '../simulation/player')],
    ['/simulation/sound/', path.resolve(here, '../simulation/sound')],
    ['/skills/besthouse/lib/schema/', path.resolve(here, '../skills/besthouse/lib/schema')],
    ['/skills/besthouse/lib/model/', path.resolve(here, '../skills/besthouse/lib/model')],
    ['/node_modules/three/', threeRoot],
    ['/node_modules/mediabunny/', library('mediabunny')],
    ['/node_modules/@mediabunny/aac-encoder/', library('@mediabunny/aac-encoder')],
  ];
  let site = siteUrl;

  // ---- small helpers
  const hits = new Map(); // who asked how often lately; kept in memory only, never written down
  const allow = (req, what, max) => {
    const forwarded = trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() : '';
    const key = `${what}:${forwarded || req.socket.remoteAddress}`;
    const now = Date.now(), entry = hits.get(key);
    if (!entry || now - entry.since > 3600_000) { hits.set(key, { since: now, n: 1 }); return true; }
    entry.n++;
    return entry.n <= max;
  };
  const sweep = setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (now - v.since > 3600_000) hits.delete(k); }, 600_000);
  sweep.unref();

  const keyHash = (key) => createHash('sha256').update(String(key)).digest('hex');
  const keyMatches = (row, key) => {
    if (typeof key !== 'string' || key.length < 10 || key.length > 100) return false;
    const a = Buffer.from(keyHash(key), 'hex'), b = Buffer.from(row.edit_key_hash, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  };
  const newCode = async () => {
    for (let tries = 0; tries < 20; tries++) {
      const bytes = randomBytes(6);
      const code = [...bytes].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
      if (!(await store.codeExists(code))) return code;
    }
    throw new Problem(503, 'no free code could be found; try again');
  };
  const readJson = (req) => new Promise((resolve, reject) => {
    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) return reject(new Problem(415, 'send JSON (Content-Type: application/json)'));
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size <= SUBMIT_LIMITS.bytes) chunks.push(c);
      else if (size > SUBMIT_LIMITS.bytes * 20) req.destroy(); // far too much: stop listening altogether
      else chunks.length = 0; // too much: read on without keeping it, so the sender gets a proper answer
    });
    req.on('end', () => {
      if (size > SUBMIT_LIMITS.bytes) return reject(new Problem(413, `the request is larger than ${SUBMIT_LIMITS.bytes} bytes`));
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new Problem(400, 'the request is not valid JSON')); }
    });
    req.on('close', () => reject(new Problem(400, 'the request was cut off')));
    req.on('error', reject);
  });
  // What the sender's Claude tells them: the outcome of every scenario in a plain sentence, and
  // words to post with the video. The scoring itself stays here.
  const report = (house, result, code) => ({ ...slim(result), caption: captionText(house, result, `${site}/h/${code}`) });
  const slim = (result) => ({
    total: result.total, maxTotal: result.maxTotal, rulesVersion: result.rulesVersion,
    scenarios: result.scenarios.map((s) => ({ id: s.id, title: s.title, outcome: s.outcome, points: s.points, maxPoints: s.maxPoints, ...(s.assumed ? { assumed: true } : {}), measured: s.measured, says: describeScenario(s) })),
  });

  // ---- after the rules change, every home is scored again from the layout that was kept
  let closing = false;
  const unscorable = new Set(); // homes that no longer pass the checks keep their old score
  const atWork = new Map();
  const rescore = (code, house) => {
    if (!atWork.has(code)) {
      atWork.set(code, (async () => {
        const { errors, result } = await scorer.score(house);
        if (errors.length) { unscorable.add(code); console.error(`${code} no longer passes the checks: ${errors[0]}`); } else await store.saveScore(code, result);
      })().finally(() => atWork.delete(code)));
    }
    return atWork.get(code);
  };
  const waiting = async () => (await store.outdated(RULES_VERSION, OLDER_RULES)).filter((h) => !unscorable.has(h.code));
  let round = null;
  const rescoreAll = () => {
    round ??= (async () => {
      let done = 0;
      for (const h of await waiting()) {
        if (closing) break;
        try { await rescore(h.code, h.house); done++; } catch (err) {
          if (err.code === 'TOO_SLOW') unscorable.add(h.code);
          else if (err.code === 'BUSY') await new Promise((r) => { setTimeout(r, 2000); });
          console.error(`${h.code} could not be scored again: ${err.message}`);
        }
      }
      if (done) console.log(`${done} homes scored again under rules ${RULES_VERSION}`);
    })().finally(() => { round = null; });
    return round;
  };
  // One home with its score. Somebody asking for a home that still waits for its turn gets it scored now.
  const homeWithScore = async (code) => {
    const row = await store.getHouse(code, RULES_VERSION);
    if (!row || row.result || row.hidden || unscorable.has(code) || (row.rules_version && !OLDER_RULES.includes(row.rules_version))) return row;
    try { await rescore(code, row.house); } catch (err) { throw err.code === 'BUSY' ? new Problem(503, 'this home is being scored again under new rules; try again in a minute') : err; }
    return store.getHouse(code, RULES_VERSION);
  };
  // A home that visitors may see: it exists, was not taken down, and has a score under the current rules.
  const visible = async (code) => {
    if (!CODE.test(code)) return null;
    const row = await homeWithScore(code);
    return row && !row.hidden && row.result ? row : null;
  };

  const send = (req, res, status, type, body, headers = {}) => {
    let data = typeof body === 'string' ? Buffer.from(body) : body;
    const extra = {};
    if (data.length > 1024 && /text|javascript|json|svg/.test(type) && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
      data = zlib.gzipSync(data);
      extra['Content-Encoding'] = 'gzip';
      extra.Vary = 'Accept-Encoding';
    }
    res.writeHead(status, { 'Content-Type': type, 'Content-Length': data.length, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', ...extra, ...headers });
    res.end(req.method === 'HEAD' ? undefined : data);
  };
  const json = (req, res, status, value, headers = {}) => send(req, res, status, TYPES['.json'], JSON.stringify(value), { 'Cache-Control': 'no-store', ...headers });
  const html = (req, res, status, page, nonce, headers = {}) => send(req, res, status, TYPES['.html'], page, {
    'Cache-Control': 'no-cache',
    'Content-Security-Policy': [
      "default-src 'self'", `script-src 'self' 'nonce-${nonce}'`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
      "frame-src 'self' https://www.youtube-nocookie.com https://www.facebook.com", "frame-ancestors 'self'", "base-uri 'none'", "form-action 'self'", "object-src 'none'",
    ].join('; '),
    ...headers,
  });

  const files = new Map(); // small cache of files already read, with their gzip form
  const sendFile = (req, res, file) => {
    const stat = statSync(file);
    let entry = files.get(file);
    if (!entry || entry.mtime !== stat.mtimeMs) {
      const raw = readFileSync(file);
      const type = TYPES[path.extname(file)] || 'application/octet-stream';
      entry = { mtime: stat.mtimeMs, raw, type, gz: /text|javascript|json|svg/.test(type) && raw.length > 1024 ? zlib.gzipSync(raw) : null, etag: `W/"${createHash('sha256').update(raw).digest('hex').slice(0, 20)}"` };
      files.set(file, entry);
    }
    // Our own code is asked about on every visit (a short "not changed" when it is the same), so that
    // the files of two versions never mix. The libraries change rarely and are kept for an hour.
    const caching = { 'Cache-Control': file.includes(`${path.sep}node_modules${path.sep}`) ? 'public, max-age=3600' : 'no-cache', ETag: entry.etag };
    if (req.headers['if-none-match'] === entry.etag) { res.writeHead(304, caching); return res.end(); }
    const gz = entry.gz && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
    const data = gz ? entry.gz : entry.raw;
    res.writeHead(200, { 'Content-Type': entry.type, 'Content-Length': data.length, ...caching, 'X-Content-Type-Options': 'nosniff', ...(gz ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}) });
    res.end(req.method === 'HEAD' ? undefined : data);
  };

  const cards = new Map(); // share pictures already drawn

  // ---- the routes
  async function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    const p = decodeURIComponent(url.pathname);
    const nonce = randomBytes(16).toString('base64');
    const get = req.method === 'GET' || req.method === 'HEAD';
    let m;

    if (get) {
      for (const [prefix, folder] of folders) {
        if (!p.startsWith(prefix)) continue;
        const file = path.normalize(path.join(folder, p.slice(prefix.length)));
        if (!file.startsWith(folder + path.sep) || !TYPES[path.extname(file)] || !existsSync(file) || !statSync(file).isFile()) throw new Problem(404, 'not found');
        return sendFile(req, res, file);
      }
      if (p === '/') {
        const filters = {
          order: url.searchParams.get('order') === 'worst' ? 'worst' : 'best',
          bedrooms: ['0', '1', '2', '3', '4+'].includes(url.searchParams.get('bedrooms')) ? url.searchParams.get('bedrooms') : '',
          kind: ['flat', 'house'].includes(url.searchParams.get('kind')) ? url.searchParams.get('kind') : '',
          origin: ['real', 'concept'].includes(url.searchParams.get('origin')) ? url.searchParams.get('origin') : '',
          page: Math.max(1, Math.min(10_000, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1)),
        };
        const board = await store.leaderboard({ rulesVersion: RULES_VERSION, ...filters, worstFirst: filters.order === 'worst', limit: PAGE_SIZE, offset: (filters.page - 1) * PAGE_SIZE });
        return html(req, res, 200, leaderboardPage({ ...board, counts: await store.counts(RULES_VERSION), filters, page: filters.page, pageSize: PAGE_SIZE, site, nonce }), nonce);
      }
      if (p === '/rules') return html(req, res, 200, rulesPage({ site, nonce }), nonce);
      if (p === '/join') return html(req, res, 200, joinPage({ site, nonce, repo }), nonce);
      if (p === '/healthz' || p === '/health') return json(req, res, 200, { ok: true, rulesVersion: RULES_VERSION });
      if (p === '/favicon.ico') return sendFile(req, res, path.join(here, 'public', 'icon.svg'));
      if (p === '/robots.txt') return send(req, res, 200, TYPES['.txt'], 'User-agent: *\nDisallow: /api/\nDisallow: /play/\nDisallow: /save/\n');

      if ((m = /^\/h\/([^/]+)$/.exec(p))) {
        const row = await visible(m[1]);
        if (!row) return html(req, res, 404, messagePage({ site, nonce, title: 'No such home', text: 'This home is not on BestHouse. It may have been removed by the person who added it.' }), nonce);
        return html(req, res, 200, housePage({ row, rank: await store.rankOf(row.code, RULES_VERSION), videos: await store.listVideos(row.code), site, nonce }), nonce);
      }
      if ((m = /^\/h\/([^/]+)\/card\.png$/.exec(p))) {
        const row = await visible(m[1]);
        if (!row) throw new Problem(404, 'not found');
        const key = `${row.code}:${row.result.rulesVersion}:${row.result.total}`;
        if (!cards.has(key)) {
          if (cards.size > 300) cards.delete(cards.keys().next().value);
          cards.set(key, shareCard(row.house, row.result));
        }
        return send(req, res, 200, TYPES['.png'], cards.get(key), { 'Cache-Control': 'public, max-age=86400' });
      }
      if ((m = /^\/play\/([^/]+)$/.exec(p))) {
        if (!(await visible(m[1]))) throw new Problem(404, 'not found');
        return html(req, res, 200, playPage({ code: m[1], nonce }), nonce);
      }
      if ((m = /^\/save\/([^/]+)$/.exec(p))) {
        const row = await visible(m[1]);
        if (!row) throw new Problem(404, 'not found');
        return html(req, res, 200, savePage({ row, site, nonce }), nonce, {
          // The visitor's browser makes the video file: it needs to run the sound encoder (WebAssembly in a worker) and to show the finished file.
          'Content-Security-Policy': ["default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval' blob:`, "worker-src 'self' blob:", "media-src 'self' blob:", "connect-src 'self' blob: data:", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "frame-ancestors 'self'", "base-uri 'none'", "form-action 'self'", "object-src 'none'"].join('; '),
        });
      }
      if ((m = /^\/api\/play\/([^/]+)$/.exec(p))) {
        const row = await visible(m[1]);
        if (!row) throw new Problem(404, 'no such home');
        // The live replay is horizontal, drawn smaller than a video file; a video to save comes in the shape asked for
        // and ends with the address of the home's page.
        const shape = Object.hasOwn(VIDEO_SHAPES, url.searchParams.get('shape') || '') ? VIDEO_SHAPES[url.searchParams.get('shape')] : null;
        const live = url.searchParams.get('shape') === 'large' ? [1920, 1080] : [1280, 720];
        return json(req, res, 200, {
          house: row.house, result: row.result,
          video: { ...VIDEO_DEFAULTS, width: (shape || live)[0], height: (shape || live)[1], note: shape ? `${site.replace(/^https?:\/\//, '')}/h/${row.code}` : `rules ${row.result.rulesVersion}` },
        }, { 'Cache-Control': 'no-cache' });
      }
      if ((m = /^\/api\/houses\/([^/]+)\/house\.json$/.exec(p))) {
        const row = await visible(m[1]);
        if (!row) throw new Problem(404, 'no such home');
        return send(req, res, 200, TYPES['.json'], JSON.stringify(row.house, null, 1), { 'Content-Disposition': `attachment; filename="besthouse-${row.code}.json"` });
      }
      if ((m = /^\/api\/houses\/([^/]+)$/.exec(p))) {
        const row = await visible(m[1]);
        if (!row) throw new Problem(404, 'no such home');
        return json(req, res, 200, {
          code: row.code, url: `${site}/h/${row.code}`, name: row.name, kind: row.kind, origin: row.origin, bedrooms: row.bedrooms, area: row.area,
          listed: !!row.listed, rank: await store.rankOf(row.code, RULES_VERSION), videos: (await store.listVideos(row.code)).map((v) => v.url), ...slim(row.result),
        });
      }
      if (p === '/api/leaderboard') {
        const board = await store.leaderboard({ rulesVersion: RULES_VERSION, limit: 100 });
        return json(req, res, 200, { rulesVersion: RULES_VERSION, homes: board.total, top: board.rows.map((r) => ({ place: r.place, code: r.code, url: `${site}/h/${r.code}`, name: r.name, total: r.total, assumed: r.result.scenarios.filter((s) => s.assumed).length, bedrooms: r.bedrooms, kind: r.kind, origin: r.origin })) });
      }
      if (p.startsWith('/api/')) throw new Problem(404, 'not found');
      return html(req, res, 404, messagePage({ site, nonce, title: 'Page not found', text: 'There is nothing at this address.' }), nonce);
    }

    // ---- after an update: works for up to 20 seconds and says how many homes are still waiting.
    // It only ever does what the website would do by itself, so anybody may ask.
    if (req.method === 'POST' && p === '/api/rescore') {
      if (!allow(req, 'rescore', 600)) throw new Problem(429, 'asked too often; try again later');
      let timer;
      await Promise.race([rescoreAll(), new Promise((r) => { timer = setTimeout(r, 20_000); })]);
      clearTimeout(timer);
      return json(req, res, 200, { rulesVersion: RULES_VERSION, left: (await waiting()).length, leftOut: unscorable.size });
    }

    // ---- a new home
    if (req.method === 'POST' && p === '/api/houses') {
      if (!allow(req, 'submit', submitsPerHour)) throw new Problem(429, 'too many homes sent from this address in the last hour; try again later');
      const body = await readJson(req);
      const { house, problems } = cleanHouse(body?.house);
      if (!house) throw new Problem(400, 'the house description was not accepted', { errors: problems });
      const kind = ['flat', 'house'].includes(body.kind) ? body.kind : house.storey >= 2 ? 'flat' : 'house';
      const origin = body.origin === 'concept' ? 'concept' : 'real';
      const listed = body.listed !== false; // a scored home is on the leaderboard unless the sender says otherwise

      const hash = layoutHash(house);
      const existing = await store.findByHash(hash);
      if (existing) {
        const row = await homeWithScore(existing);
        if (row.hidden) throw new Problem(403, 'this layout was taken down from the website');
        return json(req, res, 200, { duplicate: true, message: 'this exact layout is already on BestHouse', code: row.code, url: `${site}/h/${row.code}`, listed: !!row.listed, rank: await store.rankOf(row.code, RULES_VERSION), ...(row.result ? report(row.house, row.result, row.code) : {}) });
      }

      let scored;
      try {
        scored = await scorer.score(house);
      } catch (err) {
        if (err.code === 'BUSY') throw new Problem(503, 'the website is busy scoring other homes; try again in a minute');
        if (err.code === 'TOO_SLOW') throw new Problem(422, 'this home took too long to score; it may be too large or too intricate');
        throw err;
      }
      if (scored.errors.length) throw new Problem(422, 'the house did not pass the checks', { errors: scored.errors, warnings: scored.warnings });

      const code = await newCode();
      const editKey = randomBytes(24).toString('base64url');
      const added = await store.addHouse({ code, layoutHash: hash, house, kind, origin, listed, editKeyHash: keyHash(editKey), ...houseFacts(house) }, scored.result);
      if (!(added)) throw new Problem(409, 'this layout was added a moment ago; ask again to get its address');
      // The home is stored and its key can never be shown again, so from here nothing may stop the answer.
      const rank = await Promise.resolve().then(() => store.rankOf(code, RULES_VERSION)).catch((err) => { console.error(err); return null; });
      return json(req, res, 201, { duplicate: false, code, url: `${site}/h/${code}`, editKey, listed, rank, warnings: scored.warnings, ...report(house, scored.result, code) });
    }

    // ---- changes by the person who added the home (they hold its key)
    if ((m = /^\/api\/houses\/([^/]+)(\/videos|\/listing)?$/.exec(p)) && ['POST', 'DELETE'].includes(req.method)) {
      if (!allow(req, 'change', changesPerHour)) throw new Problem(429, 'too many changes from this address in the last hour; try again later');
      const body = await readJson(req);
      const row = CODE.test(m[1]) ? await store.getHouse(m[1], RULES_VERSION) : null;
      if (!row) throw new Problem(404, 'no such home');
      if (!keyMatches(row, body?.editKey)) throw new Problem(403, 'the key does not match this home');
      const part = m[2] || '';

      if (part === '' && req.method === 'DELETE') {
        await store.deleteHouse(row.code);
        return json(req, res, 200, { removed: true, code: row.code });
      }
      if (part === '/listing' && req.method === 'POST') {
        await store.setListed(row.code, body.listed === true);
        return json(req, res, 200, { code: row.code, listed: body.listed === true, rank: await store.rankOf(row.code, RULES_VERSION) });
      }
      if (part === '/videos') {
        const link = await resolveVideoLink(body.url, videoFetch ? { fetcher: videoFetch } : {});
        if (!link) throw new Problem(400, 'this is not the address of a video on YouTube, Facebook, X, TikTok or Instagram');
        const short = parseVideoLink(body.url).url === link.url ? null : parseVideoLink(body.url).url; // it may have been stored before Facebook answered
        if (req.method === 'DELETE') return json(req, res, 200, { code: row.code, removed: (await store.removeVideo(row.code, link.url)) > 0 || (short !== null && (await store.removeVideo(row.code, short)) > 0), videos: (await store.listVideos(row.code)).map((v) => v.url) });
        const have = await store.listVideos(row.code);
        if (!have.some((v) => v.url === link.url) && have.length >= MAX_VIDEOS) throw new Problem(409, `a home can have at most ${MAX_VIDEOS} videos; remove one first`);
        if (short !== null) await store.removeVideo(row.code, short); // the same video, now with its full address
        await store.addVideo(row.code, link);
        return json(req, res, 200, { code: row.code, url: `${site}/h/${row.code}`, videos: (await store.listVideos(row.code)).map((v) => v.url), ...(link.short ? { note: 'Facebook did not say which video this short address leads to, so the page shows a button instead of a player. Send the full address (facebook.com/reel/<number>) to get the player.' } : {}) });
      }
      throw new Problem(405, 'this cannot be done here');
    }
    throw new Problem(get ? 404 : 405, 'this cannot be done here');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      const status = err instanceof Problem ? err.status : 500;
      if (status === 500) console.error(err);
      if (res.headersSent) return res.end();
      const text = status === 500 ? 'something went wrong on the website' : err.message;
      if (String(req.url).startsWith('/api/') || req.method !== 'GET') return json(req, res, status, { error: text, ...(err.extra || {}) });
      const nonce = randomBytes(16).toString('base64');
      return html(req, res, status, messagePage({ site, nonce, title: status === 404 ? 'Page not found' : 'Something went wrong', text }), nonce);
    });
  });
  server.requestTimeout = 60_000;
  server.headersTimeout = 20_000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  const actual = server.address().port;
  if (!site) site = `http://localhost:${actual}`;
  site = site.replace(/\/+$/, '');
  rescoreAll().catch((err) => console.error(err)); // does nothing when the rules have not changed
  return {
    server, store, port: actual, origin: `http://127.0.0.1:${actual}`, site,
    close: () => new Promise((resolve) => { closing = true; clearInterval(sweep); server.close(async () => { await round?.catch(() => {}); await store.close(); resolve(); }); server.closeAllConnections?.(); }),
  };
}

// Started directly: node web/server.mjs
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8787);
  const site = await startWebsite({
    port,
    host: process.env.HOST || '127.0.0.1',
    store: await storeFromSettings(process.env, path.join(here, 'data', 'besthouse.db')),
    siteUrl: process.env.BESTHOUSE_SITE_URL || null,
    repo: process.env.BESTHOUSE_REPO || '',
    trustProxy: process.env.BESTHOUSE_TRUST_PROXY === '1',
  });
  console.log(`BestHouse website: ${site.site}  (listening on ${process.env.HOST || '127.0.0.1'}:${site.port}, rules ${RULES_VERSION})`);
  const stop = () => site.close().then(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
