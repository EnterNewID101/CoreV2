# Enhanced v0.3 — Content Studio

An offline, browser-based editor for original content, built on the v0.2
data toolkit. It is not an in-game menu, a runtime mod loader, or a Fortnite
asset editor. It does not alter any existing gameplay or ship game assets.

## Start

Open `tools/enhanced/studio/index.html` from your local repository in a modern
browser. The studio runs without an account, network service or additional
JavaScript dependencies. If your browser restricts scripts or local file
fingerprinting for file URLs, use Python's read-only static server:

```sh
python -I -m http.server 8765 --bind 127.0.0.1 --directory tools/enhanced/studio
```

Open `http://127.0.0.1:8765` and stop the server with Ctrl+C when done. The
loopback server exposes only the studio directory locally; never put private
asset files inside that directory. No uploaded file bytes are sent to a server
by the studio. Changes are in memory and not saved automatically. Export your
workspace before closing or refreshing, and import it to continue editing.

## Workspace and examples

A new tab opens a fictional expedition workspace with two loot pools, two
generic AI presets, and two mods with a dependency. Use **New empty workspace**
to start with a blank project, or **Restore sample** to reset. Both actions
ask for confirmation because they replace unsaved edits.

- **Loot profiles:** create, rename, delete and switch pools. Edit item IDs,
  integer weights and quantity ranges; see expected odds, observed seeded
  choices and total simulated items. Rewards are free fictional gameplay
  supplies, not purchases or wagering. Export a selected pool in the v0.2
  schema for the existing Python validator or preview tool. The browser's
  seeded PRNG differs from Python's; both estimate the same probabilities.
- **Mod registry:** version a manifest, assign loot and AI profiles, and add
  exact version dependencies (e.g. `expedition_content@1.0.0`). The studio
  detects missing and mismatched dependencies, cycles, duplicate IDs, orphan
  references and conflicting profile or asset ownership. It only reports a
  dependency-first order when the workspace is valid. It never applied that
  order to a game or loads third-party code.
- **AI profiles:** create, rename, delete and tune generic curiosity,
  resourcefulness, teamwork and caution. A deterministic scenario preview
  scores exploration, gathering, assisting, recovery and objectives. These
  are original design parameters for an independent game or simulation, not
  actual bot AI, training results or game configuration.
- **Asset inventory:** choose local files you created or have permission to
  use. A file's name, size and SHA-256 fingerprint are recorded for a selected
  mod. Change its logical relative path as needed. Verify the same bytes by
  choosing the file again. Supported file extensions include original
  images, audio, models, JSON/text and opaque local .pak files. The asset
  content is not parsed, displayed, copied into the repository or executed.
  Hashing .pak bytes does not establish package format, license, safety or
  compatibility and cannot mount or convert a game package.

A workspace must pass validation before it can be exported. Invalid edits
can be corrected directly in the relevant editor. Deleting a referenced
profile or mod intentionally leaves an error so the missing dependency is
not silently removed. Renaming a uniquely identified profile or mod updates
references to that ID. Version changes require manual dependency updates.

The exported JSON contains metadata including filenames; keep it private if
those names or your custom configuration are private.

## CLI and integration with original projects

With Node.js 18 or newer, no npm install is required:

```sh
node tools/enhanced/studio/workspace_cli.cjs validate enhanced-workspace.json
node tools/enhanced/studio/workspace_cli.cjs plan enhanced-workspace.json
node tools/enhanced/studio/workspace_cli.cjs verify-assets enhanced-workspace.json path/to/local/asset-root
```

The plan command prints a dependency-ordered JSON document, suitable for a
separate original content consumer. It does not install, execute or load
anything. For `verify-assets`, organize your own local files beneath an
explicit root using `<mod-id>/<logical-relative-path>`. For example, the
record `assets/map.png` in the mod `expedition_content` corresponds to
`<asset-root>/expedition_content/assets/map.png`. The CLI rejects traversal,
symlinks, mismatched lengths and hashes. An empty asset array means no files
were checked. There is no proprietary item mapping, protected asset copying,
game integration, package mounting or live AI code in this change.

For v0.2 tools, export an individual loot pool, then validate or preview it:

```sh
python -I tools/enhanced/content_tools.py validate-loot expedition_supply.json
```

The two previous bot-log tools are unchanged.

## Tests and limitations

```sh
node --test tools/enhanced/studio/test_model.cjs tools/enhanced/studio/test_ui_logic.cjs
```

The model/CLI suite tests deterministic previews, malformed data, dependency
orders and conflicts, symlink rejection, and local asset verification. The
UI-event harness exercises all five views, profile creation/editing/export,
mod validation, fingerprints and workspace import/export, using a stub DOM.
It does not exercise real browser layout, CSS rendering or browser download
behavior. No actual game client or server is used. A separate read-only
GitHub Actions workflow runs these checks.
