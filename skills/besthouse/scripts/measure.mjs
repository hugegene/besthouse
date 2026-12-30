#!/usr/bin/env node
// Measures, in a furnished 3D model, the open area that catches dust, counts the furniture legs on the
// floor, checks the cabinets listed in house.json against the model, and writes the result into
// the house.json that was read from that model.
//
//   node measure.mjs house.json model.glb [--up y|z] [--scale 0.01] [--floor 3.0]
//
// Give the same --up, --scale and --floor as to import.mjs. Run it again whenever the rooms in
// house.json change. Everything happens on this computer; nothing is sent anywhere.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkHouse } from '../lib/schema/check.js';
import { withNorth } from '../lib/schema/north.js';
import { readOptions, launchBrowser, startServer } from './common.mjs';

const { options, rest } = readOptions(process.argv.slice(2));
const [houseFile, modelFile] = rest.map((f) => path.resolve(f));
if (!houseFile || !modelFile || !existsSync(houseFile) || !existsSync(modelFile)) {
  console.error('Give the path of a house.json file and of the 3D model it was read from.');
  process.exit(2);
}
const house = JSON.parse(readFileSync(houseFile, 'utf8'));
const { errors } = checkHouse(withNorth(structuredClone(house)));
if (errors.length) {
  for (const e of errors) console.error(`error: ${e}`);
  process.exit(1);
}
const model = {
  ext: path.extname(modelFile).slice(1).toLowerCase(),
  url: `/__besthouse/files/${encodeURIComponent(path.basename(modelFile))}`,
  up: options.up ? String(options.up).toLowerCase() : null,
  scale: options.scale ? Number(options.scale) : null,
  floor: options.floor !== undefined ? Number(options.floor) : null,
};
const { server, origin } = await startServer({ model, house }, path.dirname(modelFile));
const browser = await launchBrowser();
let failed = false;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(`[measure error] ${e.message}`));
  await page.goto(`${origin}/lib/importer/measure.html`);
  await page.waitForFunction('window.measureResult || window.measureError', null, { timeout: 180000 });
  const problem = await page.evaluate('window.measureError || null');
  if (problem) throw new Error(`nothing was counted: ${problem}`);
  const { cleaning, found, cabinets } = await page.evaluate('window.measureResult');
  for (const room of house.levels[0].rooms) {
    const s = cleaning.surfaces.filter((x) => x.room === room.id).length, l = cleaning.legs.filter((x) => x.room === room.id).length;
    if (s || l) console.log(`        ${room.id.padEnd(16)} ${String(s).padStart(3)} surfaces  ${String(l).padStart(3)} legs`);
  }
  console.log(`measured ${cleaning.dust} m² that catches dust (${found.surfaces} surfaces), ${found.legs} legs on the floor`);
  if (!found.surfaces || found.surfaces + (cabinets ? cabinets.kept.length : 0) < 5) throw new Error('the model looks unfurnished, so these counts were not written into the house file');
  if (cabinets) {
    for (const { cabinet, why } of cabinets.dropped) console.log(`left out cabinet at [${cabinet?.at}] in "${cabinet?.room}": ${why}`);
    console.log(`confirmed ${cabinets.kept.length} of ${house.cabinets.length} cabinets and shelves (${cabinets.kept.filter((c) => c.open).length} open)`);
  } else console.log('note    house.json has no "cabinets" list, so that criterion will be ASSUMED and the tops of cabinets count as dust area. List them (an empty list when there are none) and run this again.');
  writeFileSync(houseFile, `${JSON.stringify({ ...house, cleaning, ...(cabinets ? { cabinets: cabinets.kept } : {}) }, null, 1)}\n`);
  console.log(`wrote   ${houseFile}`);
} catch (err) {
  failed = true;
  console.error(err.message);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
