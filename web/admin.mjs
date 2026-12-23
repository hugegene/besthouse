#!/usr/bin/env node
// Tools for the person who keeps the website. They work directly on the database file
// (BESTHOUSE_DB, default web/data/besthouse.db), or on Google Firestore with
// BESTHOUSE_STORE=firestore BESTHOUSE_GCP_PROJECT=<project>.
//
//   node web/admin.mjs list              every home: code, score, listed or not, hidden or not, name
//   node web/admin.mjs hide <code>       take a home down (its page and leaderboard row disappear)
//   node web/admin.mjs show <code>       put a hidden home back
//   node web/admin.mjs delete <code>     delete a home for good
//   node web/admin.mjs rescore           score every home again with the current rules
//                                        (run this after the rules change)

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkHouse } from '../skills/besthouse/lib/schema/check.js';
import { scoreHouse, RULES_VERSION } from '../simulation/engine/index.js';
import { storeFromSettings } from './store.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const store = await storeFromSettings(process.env, path.join(here, 'data', 'besthouse.db'));
const [command, code] = process.argv.slice(2);
const changed = (n, what) => console.log(n ? `${what}: ${code}` : `no home has the code "${code}"`);

if (command === 'list') {
  for (const h of await store.allHouses()) {
    const total = await store.scoreOf(h.code, RULES_VERSION);
    console.log(`${h.code}  ${String(total ?? '-').padStart(4)}  ${h.listed ? 'listed  ' : 'unlisted'}  ${h.hidden ? 'HIDDEN' : '      '}  ${h.created_at.slice(0, 10)}  ${h.name}`);
  }
} else if (command === 'hide' && code) changed(await store.setHidden(code, true), 'hidden');
else if (command === 'show' && code) changed(await store.setHidden(code, false), 'shown again');
else if (command === 'delete' && code) changed(await store.deleteHouse(code), 'deleted');
else if (command === 'rescore') {
  let done = 0, moved = 0, failed = 0;
  for (const h of await store.allHouses()) {
    const before = await store.scoreOf(h.code, RULES_VERSION);
    if (checkHouse(h.house).errors.length) {
      failed++;
      console.log(`${h.code}  no longer passes the checks; it was left as it was`);
      continue;
    }
    const result = scoreHouse(h.house);
    await store.saveScore(h.code, result);
    done++;
    if (before !== result.total) { moved++; console.log(`${h.code}  ${before ?? '-'} -> ${result.total}  ${h.name}`); }
  }
  console.log(`${done} homes scored under rules ${RULES_VERSION}; ${moved} changed; ${failed} failed the checks.`);
} else {
  console.log('Usage: node web/admin.mjs list | hide <code> | show <code> | delete <code> | rescore');
  process.exitCode = 2;
}
await store.close();
