# CoreV2 Enhanced v0.1 — repository maintenance

This first fork-specific change deliberately stays outside the C++ runtime,
client, game assets and existing build/release workflows. It adds a read-only
Git history comparison utility and independent tests. The upstream project
and its GPL-3.0 license and attribution remain unchanged.

## Check upstream updates

The fork's GitHub parent is `PongooDev/CoreV2`; both default branches are
`main`. From the root of a full local clone of your fork, first inspect the
remotes:

```sh
git remote -v
```

If there is no `upstream` remote, register the original repository once:

```sh
git remote add upstream https://github.com/PongooDev/CoreV2.git
```

Verify that `origin` is your fork and `upstream` is the original repository
before fetching. Refresh the remote-tracking refs and run the report:

```sh
git fetch origin
git fetch upstream
python -I tools/enhanced/upstream_status.py
```

Use `python3` instead of `python` if necessary. The report itself never fetches,
checks out, merges, pushes or changes tracked files. It uses the last fetched
refs; stale refs give a stale report. It rejects shallow history and refs
without common ancestry instead of reporting misleading counts.

- **identical**: the two refs point to the same commit.
- **ahead**: your fork has unique commits, but upstream has no new commits.
- **behind**: upstream has unique commits, but your fork has none.
- **diverged**: both histories have unique commits; review integration separately.

Use `--json` for machine-readable output. Optional `--fail-if-behind` returns
exit 2 when upstream has unique commits (including divergence). Exit 1 means
the comparison could not be completed; exit 0 means a successful report.
`--repo`, `--fork-ref` and `--upstream-ref` support alternate Git checkouts or refs.

## Review integration, never auto-merge

Keep the fork's stable `main` branch separate from feature work. Review the
upstream diff in a dedicated integration branch, preserve the original license
and credits, and resolve conflicts before requesting human review. Do not
force-push `main`, enable automatic merging, or publish artifacts from this
maintenance workflow. GitHub's ordinary pull request comparison is also useful
when reviewing incoming history.

## Automated maintenance

The Enhanced maintenance workflow runs the new tool tests for relevant PRs.
Its weekly report (Monday 12:30 UTC) and manual dispatch, once the workflow
is on the default branch, refresh only tracking refs in an ephemeral runner
and write counts to the run summary. It uses a read-only repository token and
never merges, pushes, publishes artifacts or changes repository settings.
GitHub Actions and scheduled runs may need to be enabled on a fork; this
change does not enable them or create a separate external schedule.

## Verification

Run the standalone test suite without any game installation or Windows build:

```sh
python -I tools/enhanced/test_upstream_status.py -v
```

The tests create disposable Git repositories and cover identical, ahead,
behind, diverged, missing refs, alternate refs, unrelated histories, shallow
history, exit codes and preservation of Git state.

The existing `Core.sln` and Windows build workflows have not been changed.
The original project targets three x64 DLLs with MSVC v143, and already has
separate configuration, logging and bot modules. This maintenance release
makes no runtime or gameplay claims. It does not build, launch or test the
game, and does not certify compatibility with any particular game version.
