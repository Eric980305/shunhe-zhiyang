# Optional birth-profile gender for hall portraits

## Scope — 2026-11-11

The companion client's five-stage fictional hall portrait uses the explicitly
saved date and gender. Add optional `gender` with literals male, female and
unspecified to BirthDateInput, default unspecified. Keep the existing API route,
consent, preview and owner boundaries. Invalid values return 422. Existing input
JSON remains readable with no schema migration or account backfill.

The sole storage is the existing birth-profile input JSON. No new demographic
inference, model request, health-memory fact, broad account field or log is
introduced. Generic birth context may include the chosen gender in its input,
without any change to consultation prompts or inference workflow.

## Acceptance and verification

- Old clients and saved dictionaries with no gender remain valid.
- Preview echoes normalized input without persistence; PUT/GET preserve explicit
  choice; DELETE and consent withdrawal erase it with the birth profile.
- Other users cannot read or alter the profile. Invalid strings, nulls, numbers
  and unexpected fields fail at the existing strict API boundary.
- Run offline pytest and Ruff; exercise the actual API with temporary storage
  and a fake provider. Do not read real birth dates or make paid model calls.
- Production restart is a separate explicit-approval gate after preparation,
  as required by the parent AGENTS.md. Do not mistake source edits for activation.

## Activation — 2026-11-11

The owner explicitly approved activation after reviewing the prepared change.
Thirty-two birth/API checks and Ruff passed again. Zero active consultations and
queued/running profile tasks preceded an API-only graceful restart. Readiness
returned in 1.95 seconds; the existing tunnel, eight database table counts and
source hashes are unchanged. SQLite quick_check passes. Local/public health,
optional gender enum/default, old-client schema compatibility, anonymous 401 and
existing completion waiting all pass. No real profile edit, account login or
paid model request was used for verification. The client is 1.17.0/build 141.

Metadata-only evidence: `/tmp/wellness-clinic-avatars-20261111/activation` and
the companion workspace's `output/clinic-avatars-1.17.0/activation-evidence.json`.
Code-only recovery checkpoints live under the private Wellness backups folder.
Retain optional gender acceptance if rolling back after profiles have saved it.
