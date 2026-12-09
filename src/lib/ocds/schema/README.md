# Vendored OCDS schemas

Unchanged copies of the official Open Contracting Data Standard (OCDS) schemas that DeshMap's
releases are checked against (`../validate.ts`, tests in `../*.test.ts`). They are data, not code:
never edit them; replace them with a newer official copy and re-run the tests.

| File | What | From | sha256 |
|---|---|---|---|
| `release-schema.json` | OCDS 1.1.5 release schema | https://standard.open-contracting.org/schema/1__1__5/release-schema.json | `bf701ac26180756de4c4ada8a94a86a24174f3025345a8b99fda9927de896f80` |
| `release-package-schema.json` | OCDS 1.1.5 release package schema | https://standard.open-contracting.org/schema/1__1__5/release-package-schema.json | `44a9d8d66001af8e44112b45f5cc7923ee2f40f4790e816f90af1782c5885ee5` |
| `location-extension/release-schema.json` | Location extension v1.1.5 (JSON Merge Patch onto the release schema) | https://raw.githubusercontent.com/open-contracting-extensions/ocds_location_extension/v1.1.5/release-schema.json | `8df684493b9097c1fc05a11e97c1b307d7455a4330154d2d360a3d6d1e72bf84` |
| `location-extension/extension.json` | its extension metadata | same tag, `extension.json` | `f0c4de7451041de1dfccb733bd778f4afb214ad4b60ffc9a8e19a051c9d5975c` |

Downloaded on 9 December 2026.

## Licence

The OCDS schemas are © Open Contracting Partnership, licensed under the Apache License 2.0
(`LICENSE`, copied from https://github.com/open-contracting/standard, branch 1.1). The Location
extension is licensed under the Apache License 2.0 (`location-extension/LICENSE`, from the
extension's repository at v1.1.5).
