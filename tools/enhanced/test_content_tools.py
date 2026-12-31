"""Offline tests for original content validation and deterministic previews."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

SPEC = importlib.util.spec_from_file_location("content_tools", Path(__file__).with_name("content_tools.py"))
tools = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(tools)


def sample():
    return {
        "schema": 1, "id": "test_pool",
        "entries": [
            {"id": "supply", "weight": 3, "min_quantity": 1, "max_quantity": 2},
            {"id": "token", "weight": 1, "min_quantity": 2, "max_quantity": 2},
        ],
    }


class ContentTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.loot = self.root / "pool.json"
        self.loot.write_text(json.dumps(sample()), encoding="utf-8")
        self.entry = {"path": "pool.json", "kind": "loot",
                      "sha256": hashlib.sha256(self.loot.read_bytes()).hexdigest()}

    def manifest(self, entries=None):
        path = self.root / "manifest.json"
        path.write_text(json.dumps({
            "schema": 1, "id": "mod_test", "version": "1.0.0",
            "files": entries if entries is not None else [self.entry],
        }), encoding="utf-8")
        return path

    def test_valid_preview_and_distribution(self):
        a = tools.preview(sample(), 10000, 7)
        self.assertEqual(a, tools.preview(sample(), 10000, 7))
        self.assertEqual(sum(i["observed_count"] for i in a["items"]), 10000)
        self.assertEqual(a["items"][0]["expected_probability"], .75)
        self.assertLess(abs(a["items"][0]["observed_count"] - 7500), 200)
        self.assertEqual(a["items"][1]["total_quantity"], 2 * a["items"][1]["observed_count"])

    def test_invalid_weights(self):
        for weight in (0, -1, True, 1.5, 1000001):
            with self.subTest(weight=weight):
                value = sample()
                value["entries"][0]["weight"] = weight
                with self.assertRaises(tools.ValidationError):
                    tools.loot_pool(value)

    def test_reversed_quantity(self):
        value = sample()
        value["entries"][0]["min_quantity"] = 9
        with self.assertRaises(tools.ValidationError):
            tools.loot_pool(value)

    def test_duplicate_item_and_empty_pool(self):
        value = sample()
        value["entries"].append(copy.deepcopy(value["entries"][0]))
        with self.assertRaises(tools.ValidationError):
            tools.loot_pool(value)
        value["entries"] = []
        with self.assertRaises(tools.ValidationError):
            tools.loot_pool(value)

    def test_roll_bounds(self):
        for rolls, seed in [(0, 1), (100001, 1), (10, -1), (10, 2**32)]:
            with self.subTest(rolls=rolls, seed=seed):
                with self.assertRaises(tools.ValidationError):
                    tools.preview(sample(), rolls, seed)

    def test_unknown_and_duplicate_json_properties(self):
        value = sample()
        value["unknown"] = True
        with self.assertRaises(tools.ValidationError):
            tools.loot_pool(value)
        self.loot.write_text('{"schema":1,"schema":2}')
        with self.assertRaises(tools.ValidationError):
            tools.read_json(self.loot)

    def test_valid_manifest_and_opaque_package(self):
        pak = self.root / "own-content.pak"
        # Synthetic bytes only; no actual game packages included or parsed.
        pak.write_bytes(b"test-only")
        entry = {"path": pak.name, "kind": "local_package",
                 "sha256": hashlib.sha256(pak.read_bytes()).hexdigest()}
        self.assertEqual(len(tools.verify_manifest(self.manifest([self.entry, entry]))["verified_files"]), 2)

    def test_hash_mismatch_and_missing_file(self):
        path = self.manifest()
        self.loot.write_text("{}")
        with self.assertRaisesRegex(tools.ValidationError, "Checksum mismatch"):
            tools.verify_manifest(path)
        self.loot.unlink()
        with self.assertRaisesRegex(tools.ValidationError, "Missing"):
            tools.verify_manifest(path)

    def test_path_escape_and_portability(self):
        for bad in ["../pool.json", "/pool.json", "a/../pool.json", "a\\pool.json", "C:/pool.json",
                    "a//pool.json", "./pool.json", "NUL.json", "a./pool.json"]:
            with self.subTest(path=bad):
                with self.assertRaises(tools.ValidationError):
                    tools.relative_path(bad)

    def test_case_insensitive_duplicate(self):
        duplicate = dict(self.entry, path="POOL.json")
        with self.assertRaisesRegex(tools.ValidationError, "Duplicate package path"):
            tools.verify_manifest(self.manifest([self.entry, duplicate]))

    def test_symlink_rejected(self):
        link = self.root / "link.json"
        try:
            link.symlink_to(self.loot)
        except (OSError, NotImplementedError):
            self.skipTest("Symlinks unavailable")
        with self.assertRaisesRegex(tools.ValidationError, "Symlink"):
            tools.verify_manifest(self.manifest([dict(self.entry, path=link.name)]))

    def test_invalid_loot_content_hash_can_match(self):
        self.loot.write_text('{"schema":1,"id":"test_pool","entries":[]}')
        entry = dict(self.entry, sha256=hashlib.sha256(self.loot.read_bytes()).hexdigest())
        with self.assertRaisesRegex(tools.ValidationError, "empty"):
            tools.verify_manifest(self.manifest([entry]))

    def test_duplicate_loot_profile_id(self):
        second = self.root / "other.json"
        second.write_bytes(self.loot.read_bytes())
        with self.assertRaisesRegex(tools.ValidationError, "Duplicate loot profile"):
            tools.verify_manifest(self.manifest([self.entry, dict(self.entry, path=second.name)]))


    def test_bundle_reproducibility_and_no_overwrite(self):
        manifest = self.manifest()
        a, b = self.root / "a.zip", self.root / "b.zip"
        tools.build_data_bundle(manifest, a)
        tools.build_data_bundle(manifest, b)
        self.assertEqual(a.read_bytes(), b.read_bytes())
        with ZipFile(a) as archive:
            self.assertEqual(archive.namelist(), ["manifest.json", "pool.json"])
            self.assertEqual(archive.read("pool.json"), self.loot.read_bytes())
        with self.assertRaises(FileExistsError):
            tools.build_data_bundle(manifest, a)

    def test_bundle_rejects_pak(self):
        pak = self.root / "own-content.pak"
        pak.write_bytes(b"test-only")
        entry = {"path": pak.name, "kind": "local_package",
                 "sha256": hashlib.sha256(pak.read_bytes()).hexdigest()}
        output = self.root / "bad.zip"
        with self.assertRaisesRegex(tools.ValidationError, "keep external"):
            tools.build_data_bundle(self.manifest([entry]), output)
        self.assertFalse(output.exists())
        with self.assertRaisesRegex(tools.ValidationError, "must use .zip"):
            tools.build_data_bundle(self.manifest(), self.root / "not-a-zip.pak")


if __name__ == "__main__":
    unittest.main()
