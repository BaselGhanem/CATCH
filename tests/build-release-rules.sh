#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
python3 tests/merge-rule-scopes.py firestore.rules "$tmpdir/merged.rules"
python3 tests/factor-rule-paths.py "$tmpdir/merged.rules" "$tmpdir/factored.rules"
python3 tests/reduce-rule-payloads.py "$tmpdir/factored.rules" "$tmpdir/payload.rules"
python3 tests/build-publish-rules.py "$tmpdir/payload.rules" firestore.publish.rules
python3 tests/verify-publish-rules.py "$tmpdir/payload.rules" firestore.publish.rules
