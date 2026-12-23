#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
python3 tests/reduce-rule-payloads.py firestore.rules "$tmp"
python3 tests/build-publish-rules.py "$tmp" firestore.publish.rules
python3 tests/verify-publish-rules.py "$tmp" firestore.publish.rules
