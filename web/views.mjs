// The website's pages, as plain HTML built on the server. Every piece of text that came
// from a visitor goes through esc() before it is put into a page.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { planSvg } from '../skills/besthouse/lib/schema/planSvg.js';
import { describeScenario } from '../simulation/describe.js';
import { videoSeconds } from '../simulation/player/videoSettings.js';
import { RULES_VERSION, TOTAL } from '../simulation/engine/index.js';
import { ASSUMED_SHARE } from '../simulation/engine/scoring.js';
import { TOILET_DASH_RULES as TOILET } from '../simulation/engine/toiletDash.js';
import { DIRTY_LEGS_RULES as DIRTY } from '../simulation/engine/dirtyLegs.js';
import { FRIDGE_RULES as FRIDGE } from '../simulation/engine/fridgeDelivery.js';
import { MATTRESS_RULES as MATTRESS } from '../simulation/engine/mattressDelivery.js';
import { DAYLIGHT_RULES as DAYLIGHT } from '../simulation/engine/daylight.js';
import { SUN_RULES as SUN } from '../simulation/engine/sun.js';
import { AIRCON_RULES as AIRCON } from '../simulation/engine/aircon.js';
import { FUMES_RULES as FUMES } from '../simulation/engine/fumes.js';
import { LAUNDRY_RULES as LAUNDRY } from '../simulation/engine/laundryTrek.js';
import { DRYING_RULES as DRYING } from '../simulation/engine/dryingSun.js';
import { DUST_RULES as DUST, LEGS_RULES as LEGS } from '../simulation/engine/cleaning.js';
import { CABINET_RULES as CABINETS } from '../simulation/engine/storage.js';
import { HAND_WASH_RULES as HAND } from '../simulation/engine/handWash.js';
import { STANDARD_REFRIGERATOR, STANDARD_MATTRESS, LIMITS } from '../skills/besthouse/lib/schema/defaults.js';
import { PLATFORM_NAMES, embedAddress } from './videoLinks.mjs';
import { SUBMIT_LIMITS } from './clean.mjs';

// The address of a stylesheet or script, with a mark that changes when the file does. A browser that
// kept the old file then asks for the new one, so a new page is never shown with an old style.
const marks = new Map();
function marked(address, file) {
  if (!marks.has(file)) marks.set(file, createHash('sha256').update(readFileSync(new URL(file, import.meta.url))).digest('hex').slice(0, 10));
  return `${address}?v=${marks.get(file)}`;
}
const asset = (name) => marked(`/static/${name}`, `./public/${name}`);

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const FLOOR = {
  bedroom: '#cdd8f6', bathroom: '#bdeae4', kitchen: '#fbe2a0', living: '#ecd9b8', dining: '#ecd9b8', corridor: '#e4e1da',
  study: '#dcd0ee', store: '#d8d8d8', yard: '#cfe3c4', balcony: '#cfe3c4', utility: '#d8d8d8', entry: '#e4e1da',
};
const ICONS = {
  toilet_dash: '🚽', dirty_legs: '🦶', fridge_delivery: '🧊', mattress_delivery: '🛏️', daylight: '💡',
  sun: '🌅', aircon: '❄️', fumes: '🍳', laundry_trek: '🧺', drying_sun: '☀️',
  dust_catchers: '🪶', floor_legs: '🤖', cabinets: '🗄️', hand_wash: '🧦',
};
const OUTCOME_WORD = { GOOD: 'good', BARELY: 'barely', FAIL: 'fail', ASSUMED: 'assumed' };

// A small picture of the layout: coloured rooms and walls, nothing else.
export function miniPlan(house, size = 96) {
  const rooms = house.levels[0].rooms;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of rooms) for (const [x, y] of r.outline) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const span = Math.max(maxX - minX, maxY - minY, 1), pad = 6, k = (size - pad * 2) / span;
  const ox = pad + ((size - pad * 2) - (maxX - minX) * k) / 2, oy = pad + ((size - pad * 2) - (maxY - minY) * k) / 2;
  const pts = (outline) => outline.map(([x, y]) => `${(ox + (x - minX) * k).toFixed(1)},${(oy + (maxY - y) * k).toFixed(1)}`).join(' ');
  const shapes = rooms.map((r) => `<polygon points="${pts(r.outline)}" fill="${FLOOR[r.type] || '#dddddd'}" stroke="#2A1A3D" stroke-width="1.6" stroke-linejoin="round"/>`).join('');
  return `<svg class="mini" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="floor plan">${shapes}</svg>`;
}

// Said wherever a score is shown that holds points nobody measured.
const assumedWords = (result) => { const n = result.scenarios.filter((s) => s.assumed).length; return n ? `${n} of ${result.scenarios.length} criteria assumed` : ''; };
const bedroomsWord = (n) => (n === 0 ? 'studio' : `${n} bedroom${n === 1 ? '' : 's'}`);
const factsLine = (row) => [bedroomsWord(row.bedrooms), `${Math.round(row.area)} m²`, row.kind === 'flat' ? 'flat' : 'house', row.origin === 'concept' ? 'concept design' : 'real home'];

function chips(result) {
  return `<span class="chips">${result.scenarios.map((s) => `<span class="chip ${OUTCOME_WORD[s.outcome]}" title="${esc(s.title)}: ${OUTCOME_WORD[s.outcome]}, ${s.points} / ${s.maxPoints}"></span>`).join('')}</span>`;
}

export function layout({ title, description = '', body, nonce, site, path = '/', active = '', ogImage = '', extraHead = '' }) {
  const full = `${site}${path}`;
  const nav = [['/', 'Leaderboard', 'board'], ['/rules', 'Rules', 'rules'], ['/join', 'Add your home', 'join']]
    .map(([href, label, key]) => `<a href="${href}"${active === key ? ' class="on"' : ''}>${label}</a>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(full)}">
${ogImage ? `<meta property="og:image" content="${esc(site + ogImage)}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="canonical" href="${esc(full)}">
<link rel="icon" href="/static/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${asset('site.css')}">
${extraHead}
</head>
<body>
<header class="top">
  <a class="logo" href="/"><img src="/static/icon.svg" alt="" width="34" height="34">BESTHOUSE</a>
  <nav>${nav}</nav>
</header>
<main>
${body}
</main>
<footer>
  <p>BestHouse is a cartoon for fun. A score is not building, safety or energy advice.</p>
  <p>Rules ${esc(RULES_VERSION)} · <a href="/rules">how scoring works</a> · <a href="/join">add or remove a home</a></p>
  <p class="by"><span>BestHouse is made by</span> <img src="/static/jieeo-wordmark.svg" alt="jieeo" width="75" height="30"></p>
</footer>
</body>
</html>`;
}

// ---------------------------------------------------------------- leaderboard

export function leaderboardPage({ rows, total, counts, filters, page, pageSize, site, nonce }) {
  const link = (change) => {
    const f = { ...filters, ...change };
    const q = new URLSearchParams();
    if (f.bedrooms !== '') q.set('bedrooms', f.bedrooms);
    if (f.kind) q.set('kind', f.kind);
    if (f.origin) q.set('origin', f.origin);
    if (f.order === 'worst') q.set('order', 'worst');
    if (f.page > 1) q.set('page', String(f.page));
    const s = q.toString();
    return s ? `/?${s}` : '/';
  };
  const pills = (label, key, options) => `<div class="filter"><span>${label}</span>${options.map(([value, text]) => `<a href="${esc(link({ [key]: value, page: 1 }))}"${String(filters[key]) === String(value) ? ' class="on"' : ''}>${text}</a>`).join('')}</div>`;

  const list = rows.length
    ? rows.map((r) => `
    <a class="row" href="/h/${esc(r.code)}">
      <span class="place">${r.place}</span>
      ${miniPlan(r.house, 72)}
      <span class="who"><strong>${esc(r.name)}</strong><small>${factsLine(r).map(esc).join(' · ')}${r.videos ? ' · ▶ video' : ''}${assumedWords(r.result) ? ` · ${assumedWords(r.result)}` : ''}</small>${chips(r.result)}</span>
      <span class="score"><b>${r.total}</b><small>/ ${r.max_total}</small></span>
    </a>`).join('')
    : `<p class="empty">No homes here yet. <a href="/join">Add the first one.</a></p>`;

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const pager = pages > 1
    ? `<nav class="pager">${page > 1 ? `<a href="${esc(link({ page: page - 1 }))}">← Previous</a>` : '<span></span>'}<span>Page ${page} of ${pages}</span>${page < pages ? `<a href="${esc(link({ page: page + 1 }))}">Next →</a>` : '<span></span>'}</nav>`
    : '';

  const body = `
<section class="hero">
  <h1>Can your home survive <span class="hl">a normal day</span>?</h1>
  <p>Ten everyday disasters, four checks for furnished 3D models, one cartoon, a score out of 1000. Every home on this board was put through the same toilet dash, mattress delivery and air-conditioner repair.</p>
  <p class="cta"><a class="button" href="/join">Add your home</a> <span>${counts.homes} home${counts.homes === 1 ? '' : 's'} ranked · average ${counts.average} / ${TOTAL}</span></p>
</section>
<section class="board">
  <div class="filters">
    ${pills('Show', 'order', [['best', 'Best first'], ['worst', 'Worst first']])}
    ${pills('Bedrooms', 'bedrooms', [['', 'All'], ['0', 'Studio'], ['1', '1'], ['2', '2'], ['3', '3'], ['4+', '4+']])}
    ${pills('Type', 'kind', [['', 'All'], ['flat', 'Flats'], ['house', 'Houses']])}
    ${pills('Design', 'origin', [['', 'All'], ['real', 'Real homes'], ['concept', 'Concepts']])}
  </div>
  <p class="legend"><span class="chip good"></span> good <span class="chip barely"></span> barely <span class="chip fail"></span> fail <span class="chip assumed"></span> not measured, points assumed — one dot per criterion, in the order of the <a href="/rules">rules</a></p>
  <div class="rows">${list}</div>
  ${pager}
</section>`;
  return layout({
    title: filters.order === 'worst' ? 'BestHouse — the worst homes for a normal day' : 'BestHouse — the leaderboard of homes that survive a normal day',
    description: 'Homes ranked by everyday tests: toilet dash, dirty legs, refrigerator and mattress delivery, daylight, sun, air-conditioner repair, cooking fumes, the laundry trek and sunshine for the washing.',
    body, nonce, site, path: '/', active: 'board',
  });
}

// ---------------------------------------------------------------- one home

// The buttons under the replay. A post on YouTube, Facebook or X needs a video file, which the
// visitor's own browser makes on the /save/ page; the other buttons share the page's address.
function shareBar(row, site) {
  const address = `${site}/h/${row.code}`;
  const words = `${row.name} scored ${row.result.total} / ${row.result.maxTotal} on BestHouse. Can your home beat it?`;
  const link = (base, values) => esc(`${base}?${new URLSearchParams(values)}`);
  return `<div class="share">
      <a class="button" href="/save/${esc(row.code)}">Save video</a>
      <a class="button ghost" href="${link('https://www.facebook.com/sharer/sharer.php', { u: address })}" target="_blank" rel="noopener">Share link on Facebook</a>
      <a class="button ghost" href="${link('https://x.com/intent/post', { text: words, url: address })}" target="_blank" rel="noopener">Share link on X</a>
      <button class="button ghost" type="button" data-copy="${esc(address)}">Copy link</button>
    </div>
    <script type="module" src="${asset('share.js')}"></script>`;
}

export function housePage({ row, rank, videos, site, nonce }) {
  const { house, result } = row;
  const sorted = result.scenarios.filter((s) => !s.assumed).sort((a, b) => a.points / a.maxPoints - b.points / b.maxPoints);
  const worst = sorted[0], best = sorted[sorted.length - 1];
  const title = `${row.name} scored ${result.total} / ${result.maxTotal} on BestHouse`;
  const description = `Best: ${best.title} (${best.points} / ${best.maxPoints}). Worst: ${worst.title} (${worst.points} / ${worst.maxPoints}). ${describeScenario(worst)}`;

  const cards = result.scenarios.map((s) => `
    <article class="card ${OUTCOME_WORD[s.outcome]}">
      <header><span class="icon">${ICONS[s.id] || ''}</span><h3>${esc(s.title)}</h3><span class="stamp">${s.outcome}</span></header>
      <div class="bar"><i style="width:${Math.round((s.points / s.maxPoints) * 100)}%"></i></div>
      <p class="points"><b>${s.points}</b> / ${s.maxPoints} points</p>
      <p>${esc(describeScenario(s))}</p>
    </article>`).join('');
  const videoBlock = videos.length
    ? `<section class="videos"><h2>Posted videos</h2><div class="videogrid">${videos.map((v) => (embedAddress(v)
      ? `<div class="embed"><iframe src="${esc(embedAddress(v))}" title="Video of this home on ${esc(PLATFORM_NAMES[v.platform])}" loading="lazy" allow="accelerometer; clipboard-write; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`
      : `<a class="button ghost" href="${esc(v.url)}" rel="noopener nofollow ugc" target="_blank">Watch on ${esc(PLATFORM_NAMES[v.platform] || 'the web')}</a>`)).join('')}</div></section>`
    : '';

  const plan = planSvg(house, { width: 1100 }).replace(/ width="\d+" height="\d+"/, '');

  const body = `
<section class="househead">
  <div>
    <h1>${esc(row.name)}</h1>
    <p class="facts">${factsLine(row).map(esc).join(' · ')} · storey ${house.storey}</p>
  </div>
  <div class="result">
    <p class="total"><b>${result.total}</b><span>/ ${result.maxTotal}</span></p>
    <p class="rank">${rank ? `Number <b>${rank.rank}</b> of ${rank.of} on the <a href="/">leaderboard</a>` : 'Not listed on the leaderboard (only people with this link see it)'}</p>
  </div>
</section>
<div class="replay">
  <iframe src="/play/${esc(row.code)}" title="Cartoon replay of this home's scenarios" allow="autoplay; fullscreen"></iframe>
</div>
<p class="turn">Turn your phone sideways to fill the screen.</p>
<section class="under">
  <div>
    ${chips(result)}
    ${assumedWords(result) ? `<p class="code">${assumedWords(result)}: the grey ones need a furnished 3D model, and get <a href="/rules">a fixed ${ASSUMED_SHARE * 100} %</a> of their points.</p>` : ''}
    <p class="code">Home code <code>${esc(row.code)}</code> · <a href="/api/houses/${esc(row.code)}/house.json">house.json</a></p>
  </div>
  ${shareBar(row, site)}
</section>
<section>
  <h2>What happened</h2>
  <div class="cards">${cards}</div>
</section>
${videoBlock}
<section>
  <h2>The layout</h2>
  <div class="plan">${plan}</div>
</section>
<section class="hero small">
  <h2>Think your home would do better?</h2>
  <p class="cta"><a class="button" href="/join">Add your home</a></p>
</section>`;
  return layout({ title, description, body, nonce, site, path: `/h/${row.code}`, ogImage: `/h/${row.code}/card.png` });
}

// ---------------------------------------------------------------- live replay (inside a frame on the home's page)

export function playPage({ code, nonce }) {
  return `<!doctype html>
<html lang="en" data-source="/api/play/${esc(code)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>BestHouse replay</title>
<link rel="icon" href="/static/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${asset('play.css')}">
<script type="importmap" nonce="${nonce}">
{ "imports": { "three": "/node_modules/three/build/three.module.js", "three/addons/": "/node_modules/three/examples/jsm/" } }
</script>
</head>
<body>
<canvas id="gl"></canvas>
<canvas id="frame"></canvas>
<button id="play" type="button" hidden>▶ Play</button>
<div id="tools">
  <button id="pause" type="button" disabled aria-label="Play">▶</button>
  <div id="line"><div id="marks"></div><input id="seek" type="range" min="0" max="1" step="0.05" value="0" disabled aria-label="Place in the replay"></div>
  <span id="time">0:00</span>
  <button id="sound" type="button" aria-pressed="true">Sound on</button><button id="full" type="button">Full screen</button></div>
<p id="status">Building the home…</p>
<script nonce="${nonce}">
// a big screen gets a sharper picture
if (Math.max(screen.width, screen.height) >= 1200) document.documentElement.dataset.source += '?shape=large';
</script>
<script type="module" src="${marked('/simulation/player/main.js', '../simulation/player/main.js')}"></script>
<script type="module" src="${asset('play.js')}"></script>
</body>
</html>`;
}

// ---------------------------------------------------------------- rules

export function rulesPage({ site, nonce }) {
  const rows = [
    ['toilet_dash', 'Toilet dash', TOILET.maxPoints,
      `Seconds from the farthest bed, sofa or desk to the nearest toilet, running ${TOILET.runSpeed} m per second, plus ${TOILET.doorSeconds} seconds for every door on the way.`,
      `up to ${TOILET.goodSeconds} s`, `up to ${TOILET.barelySeconds} s`, 'more'],
    ['dirty_legs', 'Dirty legs', DIRTY.maxPoints,
      `Square meters of floor dirtied walking from the front door to the nearest shower or bathtub: a trail ${DIRTY.trailWidth} m wide. Living rooms, dining rooms, bedrooms and studies count double; bathrooms, yards and balconies count nothing.`,
      `up to ${DIRTY.goodArea} m²`, `up to ${DIRTY.barelyArea} m²`, 'more'],
    ['fridge_delivery', 'Refrigerator delivery', FRIDGE.maxPoints,
      `Spare width at the tightest point on the best route from the front door to the refrigerator's place, for a refrigerator ${STANDARD_REFRIGERATOR.width} m wide and ${STANDARD_REFRIGERATOR.depth} m deep.`,
      `${FRIDGE.goodSpareCm} cm or more`, `0 to ${FRIDGE.goodSpareCm} cm`, 'does not fit'],
    ['mattress_delivery', 'Mattress delivery', MATTRESS.maxPoints,
      `The same for a king mattress, ${STANDARD_MATTRESS.length} m long and ${STANDARD_MATTRESS.thickness} m thick, carried on its edge into every bedroom. The worst bedroom counts. Doorways and corners are what stop it.`,
      'fits as it is', `up to ${MATTRESS.squeezeCm} cm too tight (bent through)`, `more than ${MATTRESS.squeezeCm} cm too tight`],
    ['daylight', 'Daylight', DAYLIGHT.maxPoints,
      'Distance daylight has to travel, around corners, to the darkest spot of the living room, dining room, kitchen, bedrooms and study. Daylight enters through outside windows and from balconies and yards, passes openings, and is stopped by ordinary doors.',
      `up to ${DAYLIGHT.goodMeters} m`, `up to ${DAYLIGHT.barelyMeters} m`, 'more, or a room with no daylight at all'],
    ['sun', 'East / west sun', SUN.maxPoints,
      `Square meters of unshaded glass facing east or west in living rooms, dining rooms, bedrooms and studies. West counts ${SUN.westFactor} times, for the hot afternoon sun. A window turned away from due east or west counts less, and nothing beyond 45°.`,
      `up to ${SUN.goodArea} m²`, `up to ${SUN.barelyArea} m²`, 'more'],
    ['aircon', 'Air-conditioner access', AIRCON.maxPoints,
      'How a technician reaches the worst-placed outdoor unit. Above the ground they start from inside the home, unless an outside corridor passes the unit.',
      `stands beside it on a balcony, in a yard, in an outside corridor, on the ground or on the roof, with ${AIRCON.workSpace} m to work`,
      `climbs through a window at least ${AIRCON.minWindow} m wide onto a ledge with a railing, or leans over the low wall of a yard or balcony with the unit within ${AIRCON.armReach} m`,
      'no railing, or out of reach'],
    ['fumes', 'Cooking fumes', FUMES.maxPoints,
      `How strong the stove's fumes still are at the drying rack and at the sofa, whichever is worse, as a percentage of their strength at the stove. Fumes thin out with distance, leak through ordinary doors at ${Math.round(FUMES.doorLeak * 100)} % strength, pass openings freely, and escape at outside windows and over the low walls of yards and balconies, but fumes that drift from there onto washing in the open air still count. A cooker hood removes ${Math.round(FUMES.hoodCatch * 100)} % at the stove.`,
      `up to ${FUMES.goodPercent} %`, `up to ${FUMES.barelyPercent} %`, 'more'],
    ['laundry_trek', 'Laundry trek', LAUNDRY.maxPoints,
      `"Hassle seconds" carrying wet washing from the washing machine to the drying rack or dryer: walking at ${LAUNDRY.walkSpeed} m per second, plus ${LAUNDRY.doorSeconds} seconds for every door, plus ${LAUNDRY.roomSeconds} seconds for every bedroom or living room entered.`,
      `up to ${LAUNDRY.goodSeconds}`, `up to ${LAUNDRY.barelySeconds}`, 'more'],
    ['drying_sun', 'Sunny laundry', DRYING.maxPoints,
      `Hours of direct sunlight a day on the washing, averaged over the year. The drying rack must stand within ${DRYING.nextTo} m of a window or an opening to the open air. Every home is tested under the same standard sun, the sun of the equator; nearby buildings are ignored.`,
      `${DRYING.goodHours} hours or more`, `${DRYING.barelyHours} to ${DRYING.goodHours} hours`, `less than ${DRYING.barelyHours} hour, or not next to a window or opening`],
  ];
  rows.push(
    ['dust_catchers', 'Dust catchers', DUST.maxPoints,
      `Needs a furnished 3D model. The open area dust can settle on, seen from above, as a percentage of the indoor floor area: beds, seats, table tops, open shelves, and everything else that does not stand straight up. The floor itself, the tops of cabinets and anything behind closed doors do not count. ${DUST.full} % or less earns every point.`,
      `up to ${DUST.good} %`, `up to ${DUST.barely} %`, 'more'],
    ['floor_legs', 'Legs on the floor', LEGS.maxPoints,
      'Needs a furnished 3D model. Number of furniture legs standing on every 10 m² of indoor floor, each at most 15 cm wide, that a cleaning robot has to go around. A solid base, such as a cupboard standing flat on the floor, is not a leg. Yards and balconies are left out.',
      `up to ${LEGS.good} per 10 m²`, `up to ${LEGS.barely} per 10 m²`, 'more'],
    ['cabinets', 'Cabinets', CABINETS.maxPoints,
      `Needs a furnished 3D model. The share of the home's volume that is storage: the outer size of every cabinet and shelf, closed or open (kitchen units, wardrobes, cupboards, chests of drawers, bookcases, wall shelves), divided by the floor of the indoor rooms times the ceiling height. ${CABINETS.full} % or more earns every point. Tables, beds, refrigerators and washing machines do not count, and yards and balconies are left out.`,
      `${CABINETS.good} % or more`, `${CABINETS.barely} % or more`, 'less'],
    ['hand_wash', 'Hand-wash trip', HAND.maxPoints,
      `Needs a furnished 3D model. Seconds to carry hand-washed undergarments and socks from a basin to the nearest drying rack: walking at ${HAND.walkSpeed} m/s, plus ${HAND.doorSeconds} seconds per door. With several basins or racks, the quickest pair counts. Without a basin, the bathtub, the shower or the kitchen sink is used. A tumble dryer does not count.`,
      `at most ${HAND.goodSeconds} s`, `at most ${HAND.barelySeconds} s`, 'longer, or no rack'],
  );
  const total = rows.reduce((sum, r) => sum + r[2], 0);
  const body = `
<section class="text">
  <h1>How scoring works</h1>
  <p>Every home is put through the same ten scenarios and four checks for furnished 3D models. Each of them measures <strong>one number on the home's worst case</strong>, compares it with two limits, and ends <span class="word good">GOOD</span>, <span class="word barely">BARELY</span> or <span class="word fail">FAIL</span>.</p>
  <p>Points inside an outcome slide with the number: FAIL earns 0 to 39 % of the scenario's points, BARELY 40 to 69 %, GOOD 70 to 100 %. The ${rows.length} criteria add up to ${total} points, which are then brought to a score out of ${TOTAL}.</p>
  <p>There is no randomness. The same layout always gets the same score, and this website works every score out again itself from the layout it is sent, so a score cannot be made up.</p>
</section>
<section>
  <div class="rules">
    ${rows.map(([id, title, points, what, good, barely, fail]) => `
    <article class="rule">
      <header><span class="icon">${ICONS[id]}</span><h2>${esc(title)}</h2><span class="pts">${points} points</span></header>
      <p>${esc(what)}</p>
      <dl>
        <div class="good"><dt>GOOD</dt><dd>${esc(good)}</dd></div>
        <div class="barely"><dt>BARELY</dt><dd>${esc(barely)}</dd></div>
        <div class="fail"><dt>FAIL</dt><dd>${esc(fail)}</dd></div>
      </dl>
    </article>`).join('')}
  </div>
</section>
<section class="text">
  <h2>One score for floor plans and 3D models</h2>
  <p>A floor plan does not show every surface, furniture leg and cabinet. The four criteria after the ten scenarios are measured only in homes sent as a <strong>furnished 3D model</strong>; the BestHouse skill counts these on the sender's computer. A criterion that cannot be measured is not left out and not zero: it gets a fixed <strong>${ASSUMED_SHARE * 100} of 100 points</strong>, the lowest BARELY, and is shown in grey.</p>
  <p><code>score = ${TOTAL} × (points earned + points assumed) ÷ ${total}</code></p>
  <p>Example: a floor plan that earns 757 points in the ten scenarios gets 757 + 4 × ${ASSUMED_SHARE * 100} = ${757 + 400 * ASSUMED_SHARE}, and ${TOTAL} × ${757 + 400 * ASSUMED_SHARE} ÷ ${total} = <strong>${Math.round((TOTAL * (757 + 400 * ASSUMED_SHARE)) / total)}</strong>. Sent as a 3D model that earns more than ${400 * ASSUMED_SHARE} points for these four, it scores higher. When a criterion is added, scores stay out of ${TOTAL}.</p>
</section>
<section class="text">
  <h2>Why no home scores 1000 easily</h2>
  <ul>
    <li>An open kitchen makes deliveries easy, but fumes reach the sofa and the clothes.</li>
    <li>A bathroom by the front door keeps floors clean, but is far from the bedrooms.</li>
    <li>A big west window lights the deepest spot, but turns the room into an oven.</li>
    <li>A drying yard behind the kitchen shortens the laundry trek, but the clothes smell of curry.</li>
    <li>A drying rack deep in the living room is handy, but the washing never sees the sun.</li>
    <li>Wide corridors ease deliveries, but push rooms apart and darken the middle.</li>
  </ul>
  <h2>What keeps the board fair</h2>
  <ul>
    <li>Homes must be realistic: doors at least ${LIMITS.minDoorWidth} m wide, bedrooms at least ${LIMITS.minRoomArea.bedroom} m², every room reachable on foot from the front door.</li>
    <li>The same layout sent twice appears once.</li>
    <li>One storey is scored, and homes up to ${SUBMIT_LIMITS.span} m across.</li>
    <li>These are rules version <code>${esc(RULES_VERSION)}</code>. When the rules change, every home is scored again.</li>
  </ul>
  <p>These are cartoon rules for fun, tuned to be fair between homes. A score is not building, safety or energy advice.</p>
</section>`;
  return layout({ title: 'BestHouse — how scoring works', description: 'The criteria, what each one measures, and the limits for GOOD, BARELY and FAIL.', body, nonce, site, path: '/rules', active: 'rules' });
}

// ---------------------------------------------------------------- how to add a home

export function joinPage({ site, nonce, repo }) {
  const install = repo
    ? `<pre><code>/plugin marketplace add ${esc(repo)}
/plugin install besthouse@besthouse-marketplace</code></pre>`
    : '<p><em>The address of the skill will be shown here once it is published.</em></p>';
  const body = `
<section class="text">
  <h1>Add your home</h1>
  <p>Homes are added with the <strong>BestHouse skill</strong> for Claude Code. Your own Claude reads the floor plan or 3D model on your computer and sends only the layout here. This website scores it and gives it a page with the cartoon.</p>
  <ol class="steps">
    <li><h3>Install the skill</h3>${install}<p>You need Claude Code, Node.js 20 or newer and Google Chrome.</p></li>
    <li><h3>Give Claude your plan</h3><p>A floor-plan picture, a 3D model file, or a <code>house.json</code> file. For example: <em>“Score this floor plan on BestHouse.”</em> Claude asks at most three questions, shows you the plan it understood, and, when you agree, sends the layout. You get the score, a place on the leaderboard and the address of your home's page. A 3D model file of your home is made on your own computer too.</p></li>
    <li><h3>Share it</h3><p>On your home's page, press <strong>Save video</strong>. Your browser makes a video file with sound, ready to post on YouTube, Facebook or X.</p></li>
    <li><h3>Link your post, if you like</h3><p>After posting on YouTube, Facebook, X, TikTok or Instagram, say <em>“Link my video to my BestHouse page”</em> and give the video's address. It then shows on your home's page.</p></li>
  </ol>
</section>
<section class="text">
  <h2>What is sent and kept</h2>
  <ul>
    <li><strong>Only the layout</strong>: rooms, doors, windows, furniture positions, which way is north, which storey, and the name you gave it. From a furnished 3D model also the size and place of each surface to dust, each furniture leg and each cabinet. The picture or 3D model you started from never leaves your computer.</li>
    <li>No account, no email address, and no record of who sent it.</li>
    <li>The name is public. Do not use a person's name or a street address.</li>
    <li>Every scored home is on the public leaderboard. Say <em>“Take my home off the leaderboard”</em> and only people with its link can see it.</li>
  </ul>
  <h2>Removing a home</h2>
  <p>When a home is sent, the skill saves an edit key beside your files. With it, say <em>“Remove my home from the BestHouse website”</em> and it is deleted here, together with its video links.</p>
</section>`;
  return layout({ title: 'BestHouse — add your home', description: 'How to put your own home on the BestHouse leaderboard, what is sent, and how to remove it.', body, nonce, site, path: '/join', active: 'join' });
}

// ---------------------------------------------------------------- save the replay as a video file

export function savePage({ row, site, nonce }) {
  const body = `
<section class="text save" data-code="${esc(row.code)}" data-name="${esc(row.name)}" data-page="${esc(`${site}/h/${row.code}`)}">
  <h1>Save the video</h1>
  <p>Your browser makes the video of <strong>${esc(row.name)}</strong> on this device: ${Math.round(videoSeconds(row.result.scenarios.filter((s) => s.cues).length))} seconds, with sound. Keep this page open and in front until it is done.</p>
  <div id="choose" class="choose">
    <button class="button" type="button" data-shape="horizontal">Horizontal<small>YouTube, Facebook, X</small></button>
    <button class="button" type="button" data-shape="vertical">Vertical<small>YouTube Shorts, Facebook Reels</small></button>
  </div>
  <div id="working" hidden><progress id="bar" max="1" value="0"></progress><p id="status" role="status">Building the home…</p></div>
  <div id="done" hidden>
    <video id="result" controls playsinline></video>
    <p class="choose"><a class="button" id="download">Download</a> <button class="button" type="button" id="send" hidden>Share…</button> <a class="button ghost" href="/save/${esc(row.code)}">Make the other shape</a></p>
    <p>Now upload the file: <a href="https://www.youtube.com/upload" target="_blank" rel="noopener">YouTube</a> · <a href="https://www.facebook.com/" target="_blank" rel="noopener">Facebook</a> · <a href="https://x.com/compose/post" target="_blank" rel="noopener">X</a></p>
  </div>
  <p><a href="/h/${esc(row.code)}">Back to the home's page</a></p>
  <canvas id="gl" hidden></canvas><canvas id="frame" hidden></canvas>
</section>
<script type="importmap" nonce="${nonce}">
{ "imports": { "three": "/node_modules/three/build/three.module.js", "three/addons/": "/node_modules/three/examples/jsm/", "mediabunny": "/node_modules/mediabunny/dist/bundles/mediabunny.min.mjs" } }
</script>
<script type="module" src="${asset('save.js')}"></script>`;
  return layout({ title: `Save the video of ${row.name}`, description: 'Make a video file of this replay in your browser.', body, nonce, site, path: `/save/${row.code}` });
}

export function messagePage({ site, nonce, title, text }) {
  const body = `<section class="text"><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a class="button" href="/">Back to the leaderboard</a></p></section>`;
  return layout({ title: `BestHouse — ${title}`, description: text, body, nonce, site, path: '/' });
}
