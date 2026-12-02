# Migration from the retained workspaces — 2026-12-02

This new monorepo imports the current client3.0.45/build265, complete wellness
backend and the local framework it previously loaded from a parent repository.
Original directories, Git refs, SDKs, live data, caches, signing material and
running services remain untouched.

Changes are limited to source layout, relative build/package/test paths,
external toolchain configuration and explicit isolated runtime directories.
Client pages/components/common and their assets retain exact imported bytes.
Backend business code, garden rules/art and agent framework retain exact bytes.
The backend wheel now includes its framework from packages/, not a sibling
checkout. Existing tests are ported to the new source/build locations.

Historical one-off activation/recovery/scope tests are retained in the old
repositories. Four SDK/archive-dependent helper tests are copied as reference
under docs/history/legacy-tests, outside the default product suite. The old
integration mutation-scope assertions tied to many historical ops snapshots
are replaced by exact migration source inventory and original-source checks;
its actual HD asset/render assertion is preserved in the active suite.

No historical artifacts/,old ops release trees,build caches,node_modules,venv,
large SDK archives or APK fixtures are copied. One small compatibility import
in tools/garden/server loads canonical backend Python; its JSON parity fixtures
are checked against canonical backend rules by tools/verify-rules.py.

See source-map.json for original-to-new provenance and verification.md for actual
results. The new Git repository records this clean current snapshot; it does
not rewrite,retag or replace the retained old repositories' history. GitHub
repository creation/push and production migration remain later steps.
