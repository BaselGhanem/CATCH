# Firestore rules maintenance — scope optimization

Firebase Console returned an unknown error when publishing the consolidated rules at commit `30db33c`. The source was 159,176 bytes (below the official 256 KB source limit), but 280 helper functions were inherited by all 107 original top-level match blocks. Google's official [rules-language guidance](https://firebase.google.com/docs/rules/rules-language#expression_complexity_and_compiler_limits) identifies compiler stack/size problems as a potential cause of this exact generic error and recommends localizing collection-specific functions.

The consolidated `firestore.rules` was reorganized into path-equivalent nested modules: 27 genuinely shared helpers remain global; 253 are scoped to the groups that call them. No function body or allow expression changed, no path changed, and none of the permissions was broadened. The structural verifier checks every expression at its full absolute path; duplicate overlapping matches retain their original OR semantics. The actual compiled size is not exposed by the local emulator, so cloud publication remains to be confirmed by the owner.

**For future changes:** do not append every new helper at the database root. Keep new functions inside the relevant module scope, use a literal-path wrapper for related collections, and promote only shared cross-module helpers. Check name and dependency visibility. Do not place broad allow rules on wrappers. Preserve current exact-path validation and the deny-by-default catch-all.

To verify the reorganization:
```bash
git show 30db33c36dfa2aac90c134f298a51d62ca56f576:firestore.rules > /tmp/before-catch.rules
python3 tests/verify-rule-scope.py /tmp/before-catch.rules firestore.rules
```

Use the existing sequential Firestore emulator suites before release. Publish the FULL consolidated file through Firebase Console, not the old version or a partial section. No migration or data write is required.

## Compact publication variant

When Firebase Console still fails to publish despite local compilation, use the generated `firestore.publish.rules`. It preserves every potentially granting condition at its exact document path, all 280 helper bodies and function calls (mechanically renamed), and removes only 85 unconditional false grants, which cannot confer or revoke access under Firestore's OR semantics. The readable `firestore.rules` remains the source of truth.

Regenerate and verify together after each change, then run both emulator suites against the generated file in an isolated checkout:
```bash
python3 tests/build-publish-rules.py firestore.rules firestore.publish.rules
python3 tests/verify-publish-rules.py firestore.rules firestore.publish.rules
```
The compact version is 116,945 UTF-8 bytes rather than 159,575. It passed the two sequential emulator suites (12 + 6 tests). This source-size reduction does not prove that the production compiled executable is under Firebase's separate limit; confirm the active version in the Firebase Console. No Firestore data or field names are changed.

## December 23 expanded release
The previously published compact version at `411351ec` is verified active after reload; the longer scoped publication failed in the production console. For the expanded stock/repair/portal release use `bash tests/build-release-rules.sh` from the repository root. It first factors repeated `request.resource.data` expressions for create/update-only allows into exact-match-scope, single-use functions, and expands every function back independently to verify all original rule expressions and their absolute paths. Then it removes only unconditional false grants and shortens function identifiers with a collision check and a second structural verification (including scopes). No field, document path, role, or permission is changed by the packing process. Always run isolated emulator tests against `firestore.publish.rules` and verify actual cloud activation. Keep the authored readable file and regenerate the artifact together. Never blindly append root helpers.

## Continued operational release
The 121,190-byte publication of stock/repair/portal at commit `772e2ef` was accepted in the Firebase Console and exact contents verified after reload. The next pack also binds repeated existing-document payload expressions **only for update**, never create, and uses short base-36 identifiers; independent reconstruction still proves every original condition and scope before testing the exact artifact. Run `bash tests/build-release-rules.sh`, then the full sequential emulator suites. No roles, fields, document paths or condition grants are weakened by packing. New operational grants are explicit in the readable source and tested separately.

The first continued release's expanded 125,261-byte publication encountered the Firebase Console's generic saving error. The pack now also deterministically alpha-renames selected common **bound variables** (e.g. database and branch match wildcards) with collision checks, while preserving property names, quoted strings and literal path segments. The verifier reverses these names before comparing every exact source helper, scope, and allow path/expression. The readable rules are unchanged; only the generated deployment representation is more compact. Do not deploy the longer earlier artifact.

To reduce the cloud compiler footprint without changing authorization, the build consolidates identical sibling match blocks and factors exact branch-document path literals into one pure path helper. The merge audits every original function scope and absolute allow condition; the path factoring independently reverses every call and compares every helper and allow. The full emulator suite remains required before publishing the generated rules.
