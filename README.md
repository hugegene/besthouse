# BestHouse

A plugin for Claude Code and a website. The plugin reads a home's floor plan or 3D model with the
person's own Claude; the website puts the home through ten everyday scenarios, each ending GOOD,
BARELY or FAIL, scores it out of 1000 and plays it as a cartoon that can be saved as a video.

| Folder | What it is | Who gets it |
|---|---|---|
| `skills/`, `.claude-plugin/` | the plugin: reading plans, checking, drawing the plan, sending the layout | public (its own repository, made by `npm run export-plugin -- <owner>`) |
| `simulation/engine/`, `simulation/*.js` | the scoring | the server only; never handed out |
| `simulation/player/`, `builder/`, `sound/` | the cartoon | the server hands it to visitors' browsers, which draw it |
| `web/` | the website | the server only |
| `tools/` | makes videos, scores and 3D models on this computer, without the website | you only |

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
website. After a change of the scoring rules, score the homes again from your own computer:

```
gcloud auth application-default login
BESTHOUSE_STORE=firestore BESTHOUSE_GCP_PROJECT=<project> npm run website-admin -- rescore
```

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
