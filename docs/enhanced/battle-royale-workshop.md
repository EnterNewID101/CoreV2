# Enhanced v1.2 — Signal Circuit Battle Royale Workshop

Signal Circuit is a **standalone original**, turn-based competitive arena simulator.
It does not change the CoreV2 game server, load game packages, access a proprietary
client, or reproduce an existing game's content. It sits beside Content Studio
and Expedition Lab, with no additional dependencies or build configuration.

## Launch

Open `tools/enhanced/arena/index.html` from a local clone in a browser (or follow
the link from Content Studio). Choose a mode, arena, seed and 2–16 contestants.
Play one contestant, or start a spectator match and advance turns/finish the
simulation. Team Circuit requires an even contestant count. Each round rotates
the starting contestant; eliminated contestants no longer act.

## Included content

- **Last Signal:** last active contestant wins; limited cache stock and shrinking field.
- **Relay Race:** occupy relay tiles at round checkpoints to score; caches refill.
- **Team Circuit:** two teams, teammate protection and shared victory.
- **Overclock Rush** (enable the included Overclock mod): shorter rounds, faster
  field contraction, unique loot pool and two additional gadgets.
- Two original arena layouts: Glass Garden (11×11) and Crosswind (9×9).
- Five base gadgets: Flare Disc, Prism Burst, Charge Cell, Foam Shell and Spring Pad.
  Items use four bounded effect types: pulse tag, recharge, shield and dash.
  Regular tag range is two traversable tiles; gadget pulse range is configured.
- Three AI difficulty profiles choose from exactly the same legal actions as a
  player. AI evaluates path distance, cache opportunities, opponents, recovery,
  the current and upcoming field boundaries, and relay goals. Expert uses less
  random noise and considers opponent charge and defensive positioning.
  These are original simulation AI profiles, not the existing server bots.

## Create custom content

The JSON editor exports a complete schema-1 pack. Use **Validate & apply** before
starting a match; existing matches keep their original rules. Export/import is
local; imported text is never executed or used to load external resources.

Each array contains objects with unique lowercase IDs (letters, digits, underscores,
hyphens; start with a letter; up to 32 chars) and names of up to 48 characters:
- `items`: `id, name, effect, power, range`. Pulse power 6–45 and range 1–4;
  recharge power 8–50; shield 8–40; dash power 2–4; non-pulse range must be zero.
  All are single-use gadgets and each contestant has three inventory slots.
- `pools`: `id, name, entries` where each entry is `{ "item": "cell", "weight": 25 }`.
  Positive integer weights 1–10,000. Actual probability = weight / total weights.
- `modes`: `id, name, goal, pool, rounds, zoneEvery, zoneLoss, respawn, points`.
  Goals: `survivor`, `relay`, `teams`. Rounds 8–120, shrink interval 2–120,
  field loss 1–40, respawn interval 0–20 (0 disables refills), relay target 3–60.
  Pools must exist. Last-active can also end a relay match; at the round cap,
  standings resolve by the documented engine metrics or draw on exact ties.
- `maps`: `id, name, rows`. Odd width/height 7–19; use `.` open, `#` barrier,
  `L` cache, `B` relay. Require at least 4 caches, 1 relay in the center 3×3,
  16 open spawn cells, traversable center, and fully connected traversable tiles
  at every field inset. No external models, textures, or game assets are required.
- `mods`: `id, name, enabled, requires, items, pools, modes, maps`. Enabled
  dependencies must exist and are applied first. Cycles, duplicate IDs and
  dangling references are rejected. Mods **add** definitions rather than
  silently overriding each other. The included Overclock example demonstrates
  a complete extra pool/mode/gadgets. Disabled mods are not applied and
  references to their content cannot be used by enabled mods/main pack.

A maximum of 64 definitions per resolved content category and 24 mods is enforced.
JSON text input is capped at 128 KiB. Unknown keys and non-integer settings fail
validation. The designer-defined item effects are not arbitrary code plugins.

## CLI and verification

From the repository root (Node.js 22 recommended):

```sh
node tools/enhanced/arena/cli.cjs example > my-pack.json
node tools/enhanced/arena/cli.cjs validate my-pack.json
node tools/enhanced/arena/cli.cjs benchmark last-signal glass-garden expert 1 10 8 my-pack.json
node --test tools/enhanced/arena/test_arena.cjs tools/enhanced/arena/test_ui.cjs
```

Benchmarks report rounds, legal actions, tags, pickups, gadget uses, field
penalties, draws and ending reasons. Same options and seed produce the same
result. Results measure the original turn-based simulator only, not live bots
or server performance. Browser wiring tests use a lightweight simulated DOM;
visual rendering, actual downloads and real browser interaction need manual review.

No proprietary content, real game runtime files, DLLs or package files are
included. No dedicated multiplayer networking, physics, 3D world or existing
server-bot runtime integration is implemented here.

For new schema-2 content and the graphical editor, see [v1.3 Content Designer & AI Inspector](workshop-v13.md).
