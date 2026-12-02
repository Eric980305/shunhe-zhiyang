# Project instructions

This monorepo owns the mobile client, backend, shared framework and media services.
Keep public API behavior, bilingual content, game rules and artwork intact unless
the owner explicitly requests a product change. Explain results in Chinese.

The old source repositories and their service/data/signing configuration are
retained independent recovery anchors. Never modify them as part of this new
checkout. Keep fixed original clientv2.2.29(779e64df016e83c2a3d5ade8c403589c3ef7b3d3),
backendapp-2.2.29(d735a8d5ef7a143c2b0c5d937ad66fde7ae53b5d)and clientv3.0.35
(592a6f65b6c050c207d0b3bead808af62f3e63df)in their original repositories.

- Source/assets belong in Git; generated builds go in.build/, runtime state in var/.
- Never copy signing credentials, .env, user data or downloaded SDK binaries into Git.
- Run the existing relevant tests; record actual evidence and physical-device limits.
- Use isolated test data and explicit opt-in for real provider calls.
- Do not install/restart launchd/system services, publish assets/APKs, push GitHub
  or open live account resource actions unless the owner requests that step.
- Canonical garden Python/art/rules belong to backend/src/wellness_backend/herb_garden.
  tools/garden/server is a compatibility import and tiny parity fixtures only.
