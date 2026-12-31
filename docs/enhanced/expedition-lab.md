# Enhanced v1.0 — Expedition Lab

For the current browser default and new original mission modes, see [v1.1 Operations](operations.md). Select Classic to use the v1.0 rules described here.

This draft release expands Enhanced Content Studio with a complete, original
offline turn-based expedition prototype. It is an independent simulation for
testing your own content profiles, AI presets and procedural level ideas. It
does not reproduce another game's levels, use another game's assets, modify
Fortnite, mount a .pak or replace a live gameserver.

## Launch

Open `tools/enhanced/studio/index.html` in your local checkout and choose
**Expedition Lab**, or open `tools/enhanced/studio/lab.html` directly.

If your browser restricts local scripts, run the static loopback server
described in [studio.md](studio.md):

```sh
python -I -m http.server 8765 --bind 127.0.0.1 --directory tools/enhanced/studio
```

Open `http://127.0.0.1:8765/lab.html`. Stop the server when finished. All lab
data and gameplay stay local. A workspace or saved session may contain your
custom content identifiers, so avoid publishing it unintentionally.

## How to play

1. Choose a map seed, board size (9, 11 or 13), turn limit, loot profile and up
   to three AI companions. Click **New expedition**. The included fictional
   sample starts ready to play.
2. Select adjacent traversable grid cells to move. Terrain affects energy
   cost; water is impassable. A connected map is generated from the seed;
   all traversable cells, caches and beacons can be reached from base.
3. Recover weighted supplies from the eight caches and survey the three
   beacons. Each objective can be completed only once and is shared by your
   expedition squad.
4. Rest to recover energy, or craft an energy pack from any two collected
   supply units. Using a pack restores energy up to 100. Recovered cargo
   progress reflects cumulative units collected, not remaining inventory.
5. Return to camp with the survey and cargo objectives completed before the
   turn limit. The mission ends explicitly as success or timeout.
6. Use **Auto turn** if you want the simple objective planner to select the
   next player action. This is still a turn-based prototype, not a bot
   controlling a real game.

The AI companions evaluate traits from the studio profiles and current
energy, supply needs, teammate needs and outstanding survey objectives.
They navigate traversable cells, explore, gather from caches, survey beacons,
help a low-energy teammate, and recover. Their actions use the same map
and objectives, not any proprietary behavior tree or gameplay controller.

## Use your own studio content

Import a valid workspace JSON exported from Content Studio, then start a new
expedition. Choose a loot pool and up to three distinct AI profiles. The
standard workspace validation runs before import. At least one loot pool is
required; no source asset, package or game installation is required. The
fictional sample workspace and original generic resource system are the
default. Mod dependency and checksum tools in the studio remain independent.

## Portable procedural maps and replay

**Export map** writes the original generated grid, seed, size and base
position as JSON. The format is for use in original projects and is not an
Unreal map or game level. It exports the initial map, not consumed objectives.

**Save session** writes a versioned JSON document containing the settings,
loot pool, AI profiles and action history. **Load session** regenerates the map
and replays the actions; it does not trust serialized inventory or position.
Malformed, excessive, illegal or post-mission actions are rejected. The
session file captures a snapshot of the selected content, so later edits to
your workspace do not change an older replay. Future engine versions may
require a format migration. Sessions are not saved automatically.

## Compare original AI profiles

The lab compares five consecutive seeds with an automated solo planner and
the same planner plus the selected squad. Completion count, average turns,
cargo, agent contribution and calibrated beacons are summarized. This is
not proof of improvement in any external game. Agent actions can change
the order in which deterministic loot draws happen.

Run a custom comparison (1–25 trials) with Node.js 18 or newer:

```sh
node tools/enhanced/studio/lab_cli.cjs benchmark 12 5
node tools/enhanced/studio/lab_cli.cjs benchmark 12 10 enhanced-workspace.json
node tools/enhanced/studio/lab_cli.cjs replay expedition-seed-12.json
```

The CLI uses the first loot pool and first three AI profiles of an imported
workspace, if provided. Its map size is 11 and turn limit is 80. The browser
allows choosing other settings.

## Verification

```sh
node --test tools/enhanced/studio/test_lab.cjs tools/enhanced/studio/test_lab_ui.cjs
```

New tests cover connected and deterministic maps across 120 seed/size
combinations, movement, loot, survey, crafting, recovery, AI turns, terminal
states, deterministic replay, comparison and a simulated DOM event harness.
Existing studio tests also remain applicable. The harness is not a real
browser visual test. No Fortnite client, server, DLL, asset or official
runtime behavior was tested or modified.
