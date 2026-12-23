#!/usr/bin/env node
// Draws a house.json file as a labelled top-down plan, so a person can confirm that the
// layout was read correctly before it is scored.
//
//   node preview.mjs house.json [--out preview.png] [--width 1500]
//
// Writes the picture as a PNG file (and the same drawing as an SVG file beside it).

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkHouse } from '../lib/schema/check.js';
import { planSvg } from '../lib/schema/planSvg.js';
import { readHouse, readOptions, launchBrowser } from './common.mjs';

const { options, rest } = readOptions(process.argv.slice(2));
const houseFile = rest[0];
const house = readHouse(houseFile);
const { errors, warnings } = checkHouse(house);
for (const w of warnings) console.log(`warning: ${w}`);
for (const e of errors) console.log(`error: ${e}`);

const outFile = path.resolve(options.out || `out/${path.basename(houseFile, '.json')}-preview.png`);
mkdirSync(path.dirname(outFile), { recursive: true });
let svg;
try {
  svg = planSvg(house, { width: Number(options.width || 1500) });
} catch (err) {
  console.error(`The plan could not be drawn: ${err.message}`);
  process.exit(1);
}
writeFileSync(outFile.replace(/\.png$/, '.svg'), svg);

const browser = await launchBrowser();
try {
  const size = /width="(\d+)" height="(\d+)"/.exec(svg);
  const page = await browser.newPage({ viewport: { width: Number(size[1]), height: Number(size[2]) } });
  await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await page.screenshot({ path: outFile });
  console.log(`preview ${outFile}`);
} finally {
  await browser.close();
}
console.log(errors.length ? `${errors.length} error(s) to fix before this house can be scored.` : 'The house passes all checks.');
process.exit(errors.length ? 1 : 0);
