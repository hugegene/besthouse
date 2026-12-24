// The words to post with the video: a title, a short description and hashtags.
// `site` is the address of the benchmark website, once there is one.

const WORD = { GOOD: 'good', BARELY: 'barely', FAIL: 'fail', ASSUMED: 'not measured, points assumed' };
const MARK = { GOOD: '✅', BARELY: '😬', FAIL: '❌', ASSUMED: '❔' };

export function captionText(house, result, site = null) {
  const known = result.scenarios.filter((s) => !s.assumed);
  const sorted = known.slice().sort((a, b) => a.points / a.maxPoints - b.points / b.maxPoints);
  const worst = sorted[0], best = sorted[sorted.length - 1];
  const fails = result.scenarios.filter((s) => s.outcome === 'FAIL').length;
  const mood = result.total >= 800 ? 'This home nails it.' : result.total >= 500 ? 'This home just about survives a normal day.' : 'This home does not survive a normal day.';
  const lines = [
    `My home scored ${result.total} / ${result.maxTotal} on BestHouse 🏠`,
    '',
    mood + (fails ? ` ${fails} of ${known.length} everyday tests failed.` : ''),
    `Best: ${best.title} (${best.points} / ${best.maxPoints}). Worst: ${worst.title} (${worst.points} / ${worst.maxPoints}).`,
    '',
    ...result.scenarios.map((s) => `${MARK[s.outcome]} ${s.title}: ${WORD[s.outcome]}, ${s.points} / ${s.maxPoints}`),
    '',
    site ? `Can your home beat it? ${site}` : 'Can your home beat it?',
    'A cartoon for fun, not building, safety or energy advice.',
    '',
    '#besthouse #floorplan #homedesign #housetour #interiordesign',
  ];
  return lines.join('\n') + '\n';
}
