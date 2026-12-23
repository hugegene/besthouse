#!/usr/bin/env node
// Scores a house.json file and prints one line per scenario.
//
//   node score.mjs house.json                 print the table
//   node score.mjs house.json --json          print the full result as JSON instead
//   node score.mjs house.json --json out.json print the table and also save the result to a file
//
// The saved result leaves out the animation instructions, which are long.

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkHouse } from '../skills/besthouse/lib/schema/check.js';
import { scoreHouse } from '../simulation/engine/index.js';
import { readHouse, readOptions } from '../skills/besthouse/scripts/common.mjs';

const { options, rest } = readOptions(process.argv.slice(2));
const house = readHouse(rest[0]);
const { errors } = checkHouse(house);
if (errors.length) {
  for (const e of errors) console.error(`error: ${e}`);
  process.exit(1);
}
const started = Date.now();
const result = scoreHouse(house);
const slim = { ...result, scenarios: result.scenarios.map(({ cues, ...s }) => s) };
if (options.json === true) {
  console.log(JSON.stringify(slim));
} else {
  for (const s of result.scenarios) {
    const { allSeats, all, allBedrooms, ...shown } = s.measured;
    console.log(`${s.title.padEnd(24)} ${s.outcome.padEnd(7)} ${String(s.points).padStart(3)} / ${s.maxPoints}   ${JSON.stringify(shown)}`);
  }
  console.log(`Total ${result.total} / ${result.maxTotal}   (rules ${result.rulesVersion}, ${Date.now() - started} ms)`);
  if (options.json) {
    const file = path.resolve(String(options.json));
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(slim, null, 1));
    console.log(`score ${file}`);
  }
}
