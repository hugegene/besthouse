// Helpers shared by the command-line scripts.

import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { withNorth } from '../lib/schema/north.js';

// The skill's own folder (the one that holds SKILL.md, scripts/ and lib/).
export const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Where the three.js library is installed: in this folder's node_modules or in one above it.
export function threeRoot() {
  try {
    return path.resolve(path.dirname(createRequire(import.meta.url).resolve('three')), '..');
  } catch {
    console.error(`The libraries this skill needs are not installed yet. Run:  npm install --prefix "${skillRoot}"`);
    process.exit(3);
  }
}

// Reads a house.json file. When it does not say where north is, north is assumed.
export function readHouse(file) {
  if (!file) {
    console.error('Give the path of a house.json file.');
    process.exit(2);
  }
  const house = withNorth(JSON.parse(readFileSync(file, 'utf8')));
  if (house?.northAssumed) console.error(`note: the house does not say where north is; the side with the most window is taken to face north (north = ${house.north})`);
  return house;
}

const BROWSER_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars'];
const BROWSER_PATHS = [
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

// Starts a Chrome or Chromium: the one named by BESTHOUSE_CHROME, then an installed one, then
// Playwright's own if it was downloaded. Returns { browser, where } or null.
async function startBrowser(extraArgs) {
  let chromium;
  try {
    ({ chromium } = await import('playwright-core'));
  } catch {
    console.error(`The libraries this skill needs are not installed yet. Run:  npm install --prefix "${skillRoot}"`);
    process.exit(3);
  }
  const args = [...BROWSER_ARGS, ...extraArgs];
  for (const executablePath of [process.env.BESTHOUSE_CHROME, ...BROWSER_PATHS].filter((p) => p && existsSync(p))) {
    try {
      return { browser: await chromium.launch({ executablePath, headless: true, args }), where: executablePath };
    } catch { /* try the next one */ }
  }
  try {
    return { browser: await chromium.launch({ headless: true, args }), where: "Playwright's own Chromium" };
  } catch {
    return null;
  }
}

// Which browser would be used (it is started and closed again to be sure it works), or null.
export async function findBrowser() {
  const started = await startBrowser([]);
  if (!started) return null;
  await started.browser.close();
  return started.where;
}

export async function launchBrowser(extraArgs = []) {
  const started = await startBrowser(extraArgs);
  if (started) return started.browser;
  console.error('No Chrome or Chromium browser was found on this computer. Install Google Chrome, or set the BESTHOUSE_CHROME environment variable to the path of a Chromium-based browser.');
  process.exit(4);
}

// A small web server on this computer only, so the browser can load the player's files.
// It serves just the skill's own lib/ folder, three.js, and the data for the house being rendered.
// `shareFolder` (optional) is one more folder the browser may read, under /__besthouse/files/:
// the folder of a 3D model being imported, so that its textures and side files load too.
// `more` (optional) is a list of further [address, folder] pairs it may serve.
export async function startServer(data, shareFolder = null, more = []) {
  const http = await import('node:http');
  const three = threeRoot();
  const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.html': 'text/html' };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/__besthouse/data.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(data));
      return;
    }
    if (url.pathname === '/favicon.ico') {
      // The browser asks for a page icon on its own; answer "nothing here" without an error.
      res.writeHead(204);
      res.end();
      return;
    }
    if (shareFolder && url.pathname.startsWith('/__besthouse/files/')) {
      const wanted = path.normalize(path.join(shareFolder, decodeURIComponent(url.pathname.slice('/__besthouse/files/'.length))));
      if (!wanted.startsWith(path.resolve(shareFolder) + path.sep) || !existsSync(wanted)) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      res.end(readFileSync(wanted));
      return;
    }
    // Readable: /lib/... (this skill's code), /node_modules/three/... (three.js) and the folders in `more`.
    const wantedPath = decodeURIComponent(url.pathname);
    let file = null;
    for (const [prefix, folder] of [['/lib/', path.join(skillRoot, 'lib')], ['/node_modules/three/', three], ...more]) {
      if (!wantedPath.startsWith(prefix)) continue;
      const candidate = path.normalize(path.join(folder, wantedPath.slice(prefix.length)));
      if (candidate.startsWith(folder + path.sep)) file = candidate;
    }
    if (!file || !existsSync(file)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const body = readFileSync(file);
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

// Reads "--name value" and "--flag" options from the command line.
export function readOptions(argv) {
  const options = {}, rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const name = argv[i].slice(2);
      if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) options[name] = argv[++i];
      else options[name] = true;
    } else rest.push(argv[i]);
  }
  return { options, rest };
}
