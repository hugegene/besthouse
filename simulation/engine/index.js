// The scenario engine: runs every scenario on a house and adds up the score.
// It uses no randomness, so the same house.json always gives the same result.

import { scoreToiletDash } from './toiletDash.js';
import { scoreDirtyLegs } from './dirtyLegs.js';
import { scoreFridgeDelivery } from './fridgeDelivery.js';
import { scoreMattressDelivery } from './mattressDelivery.js';
import { scoreDaylight } from './daylight.js';
import { scoreSun } from './sun.js';
import { scoreAircon } from './aircon.js';
import { scoreFumes } from './fumes.js';
import { scoreLaundryTrek } from './laundryTrek.js';
import { scoreDryingSun } from './dryingSun.js';
import { scoreDustCatchers, scoreFloorLegs } from './cleaning.js';
import { scoreCabinets } from './storage.js';
import { scoreHandWash } from './handWash.js';

// Change this name whenever a score or an animation could come out differently, and add the old name to
// OLDER_RULES: the website then scores every home it keeps again, by itself.
export const RULES_VERSION = 'season-0-draft-13';
export const OLDER_RULES = ['season-0-draft-1', 'season-0-draft-2', 'season-0-draft-3', 'season-0-draft-4', 'season-0-draft-5', 'season-0-draft-6', 'season-0-draft-7', 'season-0-draft-8', 'season-0-draft-9', 'season-0-draft-10', 'season-0-draft-11', 'season-0-draft-12'];

// Every criterion, in the order they are shown: ten scenarios, then what a
// furnished 3D model tells about cleaning, storage and washing by hand
// (those four are animated only when they were measured). Each is worth 100 points.
export const SCENARIOS = [
  scoreToiletDash, scoreDirtyLegs, scoreFridgeDelivery, scoreMattressDelivery, scoreDaylight,
  scoreSun, scoreAircon, scoreFumes, scoreLaundryTrek, scoreDryingSun, scoreDustCatchers, scoreFloorLegs,
  scoreCabinets, scoreHandWash,
];

// The total is always out of 1000, however many criteria there are:
//
//   total = 1000 x (points earned + points assumed) / (100 x number of criteria)
//
// A criterion that cannot be measured from what was sent (a floor plan shows no furniture legs)
// is not left out and not zero: it gets a fixed ASSUMED_SHARE of its points and is marked
// `assumed`. So all homes share one leaderboard, and new criteria never change the "/ 1000".
export const TOTAL = 1000;

export function scoreHouse(house) {
  const scenarios = SCENARIOS.map((run) => run(house));
  return {
    rulesVersion: RULES_VERSION,
    scenarios,
    total: Math.round((TOTAL * scenarios.reduce((sum, s) => sum + s.points, 0)) / scenarios.reduce((sum, s) => sum + s.maxPoints, 0)),
    maxTotal: TOTAL,
  };
}
