#!/usr/bin/env python3
"""Read-only report for the three Core forks using already-fetched local tracking refs."""

import argparse
import json
from pathlib import Path
import subprocess
import sys


def inspect(repo):
    helper = Path(__file__).resolve().with_name("upstream_status.py")
    try:
        result = subprocess.run(
            [sys.executable, "-I", str(helper), "--repo", str(repo), "--json"],
            capture_output=True, text=True, timeout=30, check=False,
        )
        if result.returncode == 0:
            return json.loads(result.stdout)
        return {"state": "unavailable", "reason": result.stderr.strip()[-500:]}
    except (OSError, ValueError, subprocess.TimeoutExpired) as error:
        return {"state": "unavailable", "reason": str(error)[:500]}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--core", required=True, type=Path, help="CoreV2 checkout")
    parser.add_argument("--launcher", required=True, type=Path, help="Core-Launcher checkout")
    parser.add_argument("--backend", required=True, type=Path, help="Core-Backend checkout")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    # No fetch, checkout, merge, push, game launch, or remote modification.
    status = {name: inspect(repo) for name, repo in (
        ("CoreV2", args.core), ("Core-Launcher", args.launcher), ("Core-Backend", args.backend)
    )}
    if args.json:
        print(json.dumps(status, indent=2, sort_keys=True))
    else:
        for name, result in status.items():
            if result["state"] == "unavailable":
                print(f"{name}: unavailable ({result['reason']})")
            else:
                print(f"{name}: {result['ahead']} ahead, {result['behind']} behind ({result['state']})")
        print("Uses local origin/main and upstream/main refs only; they may be stale.")
    return 1 if any(result["state"] == "unavailable" for result in status.values()) else 0


if __name__ == "__main__":
    sys.exit(main())
