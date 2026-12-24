#!/usr/bin/env node
// Counts, in a furnished 3D model, the surfaces that catch dust and the furniture legs on the
// floor, and writes them into the house.json that was read from that model.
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
  const { cleaning, found } = await page.evaluate('window.measureResult');
  for (const room of house.levels[0].rooms) {
    const s = cleaning.surfaces.filter((x) => x.room === room.id).length, l = cleaning.legs.filter((x) => x.room === room.id).length;
    if (s || l) console.log(`        ${room.id.padEnd(16)} ${String(s).padStart(3)} surfaces  ${String(l).padStart(3)} legs`);
  }
  console.log(`counted ${found.surfaces} surfaces that catch dust, ${found.legs} legs on the floor`);
  if (found.surfaces < 5) throw new Error('the model looks unfurnished, so these counts were not written into the house file');
  writeFileSync(houseFile, `${JSON.stringify({ ...house, cleaning }, null, 1)}\n`);
  console.log(`wrote   ${houseFile}`);
} catch (err) {
  failed = true;
  console.error(err.message);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
