import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("ecosystem_status.py")


class EcosystemStatusTests(unittest.TestCase):
    def git(self, path, *args):
        return subprocess.check_output(["git", "-C", str(path), *args], text=True, stderr=subprocess.STDOUT).strip()

    def repo(self, root, name):
        path = root / name
        path.mkdir()
        self.git(path, "init", "-q")
        self.git(path, "config", "user.name", "Test")
        self.git(path, "config", "user.email", "test@example.invalid")
        self.git(path, "commit", "--allow-empty", "-qm", "base")
        self.git(path, "update-ref", "refs/remotes/origin/main", "HEAD")
        self.git(path, "update-ref", "refs/remotes/upstream/main", "HEAD")
        return path

    def report(self, a, b, c):
        p = subprocess.run(
            [sys.executable, "-I", str(SCRIPT), "--core", str(a), "--launcher", str(b), "--backend", str(c), "--json"],
            capture_output=True, text=True, check=False,
        )
        return p.returncode, json.loads(p.stdout)

    def test_identical_ahead_behind_and_no_mutation(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            a, b, c = [self.repo(root, name) for name in ("core", "launcher", "backend")]
            self.git(b, "commit", "--allow-empty", "-qm", "fork change")
            self.git(b, "update-ref", "refs/remotes/origin/main", "HEAD")
            self.git(c, "commit", "--allow-empty", "-qm", "upstream change")
            self.git(c, "update-ref", "refs/remotes/upstream/main", "HEAD")
            before = [self.git(p, "show-ref") for p in (a, b, c)]
            code, data = self.report(a, b, c)
            self.assertEqual(code, 0)
            self.assertEqual(data["CoreV2"]["state"], "identical")
            self.assertEqual(data["Core-Launcher"]["ahead"], 1)
            self.assertEqual(data["Core-Backend"]["behind"], 1)
            self.assertEqual(before, [self.git(p, "show-ref") for p in (a, b, c)])

    def test_missing_checkout_returns_partial_report(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            a = self.repo(root, "core")
            code, data = self.report(a, root / "missing", a)
            self.assertEqual(code, 1)
            self.assertEqual(data["Core-Launcher"]["state"], "unavailable")
            self.assertEqual(data["Core-Backend"]["state"], "identical")


if __name__ == "__main__":
    unittest.main()
