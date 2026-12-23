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

export const RULES_VERSION = 'season-0-draft-4';

// The ten scenarios, in the order they appear in the video. Each is worth 100 points, 1000 together.
export const SCENARIOS = [
  scoreToiletDash, scoreDirtyLegs, scoreFridgeDelivery, scoreMattressDelivery, scoreDaylight,
  scoreSun, scoreAircon, scoreFumes, scoreLaundryTrek, scoreDryingSun,
];

export function scoreHouse(house) {
  const scenarios = SCENARIOS.map((run) => run(house));
  return {
    rulesVersion: RULES_VERSION,
    scenarios,
    total: scenarios.reduce((sum, s) => sum + s.points, 0),
    maxTotal: scenarios.reduce((sum, s) => sum + s.maxPoints, 0),
  };
}
