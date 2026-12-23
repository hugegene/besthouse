# Reading a floor-plan picture into `house.json`

Read `house-format.md` first. Then work in this order. Write numbers down as you go; do
not try to hold the whole plan in your head.

## 1. Find the scale

Use the first of these that the picture offers:

1. **Written dimensions** on the plan (for example "3600" in millimeters, or "3.6 m", or
   feet and inches: 1 foot = 0.3048 m).
2. A **scale bar** or a stated scale.
3. A stated **total floor area**: pick the scale that makes your rooms add up to it.
4. **Known objects**: an ordinary inside door is 0.8 to 0.9 m wide, a front door 0.9 to
   1.0 m, a double bed 1.5 to 1.8 m × 2.0 m, a kitchen counter 0.6 m deep, a toilet room
   at least 0.8 m wide, a bathtub 1.6 to 1.7 m long.

Say in your final message which one you used. With method 4, say that sizes are estimates.

Written dimensions may run between wall middles, inner faces or outer faces; plans rarely
say which. The difference is half a wall (5 to 10 cm) and does not matter. If the plan
states a total floor area, check that your rooms add up to about that.

If a door swing, a small label or a symbol is hard to make out, crop and enlarge that
part of the picture before deciding.

## 2. Lay out the rooms

1. Put (0, 0) at the lower-left corner of the home, where the middles of the left and
   bottom outer walls meet. x to the right, y up the page.
2. List the x positions of all vertical walls from left to right, and the y positions of
   all horizontal walls from bottom to top, measured to the **middle** of each wall. Most
   plans need only 4 to 8 numbers each way. Round to 0.05.
3. Write each room's outline from those numbers. Neighbouring rooms then share edges
   exactly, which the checker requires.
4. Give each room one of the allowed types. A corridor or hallway is `corridor`; the small
   space just inside the front door is `entry`; a store room or closet you can walk into is
   `store`; a yard, service yard or drying area is `yard`, even with walls and a grille.
   A plan cannot show wall heights, so the outer wall of every yard and balcony is taken as
   half height with no windows. Do not list windows there, even if the plan seems to show one.
5. Built-in cupboards and shafts that people cannot walk into: leave them out and let the
   neighbouring room's outline stop at their face.
6. Open-plan living, dining and kitchen: make the kitchen its own `kitchen` room and join
   it to the living room with a wide `opening` where there is no wall.

## 3. Doors, openings and windows

- A **door** is drawn as a gap in a wall with a quarter-circle swing or a short line.
  Its `at` is the middle of the gap, on the wall line.
- A gap with **no** swing is an `opening`.
- A sliding door (two overlapping thin lines) is a `door`. Use the width of one leaf.
- The **front door** is the one leading out of the home (to a corridor, lift lobby,
  staircase or the street). Its `between` is `[room, "outside"]`, and its id goes in
  `entrance`.
- **Windows** are thin double or triple lines inside an outside wall, often with no
  swing. Measure the width along the wall. Tall glass doors onto a balcony are doors, not windows.
- If a window faces a covered common corridor or sits under a deep balcony, set `shaded: true`.

## 4. Furniture and equipment

Place only what the plan shows (symbols or labels):

| Symbol or label on the plan | Fixture |
|---|---|
| Rectangle with pillows or a shaded strip at one end; BED | `bed` (the pillow end is the back) |
| Oval or D-shape with a small tank; WC, TOILET | `toilet` (the tank is the back) |
| Square with a cross or a shower head, or a corner quarter-circle; SHR, SHOWER | `shower` |
| Long rounded rectangle in a bathroom; BATH, TUB | `bathtub` |
| Small basin in a bathroom; WHB, BASIN, VANITY | `sink` |
| Four circles; HOB, COOKER, STOVE, RANGE | `stove` |
| Basin in a kitchen counter; SINK | `kitchen_sink` |
| Rectangle marked REF, FR, F, FRIDGE in a kitchen | `refrigerator` |
| Square marked WM, W, WASHER | `washing_machine` |
| Square marked D, DRYER, TD | `dryer` |
| Lines or a frame marked DRYING, RACK, CLOTHES, AIRER | `drying_rack` |
| Clothes rack, drying area | `drying_rack` where the plan shows it; its distance to a window or opening and the side it faces decide the sunny laundry |
| Several parallel lines just outside a yard wall or window | `drying_rack` with `"room": "outside"` (drying rods) |
| SOFA, COUCH, SETTEE | `sofa` |
| TABLE, DINING | `dining_table` |
| DESK, STUDY TABLE | `desk` |
| TV, a thin rectangle against a wall facing the sofa | `tv` |
| WARDROBE, WR, a deep rectangle against a bedroom wall | `wardrobe` |
| Small rectangle outside a wall marked AC, A/C, CU or "ledge" | `aircon_outdoor_unit` with `"room": "outside"`. Enlarge it: a double line round the open sides is a railing, so add `"railing": true` and the `"ledge"` corners |

Anything else (rugs, plants, side tables, counters) is left out.

If a kitchen is drawn with a counter but no stove symbol, put the `stove` on the counter
away from the sink, and say you assumed it. Do not invent a drying rack: ask where
laundry is dried, or leave it out.

## 5. North

Find the north arrow. `north` = 360 − (the clockwise angle from "up the page" to the
arrow), so: arrow up 0, arrow right 270, arrow down 180, arrow left 90. No arrow and no answer from
the person: leave `north` out. The side with the most window is then taken to face north.

## 6. Draw it and compare

Run `preview.mjs` and look at the picture next to the original plan. Check, one by one:

- the number of rooms and which room touches which;
- every door: is it on the right wall, between the right two rooms;
- the front door position;
- windows on outside walls only, on the right side of the home;
- each fixture in the right room, against the right wall, facing the right way.

Fix and redraw. Then show the preview to the person.

## Common mistakes

- **Mirrored plan**: y grows *up* the page. A room at the top of the picture has the
  largest y values.
- **Forgotten wall**: two rooms that share an edge are separated by a wall along the whole
  edge. If they are really one open space, add an `opening`.
- **Door not on the edge**: `at` must lie on the line the two rooms share, not inside a room.
- **Overlapping rooms**: caused by measuring one room to the inside of a wall and its
  neighbour to the outside. Use the wall middle for both.
- **Furniture in a doorway**: a person needs a 0.5 m gap. Move the piece just far enough
  and say so; the checker names the piece when a room cannot be reached.
