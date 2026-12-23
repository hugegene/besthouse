# BestHouse, a plugin for Claude Code

Give Claude a floor plan and find out whether the home survives a normal day. Claude reads the
plan on your computer; the [BestHouse website](https://besthouse-888697555472.asia-southeast1.run.app)
scores it on ten everyday scenarios and plays them as a cartoon you can save and share.

```
 your computer                                  BestHouse website
+-------------+  1. Claude   +------------+  2. layout only  +------------------+
| floor plan  | -----------> | house.json | ---------------> | score, page with |
| or 3D model |    reads it  | (layout)   | <--------------- | cartoon replay   |
+-------------+              +------------+  3. page address +------------------+
                                                                     |
                      5. you post it      +------------+  4. "Save video", made
     YouTube, Facebook, X  <------------- | video file | <-- in your browser
                                          +------------+
```

## Install

```
/plugin marketplace add hugegene/besthouse
/plugin install besthouse@besthouse-marketplace
```

You need Claude Code, Node.js 20 or newer, and Google Chrome or Chromium. The first time, Claude
installs two libraries (three.js and playwright-core) into the plugin's folder.

## Use

Give Claude a floor-plan picture or a 3D model file and say, for example:

> Score this floor plan on BestHouse.

Claude asks at most three questions, shows you the plan it understood, and asks before it sends
anything.

## What is sent

Only the layout: rooms, doors, windows, furniture positions, which way is north, which storey,
and the name you give the home. Never the picture or 3D model. Without your say-so the home is
not on the public leaderboard; only people with its address can see it. You can remove it at any
time ("Remove my home from BestHouse").

A score is a cartoon for fun, not building, safety or energy advice.
