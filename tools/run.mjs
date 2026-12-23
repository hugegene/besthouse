#!/usr/bin/env node
// For the owner of the website: does everything for one house.json file on this computer, in order: check, preview picture, score, video,
// 3D model. Stops at the first step that fails.
//
//   node run.mjs house.json [--out folder] [--gpu]
//                           [--elevation 70] [--wall-height h] [--solid-walls] [--beat 3.4] [--vertical]   (see render.mjs)
//
// Writes into the folder (default: besthouse-out beside where the command is run):
//   <name>-preview.png   the labelled plan (and the same drawing as <name>-preview.svg)
//   <name>-score.json    the full score with every measured number
//   <name>.mp4           the video, with sound
//   <name>-caption.txt   words to post with the video
//   <name>.glb           the 3D model

import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readOptions } from '../skills/besthouse/scripts/common.mjs';

const { options, rest } = readOptions(process.argv.slice(2));
if (!rest[0]) {
  console.error('Give the path of a house.json file.');
  process.exit(2);
}
const houseFile = path.resolve(rest[0]);
const outDir = path.resolve(options.out || 'besthouse-out');
mkdirSync(outDir, { recursive: true });
const name = path.basename(houseFile, '.json');
const here = path.dirname(fileURLToPath(import.meta.url));
const gpu = options.gpu ? ['--gpu'] : [];
// settings for the look of the video, handed on to render.mjs as they are
const look = ['elevation', 'wall-height', 'beat'].flatMap((k) => (options[k] ? [`--${k}`, String(options[k])] : [])).concat(['solid-walls', 'vertical'].filter((k) => options[k]).map((k) => `--${k}`));

const steps = [
  ['Checking the house and drawing the plan', '../skills/besthouse/scripts/preview.mjs', [houseFile, '--out', path.join(outDir, `${name}-preview.png`)]],
  ['Scoring', 'score.mjs', [houseFile, '--json', path.join(outDir, `${name}-score.json`)]],
  ['Rendering the video (this is the slow step)', 'render.mjs', [houseFile, '--out', path.join(outDir, `${name}.mp4`), ...gpu, ...look]],
  ['Building the 3D model', '../skills/besthouse/scripts/model.mjs', [houseFile, '--out', path.join(outDir, `${name}.glb`)]],
];
for (const [label, script, args] of steps) {
  console.log(`\n== ${label}`);
  const done = spawnSync(process.execPath, [path.join(here, script), ...args], { stdio: 'inherit' });
  if (done.status !== 0) {
    console.error(`\nStopped: "${label}" did not succeed.`);
    process.exit(done.status || 1);
  }
}
console.log(`\nAll done. Files are in ${outDir}`);
