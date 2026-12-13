#!/usr/bin/env python3
"""Package license and inventory evidence without publishing build-machine paths."""

import argparse
import json
import zipfile
from pathlib import Path
from urllib.parse import quote

from release import ROOT, check_version

REPOSITORY = "https://github.com/GustavoCarisRezende/racing-data-studio"


def public_cargo_references(value, source_url):
    if isinstance(value, dict):
        return {name: public_cargo_references(item, source_url) for name, item in value.items()}
    if isinstance(value, list):
        return [public_cargo_references(item, source_url) for item in value]
    if isinstance(value, str) and value.startswith(("file:", "path+file:")):
        _, separator, fragment = value.partition("#")
        return f"{source_url}{separator}{fragment}"
    return value


def rust_materials(directory, version):
    report_path = directory / "cargo-about.json"
    report = json.loads(report_path.read_text(encoding="utf-8"))
    notices = directory / "RUST-NOTICES.txt"
    sources = set()
    with notices.open("w", encoding="utf-8", newline="\n") as output:
        for license_record in report["licenses"]:
            crates = {(item["crate"]["name"], item["crate"]["version"]) for item in license_record["used_by"]}
            names = ", ".join(f"{name} {version}" for name, version in sorted(crates))
            output.write(f'{license_record["id"]} | {names}\n\n{license_record["text"].strip()}\n\n')
            if license_record["id"] == "MPL-2.0":
                sources.update(crates)
        if sources:
            output.write("Source archives for Rust crates distributed under MPL-2.0\n\n")
            for name, crate_version in sorted(sources):
                output.write(f"https://static.crates.io/crates/{name}/{name}-{crate_version}.crate\n")

    inventory = directory / "rust.cdx.json"
    document = json.loads(inventory.read_text(encoding="utf-8"))
    source_url = f"{REPOSITORY}/tree/v{version}"
    inventory.write_text(
        json.dumps(public_cargo_references(document, f"{source_url}/app/native"), indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    return [notices, inventory]


def appimage_payload(directory, app_dir):
    """Everything in the AppImage comes from the Electron distribution, the packaging
    tool or this repository, so record the files for review against those notices."""
    files = sorted(path.relative_to(app_dir).as_posix() for path in app_dir.rglob("*") if path.is_file())
    if not files:
        raise ValueError("The extracted AppImage is empty")
    inventory = directory / "appimage-files.json"
    inventory.write_text(json.dumps({"files": files}, indent=2) + "\n", encoding="utf-8")
    return inventory


def collect(directory, platform, app_dir=None):
    version = check_version()
    common_notices = [ROOT / "LICENSE", ROOT / "docs/THIRD_PARTY_PACKAGING.md"]
    entries = [
        directory / "JAVASCRIPT-NOTICES.txt",
        directory / "frontend.cdx.json",
        directory / "sandbox.cdx.json",
        directory / "LICENSE.electron.txt",
        directory / "LICENSES.chromium.html",
        directory / "ELECTRON-VERSION.txt",
        *rust_materials(directory, version),
    ]
    if platform == "linux-x64":
        if app_dir is None or not app_dir.is_dir():
            raise ValueError("The extracted Linux AppImage payload is required")
        entries.append(directory / "APPIMAGE-RUNTIME.txt")
        entries.append(appimage_payload(directory, app_dir))
    destination = directory / f"racing-data-studio_{version}_{platform}-third-party.zip"
    with zipfile.ZipFile(destination, "x", compression=zipfile.ZIP_DEFLATED) as archive:
        for file in common_notices:
            archive.write(file, file.name)
        for file in entries:
            archive.write(file, file.relative_to(directory))
    return destination


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    parser.add_argument("--platform", choices=("linux-x64", "windows-x64"), required=True)
    parser.add_argument("--app-dir", type=Path)
    args = parser.parse_args()
    try:
        print(collect(args.directory, args.platform, args.app_dir))
    except (ValueError, OSError, KeyError) as error:
        parser.exit(1, f"{error}\n")
