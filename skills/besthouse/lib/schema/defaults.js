// Shared constants for the house.json format: allowed room and fixture types,
// default sizes, and the standard objects the benchmark delivers into every house.
// All lengths are meters.

export const SCHEMA_ID = 'besthouse/1';

export const ROOM_TYPES = [
  'bedroom', 'bathroom', 'kitchen', 'living', 'dining', 'corridor',
  'study', 'store', 'yard', 'balcony', 'utility', 'entry',
];

// Open-air spaces that belong to the home. Fumes blow away there, daylight is full, and
// an air-conditioner technician can stand there.
export const OUTDOOR_ROOM_TYPES = new Set(['yard', 'balcony']);

// Rooms where people sit or sleep: dirt, glare and heat matter most here.
export const CLEAN_ROOM_TYPES = new Set(['living', 'dining', 'bedroom', 'study']);

// Fixture footprint sizes: [width, depth, height].
// A fixture's `at` is the center of its footprint. With `rotation` 0 the width runs
// along the plan's x axis, the depth along the plan's y axis, and the front of the
// fixture faces the plan's -y direction ("down" on the drawing). `rotation` turns the
// fixture counter-clockwise, in degrees.
export const FIXTURE_SIZES = {
  bed: [1.6, 2.0, 0.55],
  sofa: [2.0, 0.9, 0.85],
  desk: [1.2, 0.6, 0.75],
  dining_table: [1.4, 0.8, 0.75],
  tv: [1.2, 0.35, 1.0],
  wardrobe: [1.2, 0.6, 2.0],
  toilet: [0.4, 0.65, 0.8],
  shower: [0.9, 0.9, 2.0],
  bathtub: [0.75, 1.6, 0.55],
  sink: [0.5, 0.4, 0.85],
  refrigerator: [0.9, 0.75, 1.8],
  stove: [0.6, 0.6, 0.9],
  kitchen_sink: [0.8, 0.6, 0.9],
  cooker_hood: [0.6, 0.5, 0.3],
  washing_machine: [0.6, 0.6, 0.85],
  dryer: [0.6, 0.6, 0.85],
  drying_rack: [1.5, 0.6, 1.5],
  aircon_outdoor_unit: [0.8, 0.35, 0.6],
  equipment: [0.6, 0.6, 0.9], // anything else that stands on the floor: a treadmill, a piano, a water heater
};

// Fixtures that do not stand on the floor, so people can walk under or past them.
// A walk-in shower is on this list because people step through it.
export const NON_BLOCKING_FIXTURES = new Set(['cooker_hood', 'aircon_outdoor_unit', 'shower']);

// Where residents spend time: the toilet dash starts from the farthest of these.
export const SEAT_FIXTURES = new Set(['bed', 'sofa', 'desk']);

export const DEFAULTS = {
  ceilingHeight: 2.6,
  doorHeight: 2.0,
  windowSill: 0.9,
  windowHead: 2.1,
  parapetHeight: 1.1, // the outer wall of a yard or balcony
};

// Standard objects every house is tested with, so results are comparable.
export const STANDARD_REFRIGERATOR = { width: 0.9, depth: 0.75, height: 1.8 };
// A king mattress, carried standing on its long edge.
export const STANDARD_MATTRESS = { length: 2.0, width: 1.8, thickness: 0.3 };

// Realism limits used by the checker.
export const LIMITS = {
  minDoorWidth: 0.6,
  maxDoorWidth: 6.0,
  minRoomArea: { bedroom: 5.0, bathroom: 1.5, kitchen: 3.0, living: 8.0 },
  minHouseArea: 15,
  maxHouseSpan: 60,
};
