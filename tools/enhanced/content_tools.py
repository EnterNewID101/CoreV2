"""Validate original content manifests and preview free gameplay loot distributions.

No game installation, asset extraction, mod execution, or package mounting.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path, PurePosixPath
import random
import re
import sys
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

MAX_JSON_BYTES = 2_000_000
MAX_ENTRIES = 1_000
MAX_ROLLS = 100_000
MAX_BUNDLE_BYTES = 20_000_000
IDENTIFIER = re.compile(r"[a-z][a-z0-9_-]{0,63}\Z")
SHA256 = re.compile(r"[a-f0-9]{64}\Z")
# Reject platform-specific or ambiguous path characters.
SAFE_SEGMENT = re.compile(r"[A-Za-z0-9_.-]{1,100}\Z")
WINDOWS_RESERVED = {"con", "prn", "aux", "nul", *(f"com{i}" for i in range(1, 10)), *(f"lpt{i}" for i in range(1, 10))}


class ValidationError(ValueError):
    pass


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValidationError(f"Duplicate JSON property: {key}")
        result[key] = value
    return result


def read_json(path):
    with Path(path).open("rb") as stream:
        data = stream.read(MAX_JSON_BYTES + 1)
    if len(data) > MAX_JSON_BYTES:
        raise ValidationError("JSON input is too large")
    try:
        return json.loads(data, object_pairs_hook=unique_object)
    except (json.JSONDecodeError, UnicodeError, RecursionError) as exc:
        raise ValidationError(f"Invalid JSON: {exc}") from exc


def object_fields(value, required, optional=()):
    if not isinstance(value, dict):
        raise ValidationError("Expected a JSON object")
    if set(required) - set(value):
        raise ValidationError(f"Missing properties: {sorted(set(required) - set(value))}")
    if set(value) - set(required) - set(optional):
        raise ValidationError(f"Unknown properties: {sorted(set(value) - set(required) - set(optional))}")


def identifier(value):
    if not isinstance(value, str) or not IDENTIFIER.fullmatch(value):
        raise ValidationError("IDs must be lowercase letters, digits, underscores or hyphens; start with a letter")
    return value


def integer(value, low, high, name):
    if type(value) is not int or not low <= value <= high:
        raise ValidationError(f"{name} must be an integer from {low} to {high}")
    return value


def array(value, name):
    if not isinstance(value, list) or len(value) > MAX_ENTRIES:
        raise ValidationError(f"{name} must be an array with at most {MAX_ENTRIES} entries")
    return value


def loot_pool(value):
    object_fields(value, ("schema", "id", "entries"))
    integer(value["schema"], 1, 1, "schema")
    identifier(value["id"])
    entries = array(value["entries"], "entries")
    if not entries:
        raise ValidationError("Loot pool is empty")
    seen = set()
    for entry in entries:
        object_fields(entry, ("id", "weight", "min_quantity", "max_quantity"))
        item = identifier(entry["id"])
        if item in seen:
            raise ValidationError(f"Duplicate loot ID: {item}")
        seen.add(item)
        integer(entry["weight"], 1, 1_000_000, "weight")
        minimum = integer(entry["min_quantity"], 1, 1000, "min_quantity")
        integer(entry["max_quantity"], minimum, 1000, "max_quantity")
    return entries


def preview(value, rolls, seed):
    entries = loot_pool(value)
    integer(rolls, 1, MAX_ROLLS, "rolls")
    integer(seed, 0, 2**32 - 1, "seed")
    rng = random.Random(seed)
    weights = [x["weight"] for x in entries]
    counts = Counter()
    quantities = Counter()
    for entry in rng.choices(entries, weights=weights, k=rolls):
        counts[entry["id"]] += 1
        quantities[entry["id"]] += rng.randint(entry["min_quantity"], entry["max_quantity"])
    return {
        "pool": value["id"], "rolls": rolls, "seed": seed,
        "items": [{
            "id": item["id"],
            "expected_probability": item["weight"] / sum(weights),
            "observed_count": counts[item["id"]],
            "total_quantity": quantities[item["id"]],
        } for item in entries],
    }


def relative_path(value):
    if not isinstance(value, str) or not value or len(value) > 512:
        raise ValidationError("Invalid package path")
    parts = value.split("/")
    for part in parts:
        if (not SAFE_SEGMENT.fullmatch(part) or part in (".", "..")
                or part.endswith(".") or part.split(".")[0].lower() in WINDOWS_RESERVED):
            raise ValidationError(f"Nonportable or unsafe package path: {value}")
    return PurePosixPath(value)


def resolve_file(root, path):
    root = root.resolve(strict=True)
    file = root
    for part in relative_path(path).parts:
        file = file / part
        if file.is_symlink() or getattr(file, "is_junction", lambda: False)():
            raise ValidationError(f"Symlink or junction not allowed: {path}")
    if not file.is_file() or not file.resolve(strict=True).is_relative_to(root):
        raise ValidationError(f"Missing or unsafe package file: {path}")
    return file


def digest_file(file):
    digest = hashlib.sha256()
    with file.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def verify_manifest(manifest_path):
    path = Path(manifest_path)
    value = read_json(path)
    object_fields(value, ("schema", "id", "version", "files"))
    integer(value["schema"], 1, 1, "schema")
    identifier(value["id"])
    if not isinstance(value["version"], str) or not re.fullmatch(r"[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}", value["version"]):
        raise ValidationError("version must be in x.y.z form")
    files = array(value["files"], "files")
    if not files:
        raise ValidationError("Manifest has no files")
    seen = set()
    profiles = set()
    results = []
    for entry in files:
        object_fields(entry, ("path", "sha256", "kind"))
        item = str(relative_path(entry["path"]))
        if item.casefold() in seen:
            raise ValidationError(f"Duplicate package path: {item}")
        seen.add(item.casefold())
        kind = entry["kind"]
        if kind not in ("loot", "local_package"):
            raise ValidationError("kind must be loot or local_package")
        suffix = PurePosixPath(item).suffix.lower()
        if (kind == "loot" and suffix != ".json") or (kind == "local_package" and suffix != ".pak"):
            raise ValidationError(f"File extension does not match kind: {item}")
        expected = entry["sha256"]
        if not isinstance(expected, str) or not SHA256.fullmatch(expected):
            raise ValidationError(f"Invalid SHA-256 for {item}")
        file = resolve_file(path.parent, item)
        actual = digest_file(file)
        if actual != expected:
            raise ValidationError(f"Checksum mismatch: {item}")
        if kind == "loot":
            profile = read_json(file)
            loot_pool(profile)
            if profile["id"] in profiles:
                raise ValidationError(f"Duplicate loot profile: {profile['id']}")
            profiles.add(profile["id"])
        # A local package is opaque: matching a hash says nothing about safety, ownership or compatibility.
        results.append({"path": item, "kind": kind, "sha256": actual})
    return {"id": value["id"], "version": value["version"], "verified_files": results}


def build_data_bundle(manifest_path, output_path):
    """Make a portable ZIP of validated original loot JSON only, not an Unreal .pak."""
    path = Path(manifest_path)
    checked = verify_manifest(path)
    if Path(output_path).suffix.lower() != ".zip":
        raise ValidationError("Data bundles must use .zip, not .pak")
    payloads = {}
    total = 0
    for entry in checked["verified_files"]:
        item = entry["path"]
        if entry["kind"] != "loot":
            raise ValidationError("Data bundles contain loot JSON only; keep external .pak files local")
        if item.casefold() == "manifest.json":
            raise ValidationError("manifest.json is reserved inside the bundle")
        with resolve_file(path.parent, item).open("rb") as stream:
            data = stream.read(MAX_JSON_BYTES + 1)
        total += len(data)
        if len(data) > MAX_JSON_BYTES or total > MAX_BUNDLE_BYTES:
            raise ValidationError("Data bundle size limit exceeded")
        if hashlib.sha256(data).hexdigest() != entry["sha256"]:
            raise ValidationError(f"File changed during bundle creation: {item}")
        payloads[item] = data
    manifest = {
        "schema": 1, "id": checked["id"], "version": checked["version"],
        "files": sorted(checked["verified_files"], key=lambda item: item["path"]),
    }
    payloads["manifest.json"] = (json.dumps(manifest, indent=2, sort_keys=True) + "\n").encode("utf-8")
    # Exclusive creation prevents overwriting existing files. No archive extraction or game files.
    with ZipFile(output_path, "x", compression=ZIP_DEFLATED) as archive:
        for name, data in sorted(payloads.items()):
            info = ZipInfo(name)
            info.compress_type = ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)
    return {"id": checked["id"], "output": str(output_path), "files": len(payloads)}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    validate = commands.add_parser("validate-loot", help="Validate a loot pool JSON file")
    validate.add_argument("path")
    sample = commands.add_parser("preview-loot", help="Simulate free gameplay item drops offline")
    sample.add_argument("path")
    sample.add_argument("--rolls", type=int, default=1000)
    sample.add_argument("--seed", type=int, default=1)
    verify = commands.add_parser("verify-manifest", help="Verify local content against a manifest")
    verify.add_argument("path")
    bundle = commands.add_parser("build-bundle", help="Write a portable JSON-only ZIP bundle")
    bundle.add_argument("path", help="Manifest of original data")
    bundle.add_argument("output", help="New .zip file; never overwrites")
    args = parser.parse_args(argv)
    try:
        if args.command == "validate-loot":
            value = read_json(args.path)
            entries = loot_pool(value)
            result = {"id": value["id"], "entries": len(entries), "valid": True}
        elif args.command == "preview-loot":
            result = preview(read_json(args.path), args.rolls, args.seed)
        elif args.command == "verify-manifest":
            result = verify_manifest(args.path)
        else:
            result = build_data_bundle(args.path, args.output)
        print(json.dumps(result, indent=2))
        return 0
    except (ValidationError, OSError) as exc:
        print(f"Content validation failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
