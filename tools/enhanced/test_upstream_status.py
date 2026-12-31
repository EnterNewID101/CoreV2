"""Integration tests using temporary Git repositories; no network or project build."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("upstream_status.py").resolve()
FORK = "refs/remotes/origin/main"
UPSTREAM = "refs/remotes/upstream/main"


class UpstreamStatusTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.repo = Path(self.tmp.name) / "repo"
        self.repo.mkdir()
        self.git("init", "-q")
        self.git("config", "user.name", "Test")
        self.git("config", "user.email", "test@example.invalid")
        self.git("config", "commit.gpgsign", "false")
        self.base = self.commit("base")
        self.git("update-ref", FORK, self.base)
        self.git("update-ref", UPSTREAM, self.base)

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.repo), *args], text=True).strip()

    def commit(self, message):
        self.git("commit", "--allow-empty", "-qm", message)
        return self.git("rev-parse", "HEAD")

    def report(self, *args, code=0):
        result = subprocess.run(
            [sys.executable, "-I", str(SCRIPT), "--repo", str(self.repo), "--json", *args],
            capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, code, result.stderr)
        return json.loads(result.stdout) if code != 1 else result.stderr

    def assert_state(self, state, ahead, behind, *args, code=0):
        report = self.report(*args, code=code)
        self.assertEqual((report["state"], report["ahead"], report["behind"]), (state, ahead, behind))

    def test_identical(self):
        self.assert_state("identical", 0, 0, "--fail-if-behind")

    def test_fork_ahead(self):
        self.git("update-ref", FORK, self.commit("fork change"))
        self.assert_state("ahead", 1, 0, "--fail-if-behind")

    def test_fork_behind(self):
        self.git("update-ref", UPSTREAM, self.commit("upstream change"))
        self.assert_state("behind", 0, 1)
        self.assert_state("behind", 0, 1, "--fail-if-behind", code=2)

    def test_diverged_and_read_only(self):
        self.git("update-ref", FORK, self.commit("fork change"))
        self.git("checkout", "--detach", "-q", self.base)
        self.git("update-ref", UPSTREAM, self.commit("upstream change"))
        (self.repo / "untracked.txt").write_text("keep this", encoding="utf-8")
        before = (self.git("show-ref"), self.git("rev-parse", "HEAD"), self.git("status", "--porcelain"))
        self.assert_state("diverged", 1, 1, "--fail-if-behind", code=2)
        after = (self.git("show-ref"), self.git("rev-parse", "HEAD"), self.git("status", "--porcelain"))
        self.assertEqual(before, after)
        self.assertEqual((self.repo / "untracked.txt").read_text(encoding="utf-8"), "keep this")

    def test_missing_ref(self):
        self.git("update-ref", "-d", UPSTREAM)
        self.assertIn("unavailable", self.report(code=1))

    def test_custom_refs(self):
        report = self.report("--fork-ref", "HEAD", "--upstream-ref", self.base)
        self.assertEqual(report["state"], "identical")

    def test_unrelated_history(self):
        tree = self.git("rev-parse", "HEAD^{tree}")
        orphan = self.git("commit-tree", tree, "-m", "unrelated")
        self.git("update-ref", UPSTREAM, orphan)
        self.assertIn("shared merge base", self.report(code=1))

    def test_shallow_history(self):
        clone = Path(self.tmp.name) / "shallow"
        self.commit("second")
        subprocess.check_call(
            ["git", "clone", "-q", "--depth", "1", self.repo.as_uri(), str(clone)]
        )
        result = subprocess.run(
            [sys.executable, "-I", str(SCRIPT), "--repo", str(clone)],
            capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 1)
        self.assertIn("shallow", result.stderr)


if __name__ == "__main__":
    unittest.main()
