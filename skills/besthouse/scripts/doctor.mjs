#!/usr/bin/env node
// Checks that everything the skill needs is on this computer, and says what to do about
// anything that is missing. Usage: node doctor.mjs

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { skillRoot } from './common.mjs';

let missing = 0;
const ok = (what) => console.log(`ok       ${what}`);
const bad = (what, fix) => { missing++; console.log(`MISSING  ${what}\n         -> ${fix}`); };

// Node.js
const major = Number(process.versions.node.split('.')[0]);
if (major >= 20) ok(`Node.js ${process.versions.node}`);
else bad(`Node.js 20 or newer (this is ${process.versions.node})`, 'install a current Node.js from nodejs.org');

// the two libraries
const require = createRequire(import.meta.url);
const version = (name) => {
  try {
    let dir = path.dirname(require.resolve(name));
    for (let i = 0; i < 4; i++, dir = path.dirname(dir)) {
      try {
        const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
        if (pkg.name === name) return pkg.version;
      } catch { /* look one folder up */ }
    }
    return 'installed';
  } catch {
    return null;
  }
};
const three = version('three'), playwright = version('playwright-core');
if (three && playwright) ok(`libraries: three ${three}, playwright-core ${playwright}`);
else bad(`libraries: ${[!three && 'three', !playwright && 'playwright-core'].filter(Boolean).join(' and ')}`, `npm install --prefix "${skillRoot}"`);

// a browser, to draw the plan picture and read or make 3D models
if (playwright) {
  const { findBrowser } = await import('./common.mjs');
  const found = await findBrowser();
  if (found) ok(`browser: ${found}`);
  else bad('Google Chrome or Chromium', 'install Google Chrome, or set the BESTHOUSE_CHROME environment variable to the path of a Chromium-based browser');
}

console.log(missing ? `\n${missing} thing${missing > 1 ? 's' : ''} missing.` : '\nAll set.');
process.exit(missing ? 1 : 0);
