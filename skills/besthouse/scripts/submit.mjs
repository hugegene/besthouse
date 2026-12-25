#!/usr/bin/env node
// Sends a home's layout to the BestHouse website, which scores it, gives it a page of its
// own with the cartoon, puts it on the public leaderboard, and answers with the score.
// Run this only when the person has agreed.
//
//   node submit.mjs house.json [--kind flat|house] [--origin real|concept] [--out folder]
//                                         send the layout and get the score
//   node submit.mjs house.json --video https://youtu.be/...   link a posted video to the home's page
//   node submit.mjs house.json --unlist | --list               take it off the leaderboard, or put it back
//   node submit.mjs house.json --remove                        delete the home from the website
//
// The website's address comes from --site, the BESTHOUSE_SITE environment variable, or
// site.json in the skill folder.
//
// What is sent: the layout only (rooms, doors, windows, furniture, north, storey, the counted
// surfaces, legs and cabinets when there are any, and the name given to the home). Never the picture or 3D model it was read from.
// Beside the house file it keeps <name>-submission.json: the home's page address and the
// edit key that allows changing or removing it later.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkHouse } from '../lib/schema/check.js';
import { cleanHouse } from '../lib/schema/clean.js';
import { readHouse, readOptions, skillRoot } from './common.mjs';

const { options, rest } = readOptions(process.argv.slice(2));
if (!rest[0]) {
  console.error('Give the path of a house.json file.');
  process.exit(2);
}
const houseFile = path.resolve(rest[0]);
const name = path.basename(houseFile, '.json');
const recordFile = path.join(path.dirname(houseFile), `${name}-submission.json`);
const record = existsSync(recordFile) ? JSON.parse(readFileSync(recordFile, 'utf8')) : null;

let site = typeof options.site === 'string' ? options.site : process.env.BESTHOUSE_SITE || record?.site || '';
if (!site) {
  try { site = JSON.parse(readFileSync(path.join(skillRoot, 'site.json'), 'utf8')).site || ''; } catch { /* no file */ }
}
site = site.replace(/\/+$/, '');
if (!/^https?:\/\/[^\s/]+/.test(site)) {
  console.error('No website address is set, so there is nowhere to send this home yet. (Give one with --site https://... once the BestHouse website is open.)');
  process.exit(2);
}

async function ask(method, where, body, fine = []) {
  let answer;
  try {
    answer = await fetch(`${site}${where}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) });
  } catch (err) {
    console.error(`The website ${site} could not be reached: ${err.cause?.message || err.message}`);
    process.exit(5);
  }
  let data = {};
  try { data = await answer.json(); } catch { /* not JSON */ }
  if (!answer.ok && !fine.includes(answer.status)) {
    console.error(`The website said no (${answer.status}): ${data.error || 'no reason given'}`);
    for (const e of data.errors || []) console.error(`error: ${e}`);
    process.exit(1);
  }
  return { status: answer.status, data };
}
const needKey = () => {
  if (!record?.editKey) {
    console.error(`This needs the edit key from when the home was sent, and ${recordFile} does not hold one.`);
    process.exit(2);
  }
  return record;
};
const rankLine = (rank, listed) => (rank ? `place   ${rank.rank} of ${rank.of} on the leaderboard` : listed ? 'place   not ranked yet' : 'place   not on the leaderboard (only people with the link see it)');

if (options.remove) {
  const r = needKey();
  // the newest last, so that a failure half way leaves a record that still works
  for (const old of (r.earlier || []).filter((h) => h.editKey && h.site === r.site)) {
    await ask('DELETE', `/api/houses/${old.code}`, { editKey: old.editKey }, [404]);
    console.log(`removed ${old.url} (an earlier layout)`);
  }
  await ask('DELETE', `/api/houses/${r.code}`, { editKey: r.editKey });
  rmSync(recordFile);
  console.log(`removed ${r.url} is gone from the website, with its video links.`);
} else if (options.video) {
  const r = needKey();
  const { data } = await ask('POST', `/api/houses/${r.code}/videos`, { editKey: r.editKey, url: String(options.video) });
  console.log(`linked  ${data.videos.length} video${data.videos.length === 1 ? '' : 's'} on ${r.url}`);
  for (const v of data.videos) console.log(`        ${v}`);
  if (data.note) console.log(`note    ${data.note}`);
} else if (options.list || options.unlist) {
  const r = needKey();
  const { data } = await ask('POST', `/api/houses/${r.code}/listing`, { editKey: r.editKey, listed: !!options.list });
  writeFileSync(recordFile, JSON.stringify({ ...r, listed: data.listed }, null, 1));
  console.log(rankLine(data.rank, data.listed));
} else {
  const raw = readHouse(houseFile);
  const { house, problems } = cleanHouse(raw);
  const errors = house ? checkHouse(house).errors : problems;
  if (errors.length) {
    for (const e of errors) console.error(`error: ${e}`);
    console.error('Fix these before sending the home.');
    process.exit(1);
  }
  console.log(`sending the layout of "${house.name}" (rooms, doors, windows, furniture, north, storey${house.cleaning ? ', surfaces to dust, furniture legs' : ''}${house.cabinets ? ', cabinets' : ''}) to ${site}, to be scored and shown on its public leaderboard`);
  const { data } = await ask('POST', '/api/houses', {
    house,
    listed: true,
    ...(['flat', 'house'].includes(options.kind) ? { kind: options.kind } : {}),
    ...(['real', 'concept'].includes(options.origin) ? { origin: options.origin } : {}),
  });
  if (data.duplicate) console.log('note    this exact layout was already on the website; this is its page.');
  for (const w of data.warnings || []) console.log(`warning: ${w}`);
  console.log(`page    ${data.url}   (replay, and "Save video" to get a video file)`);
  console.log(`score   ${data.total} / ${data.maxTotal}   (rules ${data.rulesVersion})`);
  for (const r of data.scenarios || []) console.log(`        ${r.title.padEnd(24)} ${r.outcome.padEnd(7)}${String(r.points).padStart(4)} / ${r.maxPoints}   ${r.says || ''}`);
  const assumed = (data.scenarios || []).filter((r) => r.assumed).length;
  if (assumed) console.log(`note    ${assumed} of ${data.scenarios.length} criteria (ASSUMED) could not be measured from what was sent and got a fixed part of their points; a furnished 3D model measures them.`);
  console.log(rankLine(data.rank, data.listed));
  if (data.editKey || !record) {
    // A changed layout is a new home. The key of the one sent before is kept, so that it can be removed too.
    const earlier = record ? [{ site: record.site, code: record.code, url: record.url, editKey: record.editKey }, ...(record.earlier || [])] : [];
    writeFileSync(recordFile, JSON.stringify({ site, code: data.code, url: data.url, ...(data.editKey ? { editKey: data.editKey } : {}), listed: data.listed, total: data.total, rulesVersion: data.rulesVersion, sentAt: new Date().toISOString(), ...(earlier.length ? { earlier } : {}) }, null, 1));
    console.log(`saved   ${recordFile}${data.editKey ? '  (holds the edit key for changing or removing the home; keep it, do not share it)' : ''}`);
    if (earlier.length) console.log(`note    the layout sent before is still at ${earlier[0].url}; --remove takes down all of them.`);
  }
  const outDir = path.resolve(typeof options.out === 'string' ? options.out : path.dirname(houseFile));
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, `${name}-score.json`), JSON.stringify({ url: data.url, total: data.total, maxTotal: data.maxTotal, rulesVersion: data.rulesVersion, scenarios: data.scenarios }, null, 1));
  if (data.caption) {
    // the words to post with the video, with the address of the home's page
    const captionFile = path.join(outDir, `${name}-caption.txt`);
    writeFileSync(captionFile, data.caption);
    console.log(`caption ${captionFile}`);
  }
}
