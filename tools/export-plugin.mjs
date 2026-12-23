#!/usr/bin/env node
// Writes the public part of this project, the plugin that people install, into its own
// folder, ready to be pushed to the public repository. Nothing of simulation/, web/ or tools/
// goes in: the scoring and the website stay private.
//
//   node tools/export-plugin.mjs <GitHub owner> [folder]      default folder: out/besthouse-plugin

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const owner = process.argv[2];
if (!owner) {
  console.error('Give the GitHub owner the plugin is published under.');
  process.exit(2);
}
const to = path.resolve(process.argv[3] || path.join(root, 'out/besthouse-plugin'));
if (existsSync(to) && readdirSync(to).length && !existsSync(path.join(to, '.claude-plugin/marketplace.json'))) {
  console.error(`${to} holds something else; nothing was written.`);
  process.exit(1);
}
for (const part of ['skills', '.claude-plugin']) rmSync(path.join(to, part), { recursive: true, force: true });
mkdirSync(to, { recursive: true });
const keep = (file) => !/node_modules|-submission\.json$|package-lock\.json$/.test(path.relative(root, file));
cpSync(path.join(root, 'skills'), path.join(to, 'skills'), { recursive: true, filter: keep });
cpSync(path.join(root, '.claude-plugin'), path.join(to, '.claude-plugin'), { recursive: true });
const readme = readFileSync(path.join(root, 'skills/README.md'), 'utf8').replaceAll('OWNER/', `${owner}/`);
rmSync(path.join(to, 'skills/README.md'));
writeFileSync(path.join(to, 'README.md'), readme);
writeFileSync(path.join(to, '.gitignore'), 'node_modules/\npackage-lock.json\nbesthouse-out/\n*-submission.json\n.env*\n');
console.log(`The plugin is in ${to}`);
