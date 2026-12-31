# Enhanced v1.3 — Content Designer & AI Inspector

The original Signal Circuit workshop now includes a graphical content designer,
round events, three new gadget effects, and live AI diagnostics. These are
standalone simulation tools, not the existing CoreV2 server runtime.

## Open and use

Open `tools/enhanced/arena/index.html` in a local browser. From **Content designer**:
1. Choose Loot pools, Gadgets, Map painter, or Modes & events.
2. Select an existing base definition, duplicate it, or create a new definition.
3. Edit values, add gadgets to weighted tables, or paint tiles. A blank arena can
   be 7, 9, 11, 13, 15, 17, or 19 tiles square, with a center relay and four caches.
4. Review the live validation message and click **Validate & apply design**.
5. Start a match using the new mode/map. Existing matches retain their original
   content. The JSON view mirrors the design draft and can export it after validation.

Weights display calculated probabilities; the same weights drive actual cache
draws. Invalid map drafts can be painted and repaired before applying. Unapplied
raw JSON edits cannot be overwritten by graphical controls; apply them or use
Discard draft to reset to the last validated pack. Graphical edits target base
definitions; mod-specific definitions can still be changed in the JSON editor.
Enabled mod items/pools may be referenced by base definitions, but disabling
such a mod is blocked until the references are removed.

## Schema compatibility and events

Schema 1 remains valid and keeps legacy rules. Schema 2 adds the required
`events` array (possibly empty) to each mode, including modes inside mods.
Opening a schema-1 pack in the designer makes a schema-2 draft on the first
graphical change; applying the draft migrates it. Three complete legacy match
state hashes were checked against v1.2.

Each event is `{ "round": 5, "type": "resupply", "amount": 6 }`.
At most 12 events per mode, rounds 2 through the round limit, one event per
type per round. Events fire at the start of their scheduled round, after regular
cache respawns, in array order. Matches that finish early skip unreached events.

| Event | Allowed amount | Effect |
|---|---:|---|
| resupply | 1–12 | Refill up to that many empty safe caches, in ascending cell order |
| charge-wave | 1–30 | Restore charge to active contestants inside the field, capped at 100 |
| shield-wave | 1–25 | Restore shield inside the field, capped at 40 |
| relay-bonus | 1–5 | Add score to active contestants on safe relay tiles; relay goal only |

Relay bonus victory is checked at the next round-end checkpoint. Reports
show actual affected contestants or caches; the count can be zero.

## New gadget effects

Schema 2 permits the original four effects plus:
- **battery**: power 8–30; restores charge and ceil(power/2) shield, both capped.
- **shift**: power 2–4; relocate to a reachable vacant tile 2–power graph steps
  away, avoiding barriers and occupied cells.
- **anchor**: power 1–3; halves field charge loss (rounded up) for that many
  round-end checkpoints, including the current one. Duration expires even
  inside the field. Does not stack with itself.

All three have range zero in item definitions, consume inventory slots on use,
and participate in the same legal-action generation for humans and bots.

Enable **Signal Festival** in the mod list for a playable example: Twin Cell,
Arc Step, Field Anchor and Prism Burst in a new loot pool, timed resupplies,
charge/shield waves and a relay bonus. The previous Overclock pack remains
available.

## AI diagnostics

The match inspector shows the next AI's three highest-scored legal actions, its
selected navigation goal (cache, relay, field, rival or none), the previous
committed bot choice, per-contestant action counts, pickups, gadget usage,
charge/shield recovery from gadgets, field losses, longest wait streak and
event results. Preview uses a separate RNG scalar and does not alter future
match decisions. Score values are internal heuristic utilities, not probabilities.
The exported report additionally includes chosen goal counts, Manhattan
displacement (not route length), result, tags, knockouts and match settings.

The original AI now scores battery, shift and anchor actions, and reuses a
distance graph from its selected goal instead of re-running pathfinding for
each movement candidate. Seeded v1.2 match results are preserved for the
legacy modes tested. Diagnostics themselves do not change outcome or RNG.

### CLI

```sh
node tools/enhanced/arena/cli.cjs example-v2 > pack.json
node tools/enhanced/arena/cli.cjs validate pack.json
node tools/enhanced/arena/cli.cjs diagnose last-signal glass-garden expert 12 8 pack.json > report.json
node --test tools/enhanced/arena/test_arena.cjs tools/enhanced/arena/test_ui.cjs tools/enhanced/arena/test_v13.cjs
```

Enable the Festival mod in the JSON before selecting `signal-festival` on the
CLI. `example` still exports the schema-1 sample. Benchmarks and reports
describe the original turn-based arena only.

## Verification scope

The test suite exercises legacy state hashes, schema migration, weighted
content changes, bitmap-like tile edits, mode events and all three new effects,
deterministic non-mutating AI predictions, diagnostic reconciliation,
48 Festival simulation cases plus the prior 72 cases, and UI event wiring using
a simulated DOM. Real browser presentation/download verification, Windows
server builds, networking, client compatibility, game assets and existing
server-bot behavior are outside this update.

For reusable gadgets, creative devices, and the Foundry expansion, see [v1.4 Creative Foundry](creative-foundry.md).
