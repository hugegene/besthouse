#!/usr/bin/env node
// Renders the video for a house.json file.
//
//   node render.mjs house.json [--out video.mp4] [--fps 30]
//                              [--vertical]      1080 x 1920 for Shorts and Reels (default: horizontal, 1920 x 1080)
//                              [--width w] [--height h]  another size in pixels
//                              [--beat 3.4]      seconds per scenario
//                              [--elevation 70]  how steeply the camera looks down, in degrees
//                              [--wall-height h] draw the walls this tall instead of the ceiling height
//                              [--solid-walls]   never turn a wall see-through, even when it hides the action
//                              [--only a,b]      show only these scenarios (ids such as toilet_dash, fumes)
//                              [--hook]          open on a replay of the worst moment instead of the whole home
//                              [--gpu]           use the graphics card instead of software drawing
//                              [--stills 1.2,3]  also save single frames at these times (seconds)
//                              [--stills beats]  ... or one frame per scenario, plus the score card
//                              [--stills-dir d]  where to put them (default: a "stills" folder beside the video)
//                              [--no-video]      only save the stills
//                              [--no-sound]      leave the sound track out
//
// Beside the video it writes <name>-caption.txt: the words to post with it.

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { checkHouse } from '../skills/besthouse/lib/schema/check.js';
import { scoreHouse } from '../simulation/engine/index.js';
import { mixTrack, toWav } from '../simulation/sound/synth.js';
import { captionText } from '../simulation/caption.js';
import { VIDEO_DEFAULTS, VIDEO_SHAPES } from '../simulation/player/videoSettings.js';
import { simulationFolders } from './folders.mjs';
import { readHouse, readOptions, launchBrowser, startServer } from '../skills/besthouse/scripts/common.mjs';

const { options, rest } = readOptions(process.argv.slice(2));
const houseFile = rest[0];
const house = readHouse(houseFile);
const { errors } = checkHouse(house);
if (errors.length) {
  for (const e of errors) console.error(`error: ${e}`);
  process.exit(1);
}

const result = scoreHouse(house);
const [shapeWidth, shapeHeight] = options.vertical ? VIDEO_SHAPES.vertical : VIDEO_SHAPES.horizontal;
const video = {
  width: Number(options.width || shapeWidth),
  height: Number(options.height || shapeHeight),
  fps: Number(options.fps || VIDEO_DEFAULTS.fps),
  introSeconds: VIDEO_DEFAULTS.introSeconds,
  beatSeconds: Number(options.beat || VIDEO_DEFAULTS.beatSeconds),
  outroSeconds: VIDEO_DEFAULTS.outroSeconds,
  elevation: Number(options.elevation || VIDEO_DEFAULTS.elevation),
  wallHeight: options['wall-height'] ? Number(options['wall-height']) : undefined,
  solidWalls: !!options['solid-walls'],
  only: options.only ? String(options.only).split(',') : null,
  hook: !!options.hook,
  note: `rules ${result.rulesVersion}`,
};
const outFile = path.resolve(options.out || `out/${path.basename(houseFile, '.json')}.mp4`);
mkdirSync(path.dirname(outFile), { recursive: true });

const { server, origin } = await startServer({ house, result, video }, null, simulationFolders);
const browser = await launchBrowser(options.gpu ? ['--use-angle=default'] : []);
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: video.width, height: video.height } });
  page.on('pageerror', (e) => console.error(`[player error] ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(`[player ${m.type()}] ${m.text()}`); });
  await page.goto(`${origin}/simulation/player/index.html`);
  await page.waitForFunction('window.playerReady === true || window.playerError', null, { timeout: 60000 });
  const problem = await page.evaluate('window.playerError || null');
  if (problem) throw new Error(`the player could not start:\n${problem}`);
  const totalFrames = await page.evaluate('window.totalFrames');
  const frame = async (n) => Buffer.from((await page.evaluate((k) => window.renderFrame(k), n)).split(',')[1], 'base64');

  if (options.stills) {
    const dir = path.resolve(options['stills-dir'] || path.join(path.dirname(outFile), 'stills'));
    mkdirSync(dir, { recursive: true });
    const base = path.basename(houseFile, '.json');
    // "beats": one frame per scenario just after its stamp lands, plus the score card
    const wanted = options.stills === 'beats' || options.stills === true
      ? (await page.evaluate('window.beatTimes')).map((b, k) => ({ t: b.at, name: `${base}_${String(k + 1).padStart(2, '0')}_${b.id}.jpg` }))
      : String(options.stills).split(',').map(Number).filter((t) => Number.isFinite(t)).map((t) => ({ t, name: `${base}_${t.toFixed(2)}s.jpg` }));
    for (const { t, name } of wanted) {
      const n = Math.max(0, Math.min(totalFrames - 1, Math.round(t * video.fps)));
      const file = path.join(dir, name);
      writeFileSync(file, await frame(n));
      console.log(`still ${file}`);
    }
  }

  if (!options['no-video']) {
    const started = Date.now();
    // The sound track: effects placed at the moments the player page lists.
    const soundFile = outFile.replace(/\.mp4$/, '') + '.sound.wav';
    const withSound = !options['no-sound'];
    if (withSound) {
      const events = await page.evaluate('window.soundEvents');
      writeFileSync(soundFile, toWav(mixTrack(events, await page.evaluate('window.totalSeconds'))));
    }
    const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(video.fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
      ...(withSound ? ['-i', soundFile, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '160k'] : []),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outFile], { stdio: ['pipe', 'inherit', 'inherit'] });
    const finished = new Promise((resolve, reject) => {
      ffmpeg.on('error', reject);
      ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg stopped with code ${code}`))));
    });
    for (let n = 0; n < totalFrames; n++) {
      const jpeg = await frame(n);
      if (!ffmpeg.stdin.write(jpeg)) await new Promise((resolve) => ffmpeg.stdin.once('drain', resolve));
    }
    ffmpeg.stdin.end();
    await finished;
    if (withSound) rmSync(soundFile, { force: true });
    const seconds = (totalFrames / video.fps).toFixed(1);
    console.log(`video ${outFile}  (${seconds} s, ${totalFrames} frames, rendered in ${((Date.now() - started) / 1000).toFixed(0)} s)`);
    // The words to post with the video.
    const captionFile = outFile.replace(/\.mp4$/, '') + '-caption.txt';
    writeFileSync(captionFile, captionText(house, result));
    console.log(`caption ${captionFile}`);
  }
  for (const s of result.scenarios) console.log(`  ${s.title}: ${s.outcome}, ${s.points} / ${s.maxPoints}`);
  console.log(`  Total ${result.total} / ${result.maxTotal}`);
} catch (err) {
  failed = true;
  console.error(err.message);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
