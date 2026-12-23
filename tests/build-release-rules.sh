#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
python3 tests/merge-rule-scopes.py firestore.rules "$tmpdir/merged.rules"
python3 tests/factor-rule-paths.py "$tmpdir/merged.rules" "$tmpdir/factored.rules"
python3 tests/factor-rule-allows.py "$tmpdir/factored.rules" "$tmpdir/allows.rules"
python3 tests/factor-rule-auth.py "$tmpdir/allows.rules" "$tmpdir/auth.rules"
python3 tests/reduce-rule-payloads.py "$tmpdir/auth.rules" "$tmpdir/payload.rules"
python3 tests/factor-rule-predicates.py "$tmpdir/payload.rules" "$tmpdir/predicates.rules"
python3 tests/factor-rule-scalar-tests.py "$tmpdir/predicates.rules" "$tmpdir/scalars.rules"
python3 tests/factor-rule-type-tests.py "$tmpdir/scalars.rules" "$tmpdir/types.rules"
python3 tests/factor-rule-field-tests.py "$tmpdir/types.rules" "$tmpdir/fields.rules"
python3 tests/factor-rule-compound.py "$tmpdir/fields.rules" "$tmpdir/compound.rules"
python3 tests/factor-rule-doc-paths.py "$tmpdir/compound.rules" "$tmpdir/docs.rules"
python3 tests/factor-rule-schemas.py "$tmpdir/docs.rules" "$tmpdir/schemas.rules"
python3 tests/factor-rule-accessors.py "$tmpdir/schemas.rules" "$tmpdir/accessors.rules"
python3 tests/factor-rule-literal-lists.py "$tmpdir/accessors.rules" "$tmpdir/lists.rules"
python3 tests/factor-rule-constant-lists.py "$tmpdir/lists.rules" "$tmpdir/constant-lists.rules"
python3 tests/factor-rule-local-symbols.py "$tmpdir/constant-lists.rules" "$tmpdir/local-symbols.rules"
python3 tests/factor-rule-strings.py "$tmpdir/local-symbols.rules" "$tmpdir/strings.rules"
python3 tests/dedupe-rule-helpers.py "$tmpdir/strings.rules" "$tmpdir/dedupe.rules"
python3 tests/verify-rule-lexical.py "$tmpdir/dedupe.rules"
python3 tests/build-publish-rules.py "$tmpdir/dedupe.rules" firestore.publish.rules
python3 tests/verify-rule-lexical.py firestore.publish.rules
python3 tests/verify-publish-rules.py "$tmpdir/dedupe.rules" firestore.publish.rules
