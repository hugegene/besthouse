#!/usr/bin/env node
// Builds the 3D model of a house.json file and saves it as a binary glTF file (.glb),
// which opens in any 3D viewer, in Blender, and in three.js.
//
//   node model.mjs house.json [--out house.glb]      default: beside the house file
//
// Everything happens on this computer; nothing is sent anywhere.

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkHouse } from '../lib/schema/check.js';
import { readHouse, readOptions, launchBrowser, startServer } from './common.mjs';

const { options, rest } = readOptions(process.argv.slice(2));
const houseFile = rest[0];
const house = readHouse(houseFile);
const { errors } = checkHouse(house);
if (errors.length) {
  for (const e of errors) console.error(`error: ${e}`);
  process.exit(1);
}
const outFile = path.resolve(typeof options.out === 'string' ? options.out : path.join(path.dirname(houseFile), `${path.basename(houseFile, '.json')}.glb`));
mkdirSync(path.dirname(outFile), { recursive: true });

const { server, origin } = await startServer({ house });
const browser = await launchBrowser();
let failed = false;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(`[export error] ${e.message}`));
  await page.goto(`${origin}/lib/model/export.html`);
  await page.waitForFunction('window.glbBase64 || window.exportError', null, { timeout: 60000 });
  const problem = await page.evaluate('window.exportError || null');
  if (problem) throw new Error(`the model could not be built:\n${problem}`);
  const bytes = Buffer.from(await page.evaluate('window.glbBase64'), 'base64');
  if (bytes.subarray(0, 4).toString('latin1') !== 'glTF') throw new Error('the exported file is not a valid .glb file');
  writeFileSync(outFile, bytes);
  console.log(`model ${outFile}  (${(bytes.length / 1024).toFixed(0)} KB)`);
} catch (err) {
  failed = true;
  console.error(err.message);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
