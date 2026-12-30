---
name: besthouse
description: Reads a home's floor plan or 3D model, makes a 3D model file (.glb) of it, sends the layout to the BestHouse website, and gets back a score out of 1000 and a page with a funny cartoon replay (40 to 55 seconds, can be saved as a video) of ten everyday scenarios plus a place on the public leaderboard (toilet dash, dirty legs, refrigerator delivery, mattress delivery, daylight, east/west sun, air-conditioner repair, cooking fumes, laundry trek, sunny laundry). Use when someone shares a floor-plan picture, a house.json file or a 3D model (.glb .gltf .obj .fbx .dae .stl .ply .3ds) of a home and wants it scored, simulated, roasted, compared, turned into a 3D model, or made into a BestHouse video.
compatibility: Needs Node.js 20 or newer and Google Chrome or Chromium on the computer where the commands run, and an internet connection to the BestHouse website.
---

# BestHouse

BestHouse puts a home through ten everyday scenarios and shows what happens as a cartoon.
Each scenario ends GOOD, BARELY or FAIL. Four more criteria, two about cleaning, one about
storage (cabinets) and one about hand-washed socks, are measured only in a furnished 3D model. Together they give a score out of 1000.

It is a cartoon for fun. Never present a score as building, safety or energy advice.

## Who does what

```
 the person's computer (you, with this skill)              the BestHouse website
+----------------------+     +------------+     +--------------------------------+
| floor-plan picture,  | (1) | house.json | (3) | scores the fourteen criteria,  |
| 3D model file,       |---->| rooms,     |---->| makes the home's page with the |
| or a house.json file |read | doors,     |send | cartoon replay                 |
+----------------------+     | windows,   |     +--------------------------------+
                             | furniture  |<-------------------+ (4) score, sentences,
                             +------------+                          address of the page
                               | (2) check and draw the plan,
                               v     the person confirms it
                             <name>-preview.png and <name>.glb (3D model)
```

1. You read what the person gave you into one `house.json` file (the layout in meters).
2. Scripts check it, draw the plan and make a 3D model file on the person's computer, and the
   person confirms the plan.
3. With the person's agreement, the layout is sent to the website.
4. The website puts the home on its public leaderboard and answers with the score and the address of the home's page. There the person
   can watch the replay and press **Save video** to get a file for YouTube, Facebook or X.

There is no scoring in this skill. Never work out or guess a score yourself.

## Step 0: make sure the tools are there

All scripts are in `${CLAUDE_SKILL_DIR}/scripts`. Run this once per session:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/doctor.mjs"
```

It prints one line per requirement (Node.js, two libraries, a Chrome or Chromium browser) and, for anything missing, the command that fixes it.

- Missing **libraries**: run the `npm install --prefix ...` command it prints, then run
  the doctor again.
- Missing **Node.js or browser**: tell the person what to install and stop. Do not
  install system software without being asked.

## Step 1: get the layout into `house.json`

Work in a folder for this home, for example `besthouse-out/` in the current folder.
Write the layout to `besthouse-out/<short-name>.json`.

| The person gave you | What to do |
|---|---|
| A floor-plan picture or PDF page | Read `${CLAUDE_SKILL_DIR}/references/reading-plans.md`, then write `house.json` from the picture. |
| A 3D model file | Run `node "${CLAUDE_SKILL_DIR}/scripts/import.mjs" <model file> --out besthouse-out/import`, then read `${CLAUDE_SKILL_DIR}/references/reading-3d-models.md`. |
| A `house.json` file | Use it as it is. |
| Only a description in words | Ask for a plan picture or a 3D model. A described home can be drawn, but say clearly that the layout is your guess. |

The file format is described in `${CLAUDE_SKILL_DIR}/references/house-format.md`. Read it
before writing your first `house.json`. Three complete examples are in
`${CLAUDE_SKILL_DIR}/examples/`.

Do not invent what is not there. If the plan shows no washing machine, leave it out: the
checker will warn that the laundry scenario scores zero, and you tell the person.

## Step 2: ask only what the drawing cannot tell you

Ask at most these three things, in one message, and only those you could not read from
what you were given:

1. **Which way is north?** (Needed for the east/west sun and sunny laundry scenarios.) If the plan has a
   north arrow, use it and do not ask. If it has none, you may ask, but do not wait for the
   answer: leave `north` out of `house.json` and the scripts assume it (see below).
2. **Which storey is the home on?** (1 means the ground.) It decides how dangerous the
   air-conditioner repair is.
3. **Where is the air-conditioner outdoor unit?** On a balcony, in a yard, on a ledge or
   bracket outside which wall, on the ground, or on the roof. If there is none, leave it out.

If the person does not know or does not answer, leave `north` out, use `storey: 1`, leave the
unit out, and say so in your final message.

**North left out** means: the side of the home with the most window (and open yard or balcony
edge, by total width) is taken to face north, so west is a quarter turn to the left of it.
Example: a flat with four windows along the top of the plan and one on the left gets
`north = 0`, and the window on the left is its west window. The scripts print the value they
used, and the plan says "assumed". Never write a guessed `north` into
the file yourself: then it would look like a fact.

## Step 3: check it, draw it, and confirm

```bash
node "${CLAUDE_SKILL_DIR}/scripts/preview.mjs" besthouse-out/<name>.json --out besthouse-out/<name>-preview.png
```

- Fix every line that starts with `error:` and run it again. Lines that start with
  `warning:` are allowed, but read them. The picture is drawn even when there are errors,
  which helps to find them.
- Look at the preview picture yourself and compare it with what the person gave you:
  same rooms, same doors, same windows, furniture in the right rooms. Fix and redraw
  until they match (three rounds is usually enough).
- Show the person the preview and ask once: "Is this your home? Tell me anything that is
  wrong." Apply their corrections. If they asked you not to stop for questions, skip the
  question and continue.
- Once the layout is right, make the 3D model file. This happens on the person's computer and
  sends nothing, so do it even when they do not want a score:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/model.mjs" besthouse-out/<name>.json --out besthouse-out/<name>.glb
```

It opens in Blender and other 3D viewers. If it fails, say so and carry on: the score does not
need it.

- **Only when the person gave you a furnished 3D model:** list its cabinets and shelves, closed and open, in `house.json`
  (section 6 of `references/reading-3d-models.md`) and count what there is to clean, after the
  rooms are final. Four of the fourteen criteria (dust catchers, legs on the floor, cabinets, hand-wash trip) need it.
  The hand-wash trip uses the `sink` and `drying_rack` fixtures: list every basin and every rack the
  model shows, and ask where the washing hangs if it shows none:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/measure.mjs" besthouse-out/<name>.json <model file>
```

Give it the same `--up`, `--scale` and `--floor` as `import.mjs`. It measures the open area that
catches dust (cabinet tops left out, so list the cabinets first), counts the furniture legs on the floor, and writes them into `house.json` as `cleaning`.
It also checks every cabinet and shelf you listed against the model and takes out the ones it does not find.
Never write or change `cleaning` yourself, and never make up counts or cabinets for a floor plan: without
them the four criteria are marked ASSUMED and get a fixed 40 % of their points. If the counts look absurd next to
the picture of the model, say so. Run it before the first sending: the same home sent again with
counts becomes a second entry.

## Step 4: send it and get the score

Before the first sending in a session, tell the person plainly and wait for a yes (a request
such as "score it on the BestHouse website", made after knowing this, is a yes):

- **What is sent:** the layout only (rooms, doors, windows, furniture positions, north,
  storey), the name of the home and, from a furnished 3D model, the size and place of each
  surface to dust, each furniture leg and each cabinet, to the BestHouse website. The picture or 3D model it was
  read from is not sent.
- **Who can see it:** everyone. A scored home goes on the public leaderboard automatically, with
  its name, layout and score. The name must not be a person's name or a street address.
- **Afterwards:** they can have it taken off the leaderboard or removed at any time.

If they say no, stop here: they keep the plan, the 3D model file and `house.json`, and there is
no score.

```bash
node "${CLAUDE_SKILL_DIR}/scripts/submit.mjs" besthouse-out/<name>.json --out besthouse-out
```

Add `--origin concept` for a design that is not a real home, and `--kind flat` or `--kind house` when the storey does not make it
obvious.

It prints the address of the home's page, the score, one line per scenario, and writes:

| File | What it is |
|---|---|
| `<name>-score.json` | the website's answer, with every measured number |
| `<name>-caption.txt` | words to post with the video, with the page's address |
| `<name>-submission.json` | beside the house file; holds the edit key. Tell the person to keep it and not to share it |

If the website cannot be reached or says it is busy, say so and offer to try again later. The
website accepts a limited number of homes per hour from one address.

## Step 5: tell the person what happened

Give, in this order:

1. The address of the home's page: the replay is there, and **Save video** makes a video file
   in their browser, horizontal or vertical.
2. The total score, the place on the leaderboard, and the table of fourteen criteria with
   outcome and points. If some are ASSUMED, say that a furnished 3D model would measure them.
3. One sentence each for the two measured criteria that earned the smallest share of their points,
   using the website's own sentences. `${CLAUDE_SKILL_DIR}/references/scenarios.md` lists what
   improves each one.
4. Where the 3D model file (`<name>.glb`) is.
5. Anything you assumed (north, storey, missing furniture, guessed sizes).

If the person wants a better score, suggest one or two concrete changes to the layout, edit a
**copy** of `house.json` under another name, and run Step 4 on the copy with
`--origin concept` so they can compare. Say that the copy goes on the leaderboard as well.

## Later requests

| Request | Command (same script, same house file) |
|---|---|
| "Take it off the leaderboard" / "Put it back" | `submit.mjs <house file> --unlist` / `--list` |
| "Link my post" (optional, after they posted the video) | `submit.mjs <house file> --video <address>` (YouTube, Facebook, X, TikTok or Instagram; if a `note` is printed, pass it on) |
| "Remove my home from the website" | `submit.mjs <house file> --remove` |

## Posting

The person saves the video from the home's page and posts it from their own account;
`<name>-caption.txt` holds words to go with it. Post for them only when they ask you to, to
the account they name, using whatever posting tool is available in the session. Do not put
their name or address into the files or the caption unless they ask for it.

## Limits to be honest about

- The two cleaning counts depend on how the 3D model was drawn: a model without small objects
  or without table legs scores better than the real home would.
- Cabinets and shelves are measured by their outer size, so what is inside them (a boiler, a sink) counts as storage too.
- One storey is simulated. For a home with several storeys, use the main living storey
  and say so.
- Walls are straight. Curved walls must be drawn as a few straight pieces.
- The 3D model reader has been tested with `.glb`, `.obj`, `.stl` and `.ply` files. The
  other formats (`.gltf`, `.fbx`, `.dae`, `.3ds`) use the same reader library and should
  work, but say they are untested if one misbehaves.
- The measurements are simple cartoon physics, tuned to be fun and fair between homes,
  not to predict real comfort or safety.
