# BestHouse

Give Claude a floor plan and find out whether the home survives a normal day. BestHouse is a plugin
for Claude Code and a [website](https://besthouse-888697555472.asia-southeast1.run.app). The plugin
reads a floor plan or 3D model with your own Claude; the website puts the home through ten everyday
scenarios, each ending GOOD, BARELY or FAIL, scores it out of 1000, and plays it as a cartoon you
can save as a video.

```
 your computer                                    BestHouse website
+-------------+  1. Claude   +--------------+  2. layout only  +---------------------+
| floor plan  | -----------> | house.json   | ---------------> | score, leaderboard, |
| or 3D model |    reads it  | (layout) and | <--------------- | page with cartoon   |
+-------------+              | 3D model     |  3. page address +---------------------+
                             | file (.glb)  |                            |
                             +--------------+    4. "Save video", made   |
                      5. you post it      +------------+  in your browser|
     YouTube, Facebook, X  <------------- | video file | <---------------+
                                          +------------+
```

## Install the plugin

```
/plugin marketplace add hugegene/besthouse
/plugin install besthouse@besthouse-marketplace
```

You need Claude Code, Node.js 20 or newer, and Google Chrome or Chromium. The first time, Claude
installs two libraries (three.js and playwright-core) into the plugin's folder.

Then give Claude a floor-plan picture or a 3D model file and say, for example:

> Score this floor plan on BestHouse.

Claude asks at most three questions, shows you the plan it understood, makes a 3D model file of the
home on your computer, and asks before it sends anything.

**What is sent:** only the layout (rooms, doors, windows, furniture positions, which way is north,
which storey) and the name you give the home; from a furnished 3D model also the size and place of
each surface to dust, each furniture leg and each cabinet. Never the picture or 3D model.

**Who sees it:** everyone. A scored home goes on the public leaderboard automatically. Say "Take my
home off the leaderboard" or "Remove my home from the BestHouse website" at any time.

## What is in this repository

| Folder | What it is | Where it runs |
|---|---|---|
| `skills/`, `.claude-plugin/` | the plugin: reading plans, checking, drawing the plan, making the 3D model file, sending the layout | on the computer of the person who installs it |
| `simulation/engine/`, `simulation/*.js` | the scoring | on the website's server; it is not part of the plugin |
| `simulation/player/`, `simulation/sound/` | the cartoon | in visitors' browsers |
| `web/` | the website | on the server |
| `tools/` | makes videos and scores without the website | on the developer's computer |

The scores on the leaderboard are always worked out by the website from the layout. A changed copy
of this code cannot change them.

| Scenario | The question |
|---|---|
| Toilet dash | Can you reach the toilet in time from the farthest bed? |
| Dirty legs | How much floor gets dirty between the front door and the shower? |
| Refrigerator delivery | Does a big refrigerator fit through to the kitchen? |
| Mattress delivery | Does a king mattress get round the corners into every bedroom? |
| Daylight | How dark is the deepest spot of the home? |
| East / west sun | How much low, hot sun comes through the windows? |
| Air-conditioner repair | Can a technician reach the outdoor unit without climbing outside? |
| Cooking fumes | Do the fumes reach the sofa and the drying clothes? |
| Laundry trek | How far is it from the washing machine to the drying spot? |
| Sunny laundry | Does the washing hang in direct sunlight, next to a window or opening? |

Four more criteria are measured, and played in the cartoon, only for a furnished 3D model: two for cleaning, one for storage and
one for washing by hand:

| Criterion | The question |
|---|---|
| Dust catchers | How much open surface can dust settle on, compared with the floor area? (Cabinet tops do not count.) |
| Legs on the floor | How many furniture legs does a cleaning robot have to go around, on every 10 m² of floor? |
| Cabinets | How much of the home's volume is cabinets and shelves, closed or open? More is better. |
| Hand-wash trip | How many seconds does it take to carry hand-washed undergarments and socks from the basin to the nearest drying rack? |

Only a furnished 3D model shows these; the plugin counts them on the person's own computer. In a
home read from a floor plan each gets a fixed 40 of its 100 points and is marked as assumed. All
homes share one leaderboard:

```
score = 1000 x (points earned + points assumed) / (100 x number of criteria)
```

Example: a floor plan with 757 points in the ten scenarios scores 1000 x (757 + 160) / 1400 = 655.

It is a cartoon for fun. A score is not building, safety or energy advice.

## Making a video on this computer

```
npm install
node tools/run.mjs skills/besthouse/examples/flat-fail.json --out out --gpu
```

This writes the video (add `--vertical` for 1080 × 1920), the caption, the score, the plan and a 3D
model (`.glb`). It needs ffmpeg and Google Chrome. Everybody else saves the video from the home's
page on the website, where their own browser makes it.

## The leaderboard website

The folder `web/` holds the benchmark website: a leaderboard of homes, a page for each
home with a live replay of its cartoon, and the rules. It is a plain Node.js program with
no extra libraries on the server, except Google's own for Firestore; it passes three.js (drawing) and
Mediabunny (video files) on to browsers (it needs Node.js 22.5 or newer, for the built-in database).

```
npm install
npm run website            # http://localhost:8787, database in web/data/besthouse.db
```

| Setting (environment variable) | Meaning |
|---|---|
| `PORT`, `HOST` | where to listen (default `127.0.0.1:8787`; use `HOST=0.0.0.0` on a server) |
| `BESTHOUSE_STORE` | `file` (default) or `firestore` |
| `BESTHOUSE_DB` | with `file`: the database file |
| `BESTHOUSE_SITE_URL` | the public address, used in links and share pictures |
| `BESTHOUSE_REPO` | `<owner>/<repository>` shown in the install instructions on the "Add your home" page |
| `BESTHOUSE_TRUST_PROXY=1` | set this behind a reverse proxy, so the hourly limit counts real visitors |

Or as a container: `docker build -t besthouse-website .` and then
`docker run -p 8787:8787 -v besthouse-data:/data -e BESTHOUSE_SITE_URL=https://<your address> besthouse-website`.

### On Google Cloud Run (nothing to pay while nobody visits)

```
web/deploy-cloud-run.sh <google-cloud-project> [region]
```

The script lists what it will do and asks before doing it. The project needs billing switched
on. Homes are kept in Google Firestore instead of a file, because Cloud Run forgets its files
whenever it stops: `BESTHOUSE_STORE=firestore` (the script sets this). Run it again to update the
website. 
**Changing the rules.** Change `RULES_VERSION` in `simulation/engine/index.js` and add the old name
to `OLDER_RULES`. When the new version starts, the website scores every home it keeps again, from
the saved layout, and the deployment script waits until that is done. A home that somebody opens
before its turn is scored at once; the leaderboard shows homes as they are finished. Scores
stay out of 1000 when a criterion is added. If saved layouts do not hold what it needs, let it
return `notMeasured(...)` for them (see `simulation/engine/cleaning.js`).

- Pages just read are remembered for a minute, to save on Firestore reads, so a change can take
  up to a minute to show everywhere.
- The hourly limits per visitor are counted separately by each running copy (at most two).
- To run the website tests against Google's Firestore emulator (it needs Docker):
  `docker run -d --rm --name besthouse-firestore-emulator -p 127.0.0.1:8790:8790 gcr.io/google.com/cloudsdktool/google-cloud-cli:emulators gcloud emulators firestore start --host-port=0.0.0.0:8790 --project=demo-besthouse`
  and then `FIRESTORE_EMULATOR_HOST=127.0.0.1:8790 node --test tests/store.test.mjs tests/web.test.mjs`.

The plugin sends a home with `skills/besthouse/scripts/submit.mjs <house file>`, and only after the
person has agreed. The address it sends to is in `skills/besthouse/site.json`; `--site
http://127.0.0.1:8787` sends to a website on this computer instead.

Videos stay on the uploader's own YouTube, Facebook, X, TikTok or Instagram account; the website
keeps only the address. YouTube and Facebook videos play on the home's page, the others get a
button. For a short Facebook address (`facebook.com/share/...`, `fb.watch/...`) the server asks
Facebook which video it leads to, so it must be able to reach facebook.com. When Facebook does
not say, the page shows a button and the sender is told to use the full address.

What the website keeps: the layout and the name given to the home. No accounts, no email
addresses, no record of who sent a home. The sender gets an edit key (saved on their
computer in `<name>-submission.json`) that lets them link videos, take the home off the
leaderboard or delete it.

For the person who keeps the website: `npm run website-admin -- list`, `hide <code>`,
`show <code>`, `delete <code>`, and `rescore` after the rules change.

## How the score works

The rules are on the website's `/rules` page, and the code that applies them is in
`simulation/engine/`, one short file per scenario. The same home
always gets the same score.

## Limits

- One storey is simulated.
- Walls are straight.
- Reading 3D models has been tested with `.glb`, `.obj`, `.stl` and `.ply` files; `.gltf`, `.fbx`, `.dae` and `.3ds` use the same reader but are untested.
