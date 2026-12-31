# Enhanced v0.2 — original content tooling and prior bot log analysis

This independent fork change adds offline tooling for designing original content
and verifying locally provided packages. It does not alter any runtime or game
assets, load mods into a server, or replace the upstream C++ bot implementation.

## Original, configurable loot pools

The example uses fictional supply items: salvage cells, repair kits, signal
crystals, and survey modules. All identifiers are local to this data format;
they are not mapped to proprietary game item definitions. Rewards are free
gameplay items without bets, purchases or real-world value.

From the repository root, using Python 3.10 or newer:

```sh
python -I tools/enhanced/content_tools.py validate-loot examples/enhanced/expedition-loot.json
python -I tools/enhanced/content_tools.py preview-loot examples/enhanced/expedition-loot.json --rolls 10000 --seed 123
```

Copy the example to a new file and edit `entries`. Every unique ID has an
integer weight and positive minimum/maximum quantity. A weight divided by the
sum of the weights gives the probability for one free gameplay item roll.
The preview samples the choices and quantities using a seed, reports expected
probabilities and observed counts and never changes the input file. This is an
offline design and balancing tool, not an in-game drop rate guarantee.

## Local content manifest

```sh
python -I tools/enhanced/content_tools.py verify-manifest examples/enhanced/manifest.json
```

The manifest lists a schema version, pack ID, semantic version and files
identified by relative path, kind and lowercase SHA-256 digest. After editing
a loot file, update its digest using a normal SHA-256 file hashing utility.
The verifier rejects duplicate identifiers/paths, directory traversal, symlinks,
invalid profiles and mismatched file hashes.

The two supported kinds are `loot` (JSON in this toolkit's schema) and
`local_package` (an opaque, locally provided .pak that you created or are
authorized to use). Local packages are intentionally not included in the
repository. This tool can only verify their byte hashes; it cannot create,
read, decrypt, mount or certify the format, contents, ownership or safety of
a .pak. Keep packages and manifests containing private data in local folders.
No assets, binaries, keys or game files should be committed.

To distribute only your original validated JSON profiles in a portable data
bundle:

```sh
python -I tools/enhanced/content_tools.py build-bundle examples/enhanced/manifest.json expedition-content.zip
```

This creates a regular ZIP with a manifest and hashed loot files, never an
Unreal .pak. It rejects external packages and will not overwrite an existing
output. The archive is a data exchange format only; no server consumes it yet.

## Previous bot tool

The standalone `check_bots.py` and its matching synthetic-data checks come
from the owner's previously supplied CoreV2 Build Director kit. The analyzer
reads a local text log and produces a summary of existing log events, rather
than displaying the full log or uploading it. Run it only on an authorized log:

```sh
python -I tools/enhanced/check_bots.py "path/to/local-server.log"
```

The companion `compare_bots.py` and its matching original synthetic tests
also come from the kit. It compares two local logs with existing Core bot
telemetry, without modifying either log:

```sh
python -I tools/enhanced/compare_bots.py "before.log" "after.log"
```

Its results depend on the events already written by the server. Missing
events are not evidence of a failed or successful behavior. The original
runtime patches were deliberately NOT applied. Comparing the clean-install
patch's indexed preimage blob IDs with the fork's main found that just 3 of
16 changed files matched their expected baselines; 13 did not. This includes
shared configuration and bot controllers. The latest kit's separate backend
changes are also not included in this fork-only PR. No compatibility or
runtime changes are claimed.

## Test

```sh
python -I tools/enhanced/test_content_tools.py -v
python -I tools/enhanced/test_bot_diagnosis.py
python -I tools/enhanced/test_comparison.py
```

The separate read-only Enhanced content checks workflow runs these tests and
verifies the sample configuration. Existing runtime, solution and build
workflows are unchanged. Live drop rates, loading packages and bot changes
are outside this delivery and have not been tested.
