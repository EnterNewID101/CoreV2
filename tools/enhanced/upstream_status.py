#!/usr/bin/env python3
"""Report divergence between two local Git tracking branches without changing Git state."""

import argparse
import json
import subprocess
import sys


class GitError(Exception):
    """Unable to calculate a trustworthy comparison."""


def git(repo, *args):
    result = subprocess.run(
        ["git", "-C", repo, *args], capture_output=True, text=True, check=False
    )
    if result.returncode:
        raise GitError(result.stderr.strip() or "git " + " ".join(args) + " failed")
    return result.stdout.strip()


def compare(repo, fork_ref, upstream_ref):
    if git(repo, "rev-parse", "--is-shallow-repository") == "true":
        raise GitError("History is shallow; fetch complete history before comparing.")
    # Resolve to immutable commit IDs so counts are consistent even if a ref moves.
    fork = git(repo, "rev-parse", "--verify", "--end-of-options", fork_ref + "^{commit}")
    upstream = git(repo, "rev-parse", "--verify", "--end-of-options", upstream_ref + "^{commit}")
    try:
        git(repo, "merge-base", fork, upstream)
    except GitError as exc:
        raise GitError("Cannot establish a shared merge base; check the refs and history.") from exc
    ahead, behind = map(int, git(repo, "rev-list", "--left-right", "--count", fork + "..." + upstream).split())
    if ahead and behind:
        state = "diverged"
    elif ahead:
        state = "ahead"
    elif behind:
        state = "behind"
    else:
        state = "identical"
    return {
        "fork_ref": fork_ref,
        "upstream_ref": upstream_ref,
        "fork_sha": fork,
        "upstream_sha": upstream,
        "ahead": ahead,
        "behind": behind,
        "state": state,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default=".", help="Git checkout to inspect (default: current directory)")
    parser.add_argument("--fork-ref", default="refs/remotes/origin/main")
    parser.add_argument("--upstream-ref", default="refs/remotes/upstream/main")
    parser.add_argument("--json", action="store_true", help="Emit machine-readable JSON")
    parser.add_argument("--fail-if-behind", action="store_true", help="Exit 2 if upstream has newer commits")
    args = parser.parse_args(argv)
    try:
        status = compare(args.repo, args.fork_ref, args.upstream_ref)
    except (GitError, OSError) as exc:
        print(f"Upstream status unavailable: {exc}", file=sys.stderr)
        return 1
    if args.json:
        print(json.dumps(status, sort_keys=True))
    else:
        print(f"{status['fork_ref']} ({status['fork_sha'][:12]}) vs "
              f"{status['upstream_ref']} ({status['upstream_sha'][:12]})")
        print(f"Fork: {status['ahead']} ahead, {status['behind']} behind ({status['state']}).")
        if status["behind"]:
            print("New upstream commits available. Review on a separate integration branch.")
        print("Comparison uses local refs; no fetch, merge, checkout or push performed.")
    return 2 if args.fail_if_behind and status["behind"] else 0


if __name__ == "__main__":
    sys.exit(main())
