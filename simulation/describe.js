// One plain sentence per scenario, saying what was measured. Used by the score table, the
// caption and the website.

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

const ROOM_WORDS = { living: 'living room', dining: 'dining room' };

export function describeScenario(s) {
  const m = s.measured || {};
  if (m.reason) return `${upper(m.reason)}.`;
  switch (s.id) {
    case 'toilet_dash':
      return `${m.seconds} seconds from the ${m.from.type} in "${m.from.room}" to the nearest toilet: ${m.meters} m and ${plural(m.doors, 'door')}.`;
    case 'dirty_legs':
      return `${m.squareMeters} m² of floor dirtied on the ${m.meters} m walk from the front door to the shower.`;
    case 'fridge_delivery': {
      const spot = m.tightSpot || {};
      const where = spot.door ? `the door "${spot.door}"${spot.doorWidth ? ` (${spot.doorWidth} m wide)` : ''}` : spot.room ? `a tight spot in "${spot.room}"` : 'the tightest spot';
      return m.fits
        ? `The refrigerator gets to the kitchen with ${m.spareCm} cm to spare at ${where}.`
        : `The refrigerator is ${Math.abs(m.spareCm)} cm too wide for ${where}.`;
    }
    case 'mattress_delivery': {
      const spot = m.tightSpot || {};
      const where = spot.door ? `at the door "${spot.door}"` : spot.room ? `in "${spot.room}"` : 'on the way';
      if (m.spareCm >= 0) return `A king mattress reaches every bedroom; the tightest moment, ${where}, still has ${m.spareCm} cm to spare.`;
      return `A king mattress is ${Math.abs(m.spareCm)} cm too tight ${where} on the way into "${m.bedroom}"${s.outcome === 'BARELY' ? ', so it has to be bent through' : ''}.`;
    }
    case 'daylight':
      return `The darkest spot, in the ${ROOM_WORDS[m.roomType] || m.roomType || 'room'} "${m.room}", is ${m.meters} m from daylight.`;
    case 'sun':
      return m.squareMeters > 0
        ? `${m.squareMeters} m² of unshaded glass faces the low east or west sun (west counts one and a half times).`
        : 'No unshaded glass faces the low east or west sun.';
    case 'aircon':
      return m.units > 0 ? `To reach the outdoor unit, the technician ${m.how}.` : `No outdoor unit is listed; ${m.how}.`;
    case 'fumes':
      return `${m.percent} % of the stove's fumes reach the ${m.reaches}${m.hood ? ', even with a cooker hood' : ''}.`;
    case 'laundry_trek': {
      const through = m.roomsCrossed && m.roomsCrossed.length ? `, through ${list(m.roomsCrossed.map((r) => `"${r}"`))}` : '';
      return `${m.seconds} hassle seconds from the washing machine to the drying spot: ${m.meters} m and ${plural(m.doors, 'door')}${through}.`;
    }
    case 'drying_sun':
      return m.nextTo
        ? `The washing hangs ${m.nextTo === 'open air' ? 'in the open air' : `next to ${m.nextTo === 'window' ? 'a window' : 'an opening'}`} and gets ${m.hours} hours of direct sun a day.`
        : `The washing hangs ${m.metersToOpening === null ? 'in a room with no window or opening to the open air' : `${m.metersToOpening} m from the nearest window or opening`}, too far for direct sun to dry it.`;
    case 'dust_catchers':
      return `Dust can settle on ${m.squareMeters} m² of open surfaces, ${m.percent} % of the home's ${m.floorSquareMeters} m² of floor.`;
    case 'floor_legs':
      return m.count > 0 ? `A cleaning robot has to go around ${plural(m.count, 'leg')}, ${m.perTen} on every 10 m² of floor; most of them (${m.inRoom}) in "${m.room}".` : 'Nothing stands on legs, so a cleaning robot only has to go around whole pieces of furniture.';
    case 'cabinets':
      return m.count > 0 ? `${m.percent} % of the home's volume is storage: ${plural(m.count, 'cabinet')}${m.open ? ` and shelves (${m.open} open)` : ''}, ${m.cubicMeters} m³ in a home of ${m.homeCubicMeters} m³.` : 'No cabinets or shelves at all: everything this home owns lies around.';
    case 'hand_wash': {
      const where = { sink: 'basin', kitchen_sink: 'kitchen sink' }[m.washedAt] || m.washedAt;
      return `${m.seconds} seconds to carry hand-washed socks from the ${where} in "${m.from}" to the nearest drying rack${m.to === 'outside' ? ' outside' : ` in "${m.to}"`}: ${m.meters} m and ${plural(m.doors, 'door')}.`;
    }
    default:
      return '';
  }
}
