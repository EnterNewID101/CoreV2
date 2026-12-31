# Enhanced v1.1 — Operations update

This is an update to the original independent Expedition Lab, not to a
proprietary game's runtime. It adds mission variations, improved path planning,
AI squad coordination, construction, weather and session tools.

## Mission variants

Choose a mode before selecting **New expedition**. The browser opens
Expedition+ by default. All modes use original procedural maps, editable
loot pools and generic AI profiles from Content Studio.

| Mode | Beacons | Recovered cargo | Outposts |
| --- | ---: | ---: | ---: |
| Classic (v1.0 rules) | 3 | 8 | 0 |
| Expedition+ | 3 | 8 | 0 |
| Survey mission | 3 | 4 | 0 |
| Supply logistics | 1 | 8 | 0 |
| Frontier outposts | 2 | 6 | 2 |

In every mode, the player must return to base once the stated targets are
complete. Frontier also introduces deterministic clear, wind and mist
conditions: wind raises exposed plain and ridge movement cost, and mist
raises the energy cost to calibrate a beacon. The map header shows the next
turn's weather.

## Smarter navigation and squad behavior

Expedition+ and the new mission variants use energy-weighted shortest routes,
rather than shortest tile counts. They choose routes to still-needed targets,
rank mission tasks with original profile traits, reserve a destination during
each squad turn to discourage duplicate assignments, and recover energy when
a route is unaffordable. A lower-energy route can be longer in tiles. The
gold outline marks the player's suggested next step. The browser's two
comparison controls separately compare solo vs squad in the selected mode and
Classic vs Expedition+ on matched standard objectives/seeds. The latter
changes both the automated player planner and squad logic, so it does not
isolate a single AI feature. This is not a benchmark of Fortnite bots.

## Construction, inventory and weather

In Frontier, build an original recovery outpost on an eligible plain, grove
or ridge tile at least two steps in Manhattan distance from the base and
other outposts. It costs two actual recovered supply units and 10 energy,
and increases mission progress only once per site; you and your companions
recover 35 energy when resting there instead of 22. The agents can construct
these outposts when objectives and budgets allow. Crafting field packs
preserves a conservative minimum supply reserve for remaining outposts.

## Controls and session tools

- Arrow keys or W/A/S/D: move. E: interact. R: rest. C: craft. U: use pack.
  B: build an outpost in Frontier. Shortcuts are ignored when typing into
  input, textarea or select fields and when a mission is over.
- **Undo turn:** replay the current session without its final action. Works
  after mission completion or timeout too. It restores the prior exact
  state, including agent turns and random draws.
- **Export report:** download a JSON snapshot containing goals, progress,
  energy, inventory, construction and route counts plus current agent status.
- **Save session:** Classic preserves the historical schema-1 format and
  rules. Operations modes use schema 2 and their mode-specific rules.
  Loading checks the schema and replays an action transcript; it does not
  import untrusted direct state. Newer versions may require migration.

## CLI

Existing benchmark commands without a mode retain Classic as their default.
A custom workspace is optional (use a dash for a sample workspace plus mode).

```sh
node tools/enhanced/studio/lab_cli.cjs benchmark 12 5 - frontier
node tools/enhanced/studio/lab_cli.cjs compare 12 20
node tools/enhanced/studio/lab_cli.cjs replay expedition-seed-12.json
```

Benchmarks use 1–25 trials; the CLI fixes size 11 and turn limit 80.
Comparison results use identical map seeds and workspace pool/AI profiles.

## Verification

The previous release's four Classic completed-state hashes are checked
against the new engine. The regression suite also tests paid construction,
weather costs, invalid saves, exact undo and modern-mode replays, mission
variants, a cheaper longer route, and matched comparison. Real browser
rendering is not established by the DOM-event harness.

```sh
node --test tools/enhanced/studio/test_operations.cjs tools/enhanced/studio/test_lab.cjs tools/enhanced/studio/test_lab_ui.cjs tools/enhanced/studio/test_model.cjs tools/enhanced/studio/test_ui_logic.cjs
```

No proprietary game content, launcher, backend, DLL, or live client/server
has been changed or tested.
