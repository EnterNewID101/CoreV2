# Enhanced v1.5 — three-repository workshop

The Enhanced workshop remains an original, separate Signal Circuit content system, not a client/runtime modification. Three independent repositories each retain their own upstream and release process.

| Repository | Change |
| --- | --- |
| [CoreV2](https://github.com/EnterNewID101/CoreV2) | Original sandbox and upstream status reporting. |
| [Core-Backend](https://github.com/EnterNewID101/Core-Backend/pull/1) | Local-only workshop API v1, content designer, profile revisions, import/export and diagnostics. |
| [Core-Launcher](https://github.com/EnterNewID101/Core-Launcher/pull/1) | Native Workshop entry probes API v1 and opens the local page. |

Review the backend first, then launcher. Use a disposable checkout and non-production backend port for actual integration checks; do not launch a game or point tests at an existing live backend. These PRs do not deploy anything or publish binaries. The launcher still uses its existing backend selection and does not automatically select these forks.

The dashboard stores original content profiles under the backend's configured data directory, in `enhanced-workspaces`. Store exported packs separately; revision history is bounded to five prior revisions. Workshop profiles do not control the live game, modify accounts, install custom PAKs or run executable mods.

## Upstream tracking

In three separate existing local checkouts with their own origin and upstream tracking refs, run:

```powershell
python tools/enhanced/ecosystem_status.py --core . --launcher ../Core-Launcher --backend ../Core-Backend
```

Optional `--json` produces machine-readable output. It reports each checkout's fork/upstream commit IDs and ahead/behind counts, or unavailable when missing refs/history prevent comparison. It uses existing local refs, which may be stale, and never fetches, merges, checks out, pushes, modifies a remote, builds or installs anything. Fetch upstream only when you intend to review new changes; use a separate integration branch for each repo and inspect conflicts before any merge. Keep local content backups outside a source checkout.

## Verification before shipping

- Backend: isolated Node tests, then full backend suite/Express startup and an actual browser using a disposable data folder.
- Launcher: Windows CI and smoke test the sidebar with a compatible local backend, older backend, remote backend and no running backend.
- CoreV2: status tests with disposable Git repositories; compare the real local tracking refs manually.
- Do not label v1.5 as released until the integration is verified. No changes to live gameplay are included in these PRs.
