#!/usr/bin/env python3
"""Check the signing inputs of a signed build. Never writes or prints the private key."""
import argparse
import base64
import os


def validate(public_key, private_key_present):
    if not private_key_present:
        raise ValueError("Configure TAURI_SIGNING_PRIVATE_KEY before a signed build")
    try:
        lines = base64.b64decode(public_key.strip(), validate=True).decode().splitlines()
        raw = base64.b64decode(lines[1], validate=True)
        if len(lines) != 2 or not lines[0].startswith("untrusted comment:") or len(raw) != 42 or raw[:2] != b"Ed":
            raise ValueError()
    except (ValueError, IndexError, UnicodeError) as error:
        raise ValueError("TAURI_UPDATER_PUBLIC_KEY must contain the updater public key, not a path") from error
    return public_key.strip()


if __name__ == "__main__":
    argparse.ArgumentParser(description=__doc__).parse_args()
    try:
        validate(os.environ.get("TAURI_UPDATER_PUBLIC_KEY", ""), bool(os.environ.get("TAURI_SIGNING_PRIVATE_KEY")))
    except ValueError as error:
        raise SystemExit(str(error))
