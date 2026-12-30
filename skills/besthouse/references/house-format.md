# The `house.json` format

One file describes one home: its rooms, doors, windows and furniture, seen from above.
All lengths are **meters**. Complete examples: `../examples/flat-good.json`,
`../examples/flat-barely.json`, `../examples/flat-fail.json`.

## Coordinates

```
        y (up the page)
        ^
      8 +-----------+-----------+
        |  bed1     |   bed2    |      Put (0, 0) at the lower-left outer corner
      4 +-----+-----+-----------+      of the plan. x grows to the right, y grows
        |  living   |  kitchen  |      up the page. Angles turn counter-clockwise.
      0 +-----------+-----------+--> x
        0           6          10
```

- Draw every room to the **middle of its walls**. Wall thickness is not written down.
  So (0, 0) is where the middles of the left and bottom outer walls meet.
- Two rooms that share a wall must share that edge **exactly** (the same numbers).
  Rooms must not overlap, and there must be no slivers between them.
- A corner of one room may lie part-way along another room's edge (a T-junction, as where
  the wall between two bedrooms meets the living room). No extra corner is needed there.
- Round to 5 cm (0.05). Finer precision is not needed.

## A small complete example

```json
{
  "schema": "besthouse/1",
  "units": "meters",
  "name": "Studio flat",
  "north": 0,
  "storey": 4,
  "entrance": "front",
  "levels": [{
    "id": "main",
    "ceilingHeight": 2.6,
    "rooms": [
      {"id": "living", "type": "living", "outline": [[0, 0], [5, 0], [5, 4], [0, 4]]},
      {"id": "kitchen", "type": "kitchen", "outline": [[5, 0], [8, 0], [8, 4], [5, 4]]},
      {"id": "bath", "type": "bathroom", "outline": [[5, 4], [8, 4], [8, 6], [5, 6]]},
      {"id": "bed", "type": "bedroom", "outline": [[0, 4], [5, 4], [5, 7.5], [0, 7.5]]}
    ],
    "doors": [
      {"id": "front", "between": ["living", "outside"], "at": [1, 0], "width": 0.9},
      {"id": "kitchen_opening", "kind": "opening", "between": ["living", "kitchen"], "at": [5, 2], "width": 2.4},
      {"id": "bed_door", "between": ["living", "bed"], "at": [2.5, 4], "width": 0.8},
      {"id": "bath_door", "between": ["bed", "bath"], "at": [5, 5], "width": 0.7}
    ],
    "windows": [
      {"room": "living", "at": [0, 2], "width": 1.8},
      {"room": "bed", "at": [2.5, 7.5], "width": 1.5},
      {"room": "kitchen", "at": [8, 2], "width": 1.0, "sill": 1.1}
    ],
    "fixtures": [
      {"type": "sofa", "room": "living", "at": [3.0, 0.5], "rotation": 180},
      {"type": "bed", "room": "bed", "at": [1.0, 6.4], "rotation": 0},
      {"type": "toilet", "room": "bath", "at": [7.6, 5.6], "rotation": 0},
      {"type": "shower", "room": "bath", "at": [5.5, 5.5], "rotation": 0},
      {"type": "stove", "room": "kitchen", "at": [7.65, 1.0], "rotation": 90},
      {"type": "refrigerator", "room": "kitchen", "at": [7.55, 3.5], "rotation": 90},
      {"type": "washing_machine", "room": "kitchen", "at": [5.5, 0.35], "rotation": 180},
      {"type": "drying_rack", "room": "living", "at": [0.6, 3.2], "rotation": 90},
      {"type": "aircon_outdoor_unit", "room": "outside", "at": [-0.25, 3.3], "rotation": 270, "mount": "bracket"}
    ]
  }]
}
```

## Top-level fields

| Field | Meaning |
|---|---|
| `schema` | Always `"besthouse/1"`. |
| `units` | Always `"meters"`. |
| `name` | A short name shown on the preview. Do not use a person's name or a street address unless asked; a unit number alone is fine. |
| `north` | The compass bearing that the plan's **up** direction points to, 0 to 359. North arrow points up: `0`. North arrow points to the right: `270` (up is west). Points down: `180`. Points left: `90` (up is east). In general: `360 −` (clockwise angle from "up" to the north arrow). Leave it out when it is not known: the scripts then take the side with the most window and open yard or balcony edge to face north. |
| `storey` | Which storey the home is on. `1` is the ground. Whole number. |
| `entrance` | The `id` of the front door: a door between a room and `"outside"`. |
| `levels` | A list with **one** level (one storey is simulated). A level has `id` (any short word, for example `"main"`), `ceilingHeight` (meters, default 2.6; it only affects the 3D model), and the four lists below: `rooms`, `doors`, `windows`, `fixtures`. |

## Cleaning (written by a script, never by hand)

`cleaning` stands beside `levels` and exists only for homes read from a furnished 3D model.
`scripts/measure.mjs` writes it: `dust` (m² of open surface that dust can settle on, without the floor
and the tops of the listed cabinets), `surfaces` (the bigger pieces of it, each with `room`, `at`, `height`, `area` in m², and
`slanted` when it slopes) and `legs` (each with `room`, `at`, `size` in meters).

## Cabinets and shelves (only for a furnished 3D model)

`cabinets` stands beside `levels` too. You write the list from the 3D model (see
`reading-3d-models.md`), and `scripts/measure.mjs` checks it and takes out what the model does
not show. `[]` means you looked and there are none. Never write it for a floor plan.

`{"room": "kitchen", "at": [6.2, 0.3], "size": [0.6, 0.6], "bottom": 0, "top": 0.9}`

`at` is the middle and `size` the extent along x and y on the plan (not turned, unlike a
fixture); `bottom` and `top` are heights above the floor. All in meters. The script adds
`"open": true` to open shelves; you do not need to.

## Rooms

`{"id": "bed1", "type": "bedroom", "outline": [[x, y], ...]}`

- `outline`: the corners in order around the room, clockwise or counter-clockwise. Do not
  repeat the first corner at the end. L-shaped rooms are fine.
- `type` is one of: `bedroom`, `bathroom`, `kitchen`, `living`, `dining`, `corridor`,
  `study`, `store`, `yard`, `balcony`, `utility`, `entry`.
- `yard` and `balcony` are open-air spaces that belong to the home: fumes blow away
  there, daylight is full, and a technician can stand there. Use `yard` for a space the
  plan calls a yard, service yard, terrace or drying area, even when it has walls and a
  grille; use `utility` for a closed room with ordinary windows or none.
- The outer edges of a yard or balcony are always half-height walls (1.1 m), open above, with
  no windows; a window placed there is ignored. The one exception: when you read the home
  from a **3D model** and it shows full walls there, add `"walls": "full"` to that room and
  list its windows. Never do this from a plan picture.
- A toilet-only room is a `bathroom`. A combined living and dining room is one `living` room.
- Minimum sizes the checker accepts: bedroom 5 m², bathroom 1.5 m², kitchen 3 m², living 8 m².

## Doors and openings

`{"id": "bed1_door", "between": ["hall", "bed1"], "at": [3.6, 5.05], "width": 0.9, "height": 2.0, "kind": "door"}`

- **Every edge between two rooms is a solid wall unless a door or opening is put on it.**
- `at` is the middle of the door, on the edge the two rooms share. `width` is the clear
  width (0.6 to 6 m). `height` is optional (default 2.0).
- Which way a door swings is not recorded.
- `kind`: `"door"` (default) has a leaf that can close. `"opening"` is a gap with no leaf:
  an archway, or the open side of an open-plan kitchen. For an open-plan space, split it
  into rooms and join them with one wide `opening` covering the open part of the edge.
- `between`: the two room ids, or one room id and `"outside"` for an outside door.
- Every room must be reachable from the front door through doors and openings.
- A glass door onto a balcony or yard is a `door` between the room and the balcony or yard.

## Windows

`{"room": "living", "at": [0, 2.2], "width": 2.0, "sill": 0.9, "head": 2.1, "shaded": false}`

- `at` is the middle of the window, on an edge of its room. `width` in meters.
- `sill` and `head` are the heights of the bottom and top of the glass above the floor
  (defaults 0.9 and 2.1). A floor-to-ceiling window has `sill: 0`.
- `shaded: true` when a deep overhang, a balcony above or fixed fins keep low sun off it.
- Only windows to the open air (or onto the home's own balcony or yard) bring daylight.

## Fixtures (furniture and equipment)

`{"type": "bed", "room": "bed1", "at": [1.3, 6.95], "rotation": 0}`

- `at` is the middle of the fixture's footprint. It must be inside its room.
- `rotation` in degrees, counter-clockwise. At `0` the **front** of the fixture faces down
  the page (toward −y) and its width runs left to right. `90`: the front faces right.
  `180`: the front faces up. `270`: the front faces left.
- The **front** is the side a person uses, which is nearly always the side facing into the
  room, away from the wall the fixture stands against: the foot end of a bed; the side
  you sit down from on a sofa or toilet; the chair side of a desk; the door side of a
  refrigerator, wardrobe, washing machine or dryer; where you stand at a stove, sink or
  basin; the screen side of a television; the side you step in from for a shower or
  bathtub. For a dining table or drying rack either long side will do. For an
  air-conditioner outdoor unit it is the fan side, facing away from the building. When
  the plan does not show it, choose the side with the most free floor.
- `size` (optional): `[width, depth, height]`. Write it only when the plan clearly draws
  the piece 10 cm or more different from the default below. Furniture sizes do not change
  the two delivery scenarios, which always use the standard refrigerator and mattress.

| `type` | Default width × depth × height | Notes |
|---|---|---|
| `bed` | 1.6 × 2.0 × 0.55 | Needed (or a sofa or desk) for the toilet dash. |
| `sofa` | 2.0 × 0.9 × 0.85 | |
| `desk` | 1.2 × 0.6 × 0.75 | |
| `dining_table` | 1.4 × 0.8 × 0.75 | |
| `tv` | 1.2 × 0.35 × 1.0 | |
| `wardrobe` | 1.2 × 0.6 × 2.0 | |
| `toilet` | 0.4 × 0.65 × 0.8 | Needed for the toilet dash. |
| `shower` | 0.9 × 0.9 × 2.0 | A shower or bathtub is needed for dirty legs. |
| `bathtub` | 0.75 × 1.6 × 0.55 | |
| `sink` | 0.5 × 0.4 × 0.85 | Bathroom basin. |
| `refrigerator` | 0.9 × 0.75 × 1.8 | Needed for the refrigerator delivery. |
| `stove` | 0.6 × 0.6 × 0.9 | Needed for cooking fumes. |
| `cooker_hood` | 0.6 × 0.5 × 0.3 | Put it at the same `at` as the stove. |
| `kitchen_sink` | 0.8 × 0.6 × 0.9 | |
| `washing_machine` | 0.6 × 0.6 × 0.85 | Needed for the laundry trek. |
| `dryer` | 0.6 × 0.6 × 0.85 | Counts as the drying spot when there is no drying rack. |
| `drying_rack` | 1.5 × 0.6 × 1.5 | Where clothes hang to dry. For rods outside a window or low wall use `"room": "outside"`, within 1 m of the room. |
| `equipment` | 0.6 × 0.6 × 0.9 | Anything else that stands on the floor and has no word here, such as a treadmill, a piano or a water heater. Give its `size`. It is drawn as a blue block and people walk around it. |
| `aircon_outdoor_unit` | 0.8 × 0.35 × 0.6 | See below. |

Furniture must leave a way through: a person needs a gap at least 0.5 m wide. If the plan
shows a piece of furniture across a doorway (plans are often drawn that way), move it
just far enough to leave that gap, and tell the person which piece you moved. The checker
reports a room nobody can walk into and names the furniture near its door. Movers in the
two delivery scenarios ignore furniture: only walls and doors stop them.

### The air-conditioner outdoor unit

- Standing in a yard or on a balcony: `"room": "<that room's id>"`.
- Hanging on the outside of the building: `"room": "outside"` and `at` a point just outside
  the wall (within 1.5 m of it). Optional `"mount"`: `"ledge"`, `"bracket"`, `"ground"`,
  `"roof"` or `"corridor"` (it stands in an outside corridor people can walk along). With `"ground"` or `"roof"`, or on storey 1, a technician can simply walk up to it.
- `"railing": true` when the plan draws a railing or low wall round the ledge (often a double
  line on its open sides). Above the ground, a unit outside without one is a FAIL, unless it
  can be reached over the low wall of a yard or balcony.
- `"ledge": [[x, y], ...]` (optional): the corners of the ledge as drawn. Without it a ledge
  with a railing is taken as 2.4 m wide and about 1 m deep. A window of the home must open
  onto the ledge.
- If the home has several units, list them all; the worst one is filmed.

## What the checker insists on

Errors (must be fixed): unknown types, a room with no door, a room nobody can walk into
because furniture blocks the way, rooms that overlap, doors or windows that are not on a
room edge, a fixture outside its room, a door narrower than 0.6 m, a home
smaller than 15 m² or wider than 60 m.

Warnings (allowed, but the scenario named scores zero): no toilet, no bed or sofa, no
shower, no refrigerator, no stove, no washing machine, no drying spot, no bedroom.
