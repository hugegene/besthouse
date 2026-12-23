#!/usr/bin/env node
// Reads a 3D model of a home and writes what is needed to turn it into a house.json file:
// a report (size, unit, named objects, cuts through the walls) and two pictures.
//
//   node import.mjs model.glb [--out folder] [--up y|z] [--scale 0.01] [--floor 3.0]
//
//   --up     which axis of the file points up (guessed when left out)
//   --scale  meters per unit of the file (guessed when left out: 0.001 for millimeters, ...)
//   --floor  cut the storey whose floor is this many meters above the lowest point of the model
//
// Reads .glb .gltf .obj .fbx .dae .stl .ply .3ds. Writes into the folder:
//   import-report.json   size, guessed unit and up axis, named objects, cuts through the walls
//   import-top.png       the model seen from above with the roof cut away, on a 1 m grid
//   import-plan.png      the cuts drawn as a plan, on the same grid

import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { readOptions, launchBrowser, startServer } from './common.mjs';

const { options, rest } = readOptions(process.argv.slice(2));
const file = rest[0] ? path.resolve(rest[0]) : null;
if (!file || !existsSync(file)) {
  console.error('Give the path of a 3D model file (.glb .gltf .obj .fbx .dae .stl .ply .3ds).');
  process.exit(2);
}
const ext = path.extname(file).slice(1).toLowerCase();
const outDir = path.resolve(options.out || `out/${path.basename(file, path.extname(file))}-import`);
mkdirSync(outDir, { recursive: true });

const model = {
  name: path.basename(file), ext,
  url: `/__besthouse/files/${encodeURIComponent(path.basename(file))}`,
  up: options.up ? String(options.up).toLowerCase() : null,
  scale: options.scale ? Number(options.scale) : null,
  floor: options.floor !== undefined ? Number(options.floor) : null,
};
const { server, origin } = await startServer({ model }, path.dirname(file));
const browser = await launchBrowser(options.gpu ? ['--use-angle=default'] : []);
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  page.on('pageerror', (e) => console.error(`[import error] ${e.message}`));
  await page.goto(`${origin}/lib/importer/import.html`);
  await page.waitForFunction('window.importResult || window.importError', null, { timeout: 180000 });
  const problem = await page.evaluate('window.importError || null');
  if (problem) throw new Error(`the model could not be read:\n${problem}`);
  const result = await page.evaluate('window.importResult');
  writeFileSync(path.join(outDir, 'import-report.json'), JSON.stringify(result.report, null, 1));
  writeFileSync(path.join(outDir, 'import-top.png'), Buffer.from(result.topPng.split(',')[1], 'base64'));
  writeFileSync(path.join(outDir, 'import-plan.png'), Buffer.from(result.planPng.split(',')[1], 'base64'));
  const r = result.report;
  console.log(`model   ${r.file}: ${r.meshes} shapes, ${r.triangles} triangles`);
  console.log(`size    ${r.sizeMeters.width} m wide, ${r.sizeMeters.depth} m deep, ${r.sizeMeters.height} m tall`);
  console.log(`unit    ${r.unit.name}${r.unit.guessed ? ' (guessed)' : ''}; up axis ${r.up.axis}${r.up.guessed ? ' (guessed)' : ''}`);
  console.log(`found   ${r.objects.length} named objects, ${r.cutLow.length} wall pieces at 0.3 m, ${r.cutHigh.length} at 1.2 m`);
  for (const w of r.warnings) console.log(`warning ${w}`);
  console.log(`wrote   ${path.join(outDir, 'import-report.json')}`);
  console.log(`wrote   ${path.join(outDir, 'import-top.png')}`);
  console.log(`wrote   ${path.join(outDir, 'import-plan.png')}`);
} catch (err) {
  failed = true;
  console.error(err.message);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
