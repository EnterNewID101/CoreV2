# Enhanced v1.4 — Creative Foundry

The standalone original Signal Circuit workshop gains an optional Creative
Foundry content mod with new battle royale rules and creative building devices.
This is a local turn-based arena, not a change to the CoreV2 server or game client.

## Start a match

1. Open `tools/enhanced/arena/index.html` locally.
2. Enable **Creative Foundry** in the Custom content mod list.
3. Select a mode and compatible arena; play a contestant or spectate AI.
4. Inspect the scoreboard, devices, source/delivery tiles and gadget uses.
   Download the validated pack or a full match diagnostics report.

| Mode | Goal |
|---|---|
| Packet Pursuit | Collect a signal packet at a T tile, carry it to B and deliver. Three deliveries win; a single remaining contestant can also win. |
| Relay Dominion | Two teams occupy B tiles at round-end checkpoints to claim them. Each controlled safe relay earns one team point each checkpoint, until the opposite team occupies it or the relay leaves the field. Reach 18 points or become the last active team. |
| Foundry Flash | Last active contestant wins, with faster field contraction and replenishing caches. |

At the round limit, Courier ranks active contestants by deliveries, charge plus
shield, then tags; Dominion compares score, then active team members, aggregate
charge/shield, then knockouts. Exact ties are draws. Dominion includes all
members of the winning team in the report. Equal-sized teams require an even
contestant count. All modes support 2–16 contestants.

Three original arenas ship with the mod: **Prism Works**, **Neon Switchyard** and
**Copper Arcade**. All have creative devices and support both objective modes.

## Creative building devices

Paint these symbols in the graphical editor or JSON map rows.

| Tile | Behavior |
|---|---|
| C — Charge station | Spend a turn to restore 25 charge (maximum 100). |
| S — Shield station | Spend a turn to restore 20 shield (maximum 40). |
| P — Portal | Spend a turn to move to the other portal; both tiles must be inside the field, destination vacant. |
| T — Packet source | Spend a turn to take one packet in a courier mode. A contestant can carry one at a time. |
| B — Relay | Delivery location in courier; capture/score location in control; ordinary relay in relay score modes. |

Devices have a shared three-round cooldown after use; both portals share the
cooldown. Unsafe devices cannot be used, and eliminated couriers lose their
packet. Control ownership is cleared at a round-end checkpoint outside the
field. Team protection applies to normal tags and item pulses.

Portals must occur exactly twice (or not at all). Ordinary map connectivity,
spawn counts and final-field connectivity checks still apply; portals are not
required to connect disconnected areas. Courier modes need a T in the final
center 3×3, while control modes need at least two B tiles. Incompatible map
choices are filtered in the UI and rejected by engine preflight.

## Content and gadgets

The schema-3 item format adds `uses` (integer 1–3). A gadget occupies one slot
until its final use, then is removed. Players and AI may discard a gadget.
Legacy packs remain supported; old single-use items migrate with `uses:1`.
Schema-1 and schema-2 simulations retain their existing representations and
behavior. Opening old packs in the designer upgrades the graphical draft to
schema 3 upon edit.

Creative Foundry includes six original items:

- **Cache Link**: remotely transfers an available safe cache to your inventory
  from within three traversable graph steps, twice. No entry into occupied
  caches; requires inventory space (or its own last use freeing a slot).
- **Dual Coil**: restores charge and shield, twice.
- **Phase Sling**: short graph-based relocation, three uses.
- **Field Sleeve**: temporary field-loss mitigation, two uses.
- **Glow Ring**: original signal tag pulse, two uses.
- **Reserve Shell**: restores shield, two uses.

The item editor can adjust the bounded reuse count. Cache Link is the new
`link` effect, power 2–4 and range field zero. Existing schema-2 effects and
event rules are available. Three loot pools (Courier Stock, Control Stock,
Foundry Stock) apply their own weighted drops, and each mode has scheduled
events. These items do not implement real-world weapon systems.

## Creative workflow improvements

- New brush choices for stations, portals and packet sources.
- Symmetry modes: left/right, top/bottom, 180° rotational and none.
- Undo/redo for the last 30 graphical edits; applying or discarding resets history.
- Copy a definition from an enabled mod into the editable base collection
  with a collision-free ID, leaving the source mod unchanged.
- Compatibility validation ensures each enabled mode has a usable arena.
- Raw JSON edits are protected from graphical overwrite; validation errors
  leave the currently applied pack intact.

## AI and diagnostics

AI uses legal device, packet, delivery, and remote-cache actions. Courier AI
prioritizes packet routes and delivery while carrying; control AI seeks unowned
or opposing relays. Device recovery and occupied portal destinations are
considered in legal actions. The browser report includes team scores, device
cooldowns, individual action counts, remaining gadget uses and remote pickups.
The diagnostics pickup total combines ordinary cache pickups and remote pickups.

The 20-seed expert Packet Pursuit smoke run on Prism Works reached the courier
goal in all 20 matches, with 206 total deliveries. This describes only the
original simulator. The suite contains 81 Foundry cases across three modes,
three maps, three difficulty levels and three seeds, plus six boundary-count
cases. Legacy schema-1 and schema-2 full-state regression hashes are checked.

## CLI

```sh
node tools/enhanced/arena/cli.cjs example-v3 > creative.json
# In creative.json, set the mod with id "foundry" enabled to true.
node tools/enhanced/arena/cli.cjs validate creative.json
node tools/enhanced/arena/cli.cjs diagnose packet-pursuit prism-works expert 12 8 creative.json > creative-report.json
node --test tools/enhanced/arena/test_arena.cjs tools/enhanced/arena/test_ui.cjs tools/enhanced/arena/test_v13.cjs tools/enhanced/arena/test_v14.cjs
```

The older example and example-v2 exports remain unchanged.

## Scope

This update adds original content, game rules and reusable creative tools to
the standalone workshop. Tests cover engine rules, actual mode outcomes,
schema validation, and simulated browser DOM interaction. Real browser
rendering/downloads, Windows compilation, live CoreV2 runtime/bot integration,
multiplayer networking and PAK mounting are not verified or implemented.
