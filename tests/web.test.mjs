// Tests for the benchmark website: sending homes, the leaderboard, a home's page, video
// links, removal, and the limits that keep the website safe.
// Run with: npm test

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreHouse, RULES_VERSION } from '../simulation/engine/index.js';
import { startWebsite as start } from '../web/server.mjs';
import { openFirestore } from '../web/store.firestore.mjs';
import { makeScorer } from '../web/scorer.mjs';
import { parseVideoLink, resolveVideoLink, embedAddress } from '../web/videoLinks.mjs';
import { layoutHash } from '../web/clean.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const good = () => load('skills/besthouse/examples/flat-good.json');
const barely = () => load('skills/besthouse/examples/flat-barely.json');
const fail = () => load('skills/besthouse/examples/flat-fail.json');
const unit = () => load('tests/houses/three-room-flat.json');

// A stand-in for Facebook: it knows where one short address leads.
const facebook = async (address) => (address === 'https://www.facebook.com/share/r/1AbCdEfGh/'
  ? new Response(null, { status: 302, headers: { location: 'https://www.facebook.com/reel/1234567890123/?rdid=x' } })
  : new Response('page', { status: 200 }));

// The same tests run on both kinds of storage: a database file by default, or Google's
// Firestore emulator when FIRESTORE_EMULATOR_HOST names one. They never touch a real project.
let shelf = 0;
const startWebsite = (options) => start(process.env.FIRESTORE_EMULATOR_HOST
  ? { ...options, store: openFirestore({ projectId: 'demo-besthouse', prefix: `t${process.pid}x${Date.now()}x${shelf++}_` }) }
  : options);

let site;
before(async () => { site = await startWebsite({ submitsPerHour: 1000, changesPerHour: 1000, videoFetch: facebook }); });
after(async () => { await site.close(); });

const call = async (method, where, body, headers = { 'Content-Type': 'application/json' }) => {
  const answer = await fetch(site.origin + where, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await answer.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* a page, not JSON */ }
  return { status: answer.status, data, text, headers: answer.headers };
};
const page = async (where) => {
  const answer = await fetch(site.origin + where);
  return { status: answer.status, text: await answer.text(), headers: answer.headers };
};

test('a home is scored again by the website, gets a page, and the same layout is not added twice', async () => {
  const house = good();
  const sent = await call('POST', '/api/houses', { house, listed: true, origin: 'concept' });
  assert.equal(sent.status, 201);
  assert.equal(sent.data.total, scoreHouse(house).total, 'the website works out the same score as this computer');
  assert.equal(sent.data.rulesVersion, RULES_VERSION);
  assert.match(sent.data.code, /^[2-9a-hj-km-np-z]{6}$/);
  assert.ok(sent.data.editKey.length >= 30);
  assert.deepEqual(sent.data.rank, { rank: 1, of: 1 });
  assert.equal(sent.data.scenarios.length, 14);

  const home = await page(`/h/${sent.data.code}`);
  assert.equal(home.status, 200);
  assert.ok(home.text.includes(`<b>${sent.data.total}</b>`));
  assert.ok(home.text.includes('Demo flat'));
  assert.ok(home.text.includes(`/play/${sent.data.code}`), 'the page holds the live replay');
  assert.match(home.headers.get('content-security-policy'), /script-src 'self' 'nonce-/);

  // the same layout again, renamed, moved 3 m and with its parts in another order
  const again = good();
  again.name = 'Something else entirely';
  const level = again.levels[0];
  for (const r of level.rooms) r.outline = r.outline.map(([x, y]) => [x + 3, y + 3]).reverse();
  for (const list of [level.doors, level.windows, level.fixtures]) { for (const item of list) item.at = [item.at[0] + 3, item.at[1] + 3]; list.reverse(); }
  assert.equal(layoutHash(again), layoutHash(house));
  const twice = await call('POST', '/api/houses', { house: again, listed: true });
  assert.equal(twice.status, 200);
  assert.equal(twice.data.duplicate, true);
  assert.equal(twice.data.code, sent.data.code);
  assert.equal(twice.data.editKey, undefined, 'the key is given out only once');

  // the picture for sharing is a PNG of 1200 x 630
  const card = await fetch(`${site.origin}/h/${sent.data.code}/card.png`);
  const bytes = Buffer.from(await card.arrayBuffer());
  assert.equal(card.headers.get('content-type'), 'image/png');
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  assert.equal(bytes.readUInt32BE(16), 1200);
  assert.equal(bytes.readUInt32BE(20), 630);

  // what the live replay loads
  const play = await call('GET', `/api/play/${sent.data.code}`, undefined, {});
  assert.equal(play.data.result.total, sent.data.total);
  assert.ok(play.data.result.scenarios.slice(0, 10).every((s) => s.cues), 'with the animation instructions');
  assert.ok(play.data.result.scenarios.slice(10).every((s) => s.assumed && !s.cues), 'a floor plan has no animations for the criteria that need a 3D model');
  assert.ok(play.data.video.width > play.data.video.height, 'the live replay is horizontal');
  assert.equal((await call('GET', `/api/play/${sent.data.code}?shape=large`, undefined, {})).data.video.width, 1920);
  assert.equal((await page(`/play/${sent.data.code}`)).status, 200);

  // a browser that kept files of an older version must not mix them with a new page
  const style = /href="(\/static\/site\.css\?v=[0-9a-f]{10})"/.exec(home.text)[1];
  const first = await fetch(`${site.origin}${style}`);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-cache');
  assert.equal((await fetch(`${site.origin}${style}`, { headers: { 'If-None-Match': first.headers.get('etag') } })).status, 304);

  // what the sender is told, and what the save page loads
  assert.ok(sent.data.scenarios.every((s) => s.says.length > 10), 'every outcome in a sentence');
  assert.ok(sent.data.caption.includes(sent.data.url));
  assert.ok(home.text.includes(`/save/${sent.data.code}`) && home.text.includes('facebook.com/sharer') && home.text.includes('x.com/intent/post'));
  const wide = (await call('GET', `/api/play/${sent.data.code}?shape=horizontal`, undefined, {})).data.video;
  assert.deepEqual([wide.width, wide.height, wide.note.endsWith(`/h/${sent.data.code}`)], [1920, 1080, true]);
  assert.equal((await call('GET', `/api/play/${sent.data.code}?shape=constructor`, undefined, {})).data.video.width, 1280);
  const save = await page(`/save/${sent.data.code}`);
  assert.equal(save.status, 200);
  assert.match(save.headers.get('content-security-policy'), /wasm-unsafe-eval/);
  assert.equal((await page('/save/zzzzzz')).status, 404);
});

test('homes that are not realistic, not understood or too big are refused', async () => {
  const narrow = good();
  narrow.levels[0].doors[1].width = 0.3;
  const refused = await call('POST', '/api/houses', { house: narrow, listed: true });
  assert.equal(refused.status, 422);
  assert.ok(refused.data.errors.length >= 1);

  assert.equal((await call('POST', '/api/houses', { house: { schema: 'something' } })).status, 400);
  assert.equal((await call('POST', '/api/houses', '{not json')).status, 400);
  assert.equal((await call('POST', '/api/houses', 'house=1', { 'Content-Type': 'application/x-www-form-urlencoded' })).status, 415);
  assert.equal((await call('POST', '/api/houses', { house: good(), padding: 'x'.repeat(120_000) })).status, 413);

  const huge = good();
  for (const r of huge.levels[0].rooms) r.outline = r.outline.map(([x, y]) => [x * 4, y * 4]);
  const tooBig = await call('POST', '/api/houses', { house: huge });
  assert.equal(tooBig.status, 400);
  assert.match(tooBig.data.errors[0], /up to 30 m across/);
});

test('only the layout is kept, and a name cannot carry code into a page', async () => {
  const house = barely();
  house.name = '<script>alert(1)</script> "Flat" & <b>co</b>';
  house.ownerEmail = 'someone@example.org';
  house.levels[0].rooms[0].secret = 'kept nowhere';
  house.levels[0].fixtures[0].note = '<img src=x onerror=alert(1)>';
  const sent = await call('POST', '/api/houses', { house, listed: true });
  assert.equal(sent.status, 201);
  const stored = await call('GET', `/api/houses/${sent.data.code}/house.json`, undefined, {});
  assert.ok(!stored.text.includes('someone@example.org'));
  assert.ok(!stored.text.includes('kept nowhere'));
  assert.ok(!stored.text.includes('onerror'));
  for (const where of [`/h/${sent.data.code}`, '/']) {
    const html = (await page(where)).text;
    assert.ok(!/<script>alert/.test(html), where);
    assert.ok(!html.includes('<b>co</b>'), where);
    assert.ok(html.includes('&quot;Flat&quot; &amp;'), where);
  }
});

test('the leaderboard ranks listed homes, filters them, and leaves unlisted homes out', async () => {
  const hidden = await call('POST', '/api/houses', { house: fail(), listed: false });
  assert.equal(hidden.status, 201);
  assert.equal(hidden.data.rank, null);
  const flat = await call('POST', '/api/houses', { house: unit(), listed: true, kind: 'flat' });
  assert.equal(flat.status, 201);

  const board = await call('GET', '/api/leaderboard', undefined, {});
  const totals = board.data.top.map((h) => h.total);
  assert.deepEqual(totals, totals.slice().sort((a, b) => b - a), 'best first');
  assert.ok(!board.data.top.some((h) => h.code === hidden.data.code), 'an unlisted home is not on the board');
  assert.equal((await page(`/h/${hidden.data.code}`)).status, 200, 'but its own page works');

  const front = (await page('/')).text;
  assert.ok(front.includes(`/h/${flat.data.code}`));
  assert.ok(!front.includes(`/h/${hidden.data.code}`));
  const worst = (await page('/?order=worst')).text;
  assert.ok(worst.indexOf('Three-room flat') > 0);
  const concepts = (await page('/?origin=concept')).text;
  assert.ok(concepts.includes('Demo flat: everything in the right place') && !concepts.includes('Three-room flat'));
  assert.ok((await page('/?bedrooms=4%2B')).text.includes('No homes here yet'));

  // the sender can put it on the board later, but nobody else can
  assert.equal((await call('POST', `/api/houses/${hidden.data.code}/listing`, { editKey: 'not-the-right-key-at-all', listed: true })).status, 403);
  const listed = await call('POST', `/api/houses/${hidden.data.code}/listing`, { editKey: hidden.data.editKey, listed: true });
  assert.equal(listed.status, 200);
  assert.ok(listed.data.rank.rank >= 1);
  assert.ok((await page('/')).text.includes(`/h/${hidden.data.code}`));
});

test('video links: only the sender, only real video addresses, and removal of the home', async () => {
  const house = unit();
  house.levels[0].fixtures.find((f) => f.type === 'sofa').at = [3.2, 3.0]; // a slightly different layout
  const sent = await call('POST', '/api/houses', { house, listed: true });
  assert.equal(sent.status, 201);
  const where = `/api/houses/${sent.data.code}/videos`;
  assert.equal((await call('POST', where, { editKey: 'wrong-key-wrong-key', url: 'https://youtu.be/dQw4w9WgXcQ' })).status, 403);
  assert.equal((await call('POST', where, { editKey: sent.data.editKey, url: 'https://example.org/video.mp4' })).status, 400);
  assert.equal((await call('POST', where, { editKey: sent.data.editKey, url: 'javascript:alert(1)' })).status, 400);
  const linked = await call('POST', where, { editKey: sent.data.editKey, url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share' });
  assert.deepEqual(linked.data.videos, ['https://www.youtube.com/watch?v=dQw4w9WgXcQ']);
  await call('POST', where, { editKey: sent.data.editKey, url: 'https://www.tiktok.com/@someone/video/7300000000000000000' });
  const html = (await page(`/h/${sent.data.code}`)).text;
  assert.ok(html.includes('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'));
  assert.ok(html.includes('Watch on TikTok'));
  for (const id of ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3']) await call('POST', where, { editKey: sent.data.editKey, url: `https://youtu.be/${id}` });
  assert.equal((await call('POST', where, { editKey: sent.data.editKey, url: 'https://youtu.be/aaaaaaaaaa4' })).status, 409, 'at most five');

  assert.equal((await call('DELETE', `/api/houses/${sent.data.code}`, { editKey: 'wrong-key-wrong-key' })).status, 403);
  assert.equal((await call('DELETE', `/api/houses/${sent.data.code}`, { editKey: sent.data.editKey })).status, 200);
  assert.equal((await page(`/h/${sent.data.code}`)).status, 404);
  assert.equal((await call('GET', `/api/houses/${sent.data.code}`, undefined, {})).status, 404);
});

test('video addresses are recognised and rewritten into one plain form', () => {
  assert.equal(parseVideoLink('https://youtu.be/dQw4w9WgXcQ?t=3').url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(parseVideoLink('https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=x').videoId, 'dQw4w9WgXcQ');
  assert.equal(parseVideoLink('https://www.facebook.com/reel/1234567890123').platform, 'facebook');
  assert.equal(parseVideoLink('https://twitter.com/someone/status/1234567890123?s=20').url, 'https://x.com/someone/status/1234567890123');
  assert.equal(parseVideoLink('https://www.instagram.com/reel/Cabc_123-x/').url, 'https://www.instagram.com/reel/Cabc_123-x/');
  for (const bad of ['', 'not a link', 'ftp://youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=<script>', 'https://youtu.be/', null, 42]) {
    assert.equal(parseVideoLink(bad), null, String(bad));
  }
});

test('pages and files: the rules, how to join, missing pages, and no reading outside the served folders', async () => {
  const rules = await page('/rules');
  assert.equal(rules.status, 200);
  for (const word of ['Toilet dash', 'Laundry trek', 'up to 5.5 m', RULES_VERSION]) assert.ok(rules.text.includes(word), word);
  assert.ok((await page('/join')).text.includes('Only the layout'));
  assert.equal((await page('/h/zzzzzz')).status, 404);
  assert.equal((await page('/nothing-here')).status, 404);
  assert.equal((await page('/static/site.css')).status, 200);
  assert.equal((await page('/simulation/player/main.js')).status, 200);
  assert.equal((await page('/node_modules/three/build/three.module.js')).status, 200);
  for (const sneaky of ['/static/..%2Fserver.mjs', '/static/%2e%2e/store.mjs', '/simulation/engine/index.js', '/simulation/player/..%2Fengine/index.js', '/lib/engine/index.js', '/simulation/caption.js', '/simulation/player/..%2F..%2Fpackage.json', '/node_modules/three/..%2Fplaywright-core/package.json', '/static/']) {
    assert.equal((await page(sneaky)).status, 404, sneaky);
  }
  assert.equal((await call('GET', '/healthz', undefined, {})).data.ok, true);
});

test('too many homes from one address in an hour are turned away, and slow scoring is cut off', async () => {
  const strict = await startWebsite({ submitsPerHour: 2 });
  const slow = await startWebsite({ scorer: makeScorer({ timeoutMs: 1 }) });
  try {
    const send = (where, house) => fetch(`${where.origin}/api/houses`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ house }) });
    assert.equal((await send(strict, good())).status, 201);
    assert.equal((await send(strict, barely())).status, 201);
    assert.equal((await send(strict, fail())).status, 429);
    assert.equal((await send(slow, good())).status, 422);
  } finally {
    await strict.close();
    await slow.close();
  }
});

test('the skill sends a home, links a video and removes the home again', async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'besthouse-submit-'));
  const houseFile = path.join(folder, 'my-flat.json');
  copyFileSync(path.join(root, 'skills/besthouse/examples/flat-barely.json'), houseFile);
  const house = JSON.parse(readFileSync(houseFile, 'utf8'));
  house.name = 'Sent by the skill';
  house.levels[0].fixtures.find((f) => f.type === 'sofa').at[0] += 0.1; // not the layout sent in an earlier test
  writeFileSync(houseFile, JSON.stringify(house));
  // The script runs as its own program while this one keeps the website answering.
  const start = (args) => new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(root, 'skills/besthouse/scripts/submit.mjs'), houseFile, ...args], { env: { ...process.env, BESTHOUSE_SITE: '' } });
    let stdout = '', stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
  const run = (...args) => start(['--site', site.origin, ...args]);

  const sent = await run();
  assert.equal(sent.status, 0, sent.stderr);
  assert.match(sent.stdout, /page {4}http:\/\/localhost:\d+\/h\/[a-z0-9]{6}/);
  assert.match(sent.stdout, /place {3}\d+ of \d+ on the leaderboard/);
  const record = JSON.parse(readFileSync(path.join(folder, 'my-flat-submission.json'), 'utf8'));
  assert.ok(record.editKey && record.code);
  const caption = readFileSync(path.join(folder, 'my-flat-caption.txt'), 'utf8');
  assert.ok(caption.includes(`Can your home beat it? ${record.url}`));
  assert.equal((await page(`/h/${record.code}`)).status, 200);

  // a changed layout becomes a new home, and the key of the earlier one is not lost
  house.levels[0].fixtures.find((f) => f.type === 'sofa').at[0] += 0.1;
  writeFileSync(houseFile, JSON.stringify(house));
  assert.equal((await run()).status, 0);
  const first = record.code;
  Object.assign(record, JSON.parse(readFileSync(path.join(folder, 'my-flat-submission.json'), 'utf8')));
  assert.notEqual(record.code, first);
  assert.equal(record.earlier[0].code, first);

  const linked = await run('--video', 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(linked.status, 0, linked.stderr);
  assert.ok((await page(`/h/${record.code}`)).text.includes('youtube-nocookie.com/embed/dQw4w9WgXcQ'));

  const removed = await run('--remove');
  assert.equal(removed.status, 0, removed.stderr);
  assert.equal((await page(`/h/${first}`)).status, 404, 'the earlier layout is gone too');
  assert.equal((await page(`/h/${record.code}`)).status, 404);
  assert.ok(!existsSync(path.join(folder, 'my-flat-submission.json')));

  // with no website address there is nowhere to send to, and nothing is sent
  const nowhere = await start(['--site', 'none']); // never without --site here: site.json names the real website
  assert.equal(nowhere.status, 2);
  assert.match(nowhere.stderr, /No website address is set/);
});

test('a long leaderboard is split into pages of 50, in order, with places that carry on', async () => {
  const big = await startWebsite({});
  try {
    const house = good();
    const result = scoreHouse(house);
    for (let i = 0; i < 120; i++) {
      const code = String(i).padStart(6, '0').replace(/\d/g, (d) => 'abcdefghjk'[d]); // six letters, never the same twice
await big.store.addHouse({ code, layoutHash: `hash-${i}`, house: { ...house, name: `Home number ${i}` }, kind: 'flat', origin: 'real', listed: true, editKeyHash: 'x', bedrooms: i % 4, area: 60 + i }, { ...result, total: 100 + i * 7 });
    }
    const first = await (await fetch(`${big.origin}/`)).text();
    const second = await (await fetch(`${big.origin}/?page=2`)).text();
    const third = await (await fetch(`${big.origin}/?page=3`)).text();
    const rows = (html) => (html.match(/class="row"/g) || []).length;
    assert.deepEqual([rows(first), rows(second), rows(third)], [50, 50, 20]);
    assert.ok(first.includes('Home number 119') && !first.includes('Home number 69<'), 'the best 50 on the first page');
    assert.ok(second.includes('Home number 69') && second.includes('>51<'), 'the second page starts at place 51');
    assert.ok(third.includes('Home number 0') && third.includes('>120<'));
    assert.ok(first.includes('page=2') && second.includes('page=3'));
    assert.equal(rows(await (await fetch(`${big.origin}/?page=99`)).text()), 0);
    const worst = await (await fetch(`${big.origin}/?order=worst&bedrooms=2`)).text();
    assert.equal(rows(worst), 30);
    assert.ok(worst.indexOf('Home number 2<') < worst.indexOf('Home number 6<'), 'worst first');
  } finally {
    await big.close();
  }
});

test('Facebook videos: Share addresses are followed to the video, and only to Facebook', async () => {
  const share = 'https://www.facebook.com/share/r/1AbCdEfGh/?mibextid=abc';
  const found = await resolveVideoLink(share, { fetcher: facebook });
  assert.equal(found.url, 'https://www.facebook.com/reel/1234567890123');
  assert.match(embedAddress({ platform: 'facebook', video_id: found.videoId }), /^https:\/\/www\.facebook\.com\/plugins\/video\.php\?href=https%3A/);
  // a full address needs no question to Facebook
  const never = () => { throw new Error('must not be called'); };
  assert.equal((await resolveVideoLink('https://www.facebook.com/somepage/videos/a-title/1234567890123/', { fetcher: never })).videoId, '1234567890123');
  // by way of the login page
  const login = async () => new Response(null, { status: 302, headers: { location: 'https://www.facebook.com/login/?next=https%3A%2F%2Fwww.facebook.com%2Freel%2F9876543210%2F' } });
  assert.equal((await resolveVideoLink(share, { fetcher: login })).videoId, '9876543210');
  // never to another website, and a failure keeps the short address as a plain link
  const asked = [];
  const elsewhere = async (address) => { asked.push(address); return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/secret' } }); };
  const kept = await resolveVideoLink(share, { fetcher: elsewhere });
  assert.deepEqual(asked, ['https://www.facebook.com/share/r/1AbCdEfGh/']);
  assert.equal(kept.url, 'https://www.facebook.com/share/r/1AbCdEfGh/');
  assert.equal(embedAddress({ platform: 'facebook', video_id: kept.videoId }), null);
  assert.equal((await resolveVideoLink(share, { fetcher: async () => { throw new Error('offline'); } })).url, kept.url);
  const slow = (_, { signal }) => new Promise((_ok, no) => { signal.addEventListener('abort', () => no(new Error('too slow'))); });
  const keepAwake = setTimeout(() => {}, 2000);
  assert.equal((await resolveVideoLink(share, { fetcher: slow, timeoutMs: 50 })).url, kept.url);
  clearTimeout(keepAwake);
});

test('a Facebook video plays on the page of the home', async () => {
  const house = good();
  house.storey = 9; // a home of its own
  const sent = await call('POST', '/api/houses', { house, kind: 'flat', origin: 'concept', listed: false });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  const where = `/api/houses/${sent.data.code}/videos`, editKey = sent.data.editKey;
  const linked = await call('POST', where, { editKey, url: 'https://www.facebook.com/share/r/1AbCdEfGh/' });
  assert.deepEqual(linked.data.videos, ['https://www.facebook.com/reel/1234567890123']);
  assert.equal(linked.data.note, undefined);
  const answer = await fetch(`${site.origin}/h/${sent.data.code}`);
  assert.match(answer.headers.get('content-security-policy'), /frame-src [^;]*https:\/\/www\.facebook\.com/);
  assert.ok((await answer.text()).includes('src="https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Freel%2F1234567890123&amp;show_text=false"'));
  // an address Facebook says nothing about becomes a button, with a note to the sender
  const unknown = await call('POST', where, { editKey, url: 'https://www.facebook.com/share/v/1Unknown99/' });
  assert.match(unknown.data.note, /button instead of a player/);
  assert.equal(unknown.data.videos.length, 2);
  // the short address also removes the video
  const removed = await call('DELETE', where, { editKey, url: 'https://www.facebook.com/share/r/1AbCdEfGh/' });
  assert.equal(removed.data.removed, true);
  assert.equal(removed.data.videos.length, 1);
});

test('the sender gets the key even when the rank cannot be worked out just then', async () => {
  const shaky = await startWebsite({});
  shaky.store.rankOf = async () => { throw new Error('test: the database is not ready'); };
  const quiet = console.error;
  console.error = () => {};
  try {
    const answer = await fetch(`${shaky.origin}/api/houses`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ house: good(), listed: true }) });
    const data = await answer.json();
    assert.equal(answer.status, 201);
    assert.ok(data.editKey.length >= 30);
    assert.equal(data.rank, null);
  } finally {
    console.error = quiet;
    await shaky.close();
  }
});

test('a home is on the leaderboard unless the sender says otherwise', async () => {
  const house = good();
  house.storey = 11; // a home of its own
  const sent = await call('POST', '/api/houses', { house });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  assert.equal(sent.data.listed, true);
  assert.ok(sent.data.rank.rank >= 1);
});

test('after a change of rules homes are scored again by themselves, from the layout that was kept', async () => {
  const own = await startWebsite({ submitsPerHour: 1000 });
  try {
    const post = async (where, body = {}) => (await fetch(own.origin + where, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
    const old = { rulesVersion: 'season-0-draft-4', total: 600, maxTotal: 1000, scenarios: [] };
    const add = (code, house) => own.store.addHouse({ code, layoutHash: code, house, kind: 'flat', origin: 'real', listed: true, editKeyHash: 'x', bedrooms: 2, area: 60 }, old);
    await add('aaaaaa', good());
    await add('bbbbbb', fail());
    const broken = good();
    broken.levels[0].doors = [];
    await add('cccccc', broken);
    // a visitor who comes first does not have to wait for the others
    const seen = await fetch(`${own.origin}/h/aaaaaa`);
    assert.equal(seen.status, 200);
    assert.ok((await seen.text()).includes(`<b>${scoreHouse(good()).total}</b>`));
    assert.deepEqual(await post('/api/rescore'), { rulesVersion: RULES_VERSION, left: 0, leftOut: 1 });
    const board = await (await fetch(`${own.origin}/api/leaderboard`)).json();
    assert.deepEqual(board.top.map((h) => [h.code, h.total]), [['aaaaaa', scoreHouse(good()).total], ['bbbbbb', scoreHouse(fail()).total]]);
    assert.equal(await own.store.scoreOf('aaaaaa', 'season-0-draft-4'), 600, 'the old total is kept');
  } finally {
    await own.close();
  }
});

test('floor plans and 3D models share one leaderboard, and assumed points are shown as such', async () => {
  const house = good();
  house.storey = 13; // a home of its own
  const plain = await call('POST', '/api/houses', { house });
  assert.equal(plain.data.scenarios.filter((s) => s.assumed).length, 4);
  assert.match((await page(`/h/${plain.data.code}`)).text, /4 of 14 criteria assumed/);
  const { id: room, outline: [at] } = house.levels[0].rooms.find((r) => r.type === 'living');
  house.cleaning = { source: '3d-model', dust: 6, surfaces: Array.from({ length: 12 }, () => ({ room, at, height: 0.7, area: 0.5 })), legs: Array.from({ length: 9 }, () => ({ room, at, size: 0.05 })) };
  house.cabinets = Array.from({ length: 14 }, (_, i) => ({ room, at: [at[0] + 0.6 * i, at[1]], size: [0.6, 0.6], bottom: 0, top: 0.9 }));
  const sent = await call('POST', '/api/houses', { house });
  assert.equal(sent.status, 201, 'the same layout with counts is a new entry');
  assert.ok(sent.data.total > plain.data.total);
  assert.equal(sent.data.maxTotal, 1000);
  assert.match(sent.data.scenarios[11].says, /9 legs/);
  assert.match(sent.data.scenarios[12].says, /of the home's volume is storage: 14 cabinets/);
  assert.match(sent.data.scenarios[13].says, /hand-washed socks/);
  assert.doesNotMatch((await page(`/h/${sent.data.code}`)).text, /criteria assumed/);
  const { top } = (await call('GET', '/api/leaderboard', undefined, {})).data;
  const row = (code) => top.findIndex((h) => h.code === code);
  assert.ok(row(sent.data.code) >= 0 && row(sent.data.code) < row(plain.data.code));
  assert.equal(top[row(plain.data.code)].assumed, 4);
});

test('the skill holds no scoring and no animation', () => {
  const files = readdirSync(path.join(root, 'skills'), { recursive: true }).map(String).filter((f) => !f.includes('node_modules') && /\.(m?js|html)$/.test(f));
  assert.ok(files.length > 10);
  for (const f of files) {
    assert.ok(!/engine|player|sound/.test(f), f);
    assert.ok(!/simulation\/|scoreHouse|tools\//.test(readFileSync(path.join(root, 'skills', f), 'utf8')), f);
  }
});
