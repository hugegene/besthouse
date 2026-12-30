# Reading a 3D model into `house.json`

Read `house-format.md` first.

## 1. Run the importer

```bash
node "<skill folder>/scripts/import.mjs" <model file> --out besthouse-out/import
```

It reads `.glb .gltf .obj .fbx .dae .stl .ply .3ds` and writes three files:

| File | What it holds |
|---|---|
| `import-report.json` | Size in meters, the guessed unit and "up" axis, warnings, the named objects with plan position and size, and two horizontal cuts through the model as line pieces. |
| `import-top.png` | The model seen from above with everything above 2 m cut away, on a 1 m grid with coordinates. Taller things are shaded darker, so furniture shows even in a model without colours. |
| `import-plan.png` | The two cuts drawn as a plan: thick orange lines at 0.3 m above the floor, thinner dark lines at 1.2 m drawn over them. |

Plan coordinates in all three: meters, (0, 0) at the lower-left corner of the model seen
from above, x to the right, y up the page. Use the same coordinates in `house.json`.

## 2. Sanity checks before reading anything else

Look at the printed summary and at `import-top.png`.

- **Size**: a home is usually 5 to 25 m across and 2.4 to 3.5 m tall per storey. If the size
  is absurd, the unit guess was wrong: run again with `--scale` (meters per file unit:
  `0.001` millimeters, `0.01` centimeters, `0.0254` inches, `0.3048` feet, `1` meters).
- **Up axis**: if the picture shows the home from the side (a tall thin shape, or
  furniture seen in profile), run again with `--up z` or `--up y`.
- **Several storeys**: if the model is taller than about 4.5 m the report warns. Run again
  with `--floor <meters above the lowest point>` to cut the storey you want. One storey
  is simulated: choose the main living storey and tell the person.
- **A site model** (garden, street, neighbours): only the home itself goes into `house.json`.

## 3. Read the walls from the cuts

In `import-plan.png`:

- A **wall** shows as **two parallel dark lines with orange edges** a wall-thickness apart
  (0.1 to 0.3 m): it exists at both heights. Use the **middle** between the two lines as
  the room edge.
- A **gap in both colours** is a door or an opening. Its width is the gap. Whether it has
  a leaf cannot always be seen: use `door` for gaps up to 1.2 m between rooms and
  `opening` for wider ones, unless the top picture shows a door leaf. The top picture
  shows the wall above a door as a dark bar across the gap; an opening that runs to the
  ceiling has no bar.
- A stretch of wall that is **orange only** (often with one or two thin dark lines of glass
  between) is a **window**: there is wall under it at 0.3 m but none at 1.2 m. Width =
  the length of the orange-only stretch. A window that starts at the floor shows as thin
  dark glass lines in a gap. For sill and head heights use the defaults unless object
  names or sizes say otherwise.
- Closed **orange-only** shapes inside rooms are low furniture (beds, sofas, toilets).
  Shapes in both colours are tall furniture (wardrobes, refrigerators).

The exact line pieces are in `cutLow` and `cutHigh` in the report (each piece is
`[[x1, y1], [x2, y2]]`, longest first) when you need precise numbers.

## 4. Find the furniture

`objects` in the report lists named parts: `name`, `at` (middle, on the plan), `size`
(width and depth on the plan), `bottom` and `top` (heights above the floor). Match names
such as "Bed", "WC", "Toilet", "Sofa", "Fridge", "Hob", "Washer", "AC" to fixture types.
Models from different programs name things differently or not at all; when names do not
help, use the top picture and typical sizes (see the table in `house-format.md`).

For `rotation`: the front of a fixture usually faces away from the wall it stands against.

## 5. Write `house.json`, draw it, compare

Follow steps 2 to 6 of `reading-plans.md` (rooms from wall middles, doors, windows,
fixtures, north, preview). Compare your preview with `import-top.png`: both use the same
grid, so each room corner, door and piece of furniture should sit at the same coordinates.

The outer walls of a yard or balcony are half height with no windows unless the model shows
full walls there: then add `"walls": "full"` to that room and list its windows.

A 3D model almost never says where north is or which storey the home is on: ask. Without an
answer about north, leave `north` out: the side with the most window is taken to face north.

## 6. List the cabinets, then count what there is to clean

If the model is furnished, write every cabinet and shelf, closed or open, into `cabinets` in `house.json` (format in
`house-format.md`). Their share of the home's volume is
scored and more is better, so write their real sizes and nothing else:

- **Counts:** storage, closed or open: kitchen base, wall and tall units, wardrobes (also those that are
  already in `fixtures`), cupboards, chests of drawers, bedside, shoe, television and bathroom cabinets,
  bookcases, open shelving, shoe racks and wall shelves.
- **Does not count:** tables, desks without a cabinet, beds, sofas, refrigerators,
  ovens, washing machines, anything in a yard or on a balcony.
- **Open shelves:** the box runs from the lowest to the highest part of the unit. For a single wall
  board, or when the top board is open above, let the box end 0.3 m over that board.
- **One cabinet is one separately drawn body**, however many doors or drawers it has. A kitchen
  run drawn as one body is one cabinet; six units side by side are six.

Start from `storageNames` in the report: things named like a cabinet or shelf, ready to copy (add `room`).
Take out what is not a cabinet, and add the ones with other names, from `objects` and the pictures.
Cabinets on the wall do not show in the lower cut. Example: `{"name": "Wall_Cabinet_3", "at": [6.2, 0.2],
"size": [0.6, 0.35], "bottom": 1.4, "top": 2.1}` becomes `{"room": "kitchen", "at": [6.2, 0.2],
"size": [0.6, 0.35], "bottom": 1.4, "top": 2.1}`. No cabinets at all: write `"cabinets": []`.

If the model is furnished, run `scripts/measure.mjs <house.json> <model file>` once the rooms are
final (see `SKILL.md`). It works from shapes, not names, so `.stl` and `.ply` files work too.
It also checks each listed cabinet and prints the ones it left out and why: correct a wrong position
or size and run it again, but do not bend the numbers to get one accepted.

## Honest limits

- Tested with `.glb`, `.obj`, `.stl` and `.ply` files. The other formats (`.gltf`, `.fbx`,
  `.dae`, `.3ds`) are read by the same library but have not been tried; if one fails, say
  so and ask for a `.glb` export or a plan picture.
- `.stl` and `.ply` files hold one nameless shape, so the `objects` list is empty: read the
  furniture from the two pictures.
- Compressed glTF files (Draco or Meshopt) and textures that fail to load are not handled;
  shapes still load when only textures are missing.
- Curved walls appear as many short pieces; draw them as a few straight edges.
