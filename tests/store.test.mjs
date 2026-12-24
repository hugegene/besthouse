// Tests that both kinds of storage (a file, and Google Firestore) answer in the same way.
// The Firestore half runs only when FIRESTORE_EMULATOR_HOST names Google's emulator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, storeFromSettings } from '../web/store.mjs';
import { openFirestore } from '../web/store.firestore.mjs';

const RULES = 'rules-1';
const result = (total, rulesVersion = RULES) => ({ rulesVersion, total, maxTotal: 1000, scenarios: [] });
const home = (n, extra = {}) => ({
  code: `home${n}`, layoutHash: `hash${n}`, house: { name: `Home ${n}`, levels: [{ rooms: [{ outline: [[0, 0], [1, 0], [1, 1]] }] }] },
  kind: 'flat', origin: 'real', listed: true, editKeyHash: 'abc', bedrooms: 2, area: 50, ...extra,
});
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const kinds = [
  ['file', () => openStore(':memory:'), false],
  ['firestore', () => openFirestore({ projectId: 'demo-besthouse', prefix: `s${process.pid}x${Date.now()}_` }), !emulator && 'the Firestore emulator is not running'],
];

for (const [kind, open, skip] of kinds) {
  test(`${kind}: homes, ranks, filters, videos, taking down and deleting`, { skip }, async () => {
    const store = open();
    const wait = () => new Promise((r) => { setTimeout(r, 3); }); // earlier homes come first among equals
    try {
      const totals = [500, 700, 700, 300, 900];
      for (const [n, total] of totals.entries()) {
        assert.equal(await store.addHouse(home(n, { bedrooms: n, kind: n === 3 ? 'house' : 'flat', listed: n !== 4 }), result(total)), true);
        await wait();
      }
      assert.equal(await store.addHouse(home(9, { layoutHash: 'hash0' }), result(1)), false, 'the same layout is refused');
      assert.equal(await store.getHouse('home9', RULES), null, 'and leaves nothing behind');
      assert.equal(await store.findByHash('hash1'), 'home1');
      assert.equal(await store.findByHash('nothing'), null);
      assert.equal(await store.codeExists('home1'), true);
      assert.equal(await store.codeExists('home8'), false);

      const board = async (o = {}) => { const b = await store.leaderboard({ rulesVersion: RULES, ...o }); return [b.total, b.rows.map((r) => r.code).join(' ')]; };
      assert.deepEqual(await board(), [4, 'home1 home2 home0 home3']);
      assert.deepEqual(await board({ worstFirst: true }), [4, 'home3 home0 home1 home2']);
      assert.deepEqual(await board({ limit: 2, offset: 1 }), [4, 'home2 home0']);
      assert.deepEqual(await board({ offset: 50 }), [4, '']);
      assert.deepEqual(await board({ kind: 'house' }), [1, 'home3']);
      assert.deepEqual(await board({ bedrooms: '1' }), [1, 'home1']);
      assert.deepEqual(await board({ bedrooms: '4+' }), [0, '']);
      assert.deepEqual(await board({ origin: 'real', kind: 'flat', bedrooms: '2', worstFirst: true }), [1, 'home2']);
      assert.deepEqual({ ...(await store.counts(RULES)) }, { homes: 4, average: 550 });
      assert.deepEqual(await store.rankOf('home2', RULES), { rank: 2 + 0, of: 4 });
      assert.deepEqual(await store.rankOf('home3', RULES), { rank: 4, of: 4 });
      assert.equal(await store.rankOf('home4', RULES), null, 'an unlisted home has no place');

      await store.setListed('home4', true);
      assert.deepEqual(await board({ bedrooms: '4+' }), [1, 'home4']);
      assert.deepEqual(await store.rankOf('home4', RULES), { rank: 1, of: 5 });
      await store.setHidden('home4', true);
      assert.equal((await store.getHouse('home4', RULES)).hidden, 1);
      assert.deepEqual((await board())[0], 4);

      const video = (id) => ({ platform: 'youtube', videoId: id, url: `https://www.youtube.com/watch?v=${id}` });
      await Promise.all([store.addVideo('home1', video('aaaaaa')), store.addVideo('home1', video('bbbbbb'))]);
      await store.addVideo('home1', video('aaaaaa'));
      assert.deepEqual((await store.listVideos('home1')).map((v) => v.video_id).sort(), ['aaaaaa', 'bbbbbb']);
      assert.equal((await store.leaderboard({ rulesVersion: RULES, limit: 1 })).rows[0].videos, 2);
      assert.equal(await store.removeVideo('home1', video('aaaaaa').url), 1);
      assert.equal(await store.removeVideo('home1', video('aaaaaa').url), 0);

      // new rules: the home has no score until it is scored again, and the old total is kept
      assert.equal((await store.getHouse('home0', 'rules-2')).result, null);
      await store.saveScore('home0', result(650, 'rules-2'));
      assert.equal((await store.getHouse('home0', 'rules-2')).result.total, 650);
      assert.equal(await store.scoreOf('home0', 'rules-2'), 650);
      assert.equal(await store.scoreOf('home0', RULES), 500);

      assert.equal((await store.allHouses()).length, 5);
      assert.equal(await store.deleteHouse('home1'), 1);
      assert.equal(await store.deleteHouse('home1'), 0);
      assert.equal(await store.getHouse('home1', RULES), null);
      assert.equal(await store.addHouse(home(7, { layoutHash: 'hash1' }), result(10)), true, 'a deleted layout may come back');
    } finally {
      await store.close();
    }
  });
}

for (const [kind, open, skip] of kinds) {
  test(`${kind}: homes with a score under older rules are found`, { skip }, async () => {
    const store = open();
    try {
      for (const n of [1, 2, 3]) await store.addHouse(home(n), result(100 * n));
      assert.equal((await store.outdated(RULES, ['rules-0'])).length, 0);
      const waiting = async () => (await store.outdated('rules-2', ['rules-0', RULES])).map((h) => h.code).sort().join(' ');
      assert.equal(await waiting(), 'home1 home2 home3');
      await store.saveScore('home2', result(1, 'rules-2'));
      assert.equal(await waiting(), 'home1 home3');
    } finally {
      await store.close();
    }
  });
}

test('firestore: two servers sent the same layout at the same moment keep only one', { skip: !emulator && 'the Firestore emulator is not running' }, async () => {
  const prefix = `r${process.pid}x${Date.now()}_`;
  const a = openFirestore({ projectId: 'demo-besthouse', prefix }), b = openFirestore({ projectId: 'demo-besthouse', prefix });
  const added = await Promise.all([a.addHouse(home(1), result(1)), b.addHouse(home(2, { layoutHash: 'hash1' }), result(1))]);
  assert.deepEqual(added.sort(), [false, true]);
  assert.equal((await a.allHouses()).length, 1);
  await Promise.all([a.close(), b.close()]);
});

test('firestore: a page is read once a minute, not for every visitor', { skip: !emulator && 'the Firestore emulator is not running' }, async () => {
  let time = 0;
  const prefix = `c${process.pid}x${Date.now()}_`;
  const a = openFirestore({ projectId: 'demo-besthouse', prefix, now: () => time }), other = openFirestore({ projectId: 'demo-besthouse', prefix });
  await a.addHouse(home(1), result(1));
  assert.equal((await a.leaderboard({ rulesVersion: RULES })).total, 1);
  await other.addHouse(home(2), result(2));
  time = 59_000;
  assert.equal((await a.leaderboard({ rulesVersion: RULES })).total, 1, 'still remembered');
  time = 61_000;
  assert.equal((await a.leaderboard({ rulesVersion: RULES })).total, 2, 'read again after a minute');
  await Promise.all([a.close(), other.close()]);
});

test('on Cloud Run the website refuses to keep homes in a file', async () => {
  await assert.rejects(storeFromSettings({ K_SERVICE: 'besthouse' }, 'x.db'), /BESTHOUSE_STORE=firestore/);
  await assert.rejects(storeFromSettings({ BESTHOUSE_STORE: 'paper' }, 'x.db'), /"file" or "firestore"/);
});
