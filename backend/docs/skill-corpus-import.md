# Installed skill evidence delivery

## Requirement and scope (2026-10-12)

Deliver the authorized installed Nihaixia `modules`, `references` and `cases` as
versioned, project-owned documents in the existing expert-bound TCM library.
Keep the current application policy, original corpus, accounts and reference
collection intact. Do not depend on the installed directory at request time.

## Decisions

- Copy all 38 supported Markdown originals under `skill-materials/`, preserving
  category paths and bytes. Reject symlinks, destination conflicts and changed
  sources. Publication is atomic and cannot overwrite an operator document.
- Index teaching modules, clinical/reference summaries and historical cases with
  the existing chunker/provider. Seven files remain readable/downloadable but
  are excluded from retrieval: navigation README, maintenance audit, expression
  persona, combined research duplicate, explicitly superseded early clinical
  summary, and two dosage tables containing unverified unit conversions. This
  exclusion applies to later whole-library and single-document syncs too.
- Skip whitespace-equivalent chunks already indexed in this same library or
  accepted during the import. Preserve all original documents. Existing vectors
  remain untouched; partially overlapping/semantically equivalent prose is not
  claimed to be deduplicated. Categories are source organization, not validated
  disease labels (some case categories are inaccurate).
- Treat material as historical teaching/secondary summaries, not verified
  clinical efficacy evidence. Attach source-level limitations to the answer
  model's untrusted evidence. Original claims and doses never become policy.
- Use stable chunk IDs and synchronous batch upserts for restart recovery. A
  repeated import embeds only missing unique chunks. Keep a non-secret provenance
  receipt with hashes, exclusions and indexing totals outside document roots.
- Operator imports run with the API stopped and without other corpus writers.
  Embedding is bounded to existing batches of ten, sequentially. This intentionally
  simple offline workflow does not add job queues or new dependencies.

## Acceptance and verification

1. Tests cover supported scope, exclusions, path/symlink and conflict rejection,
   repeated imports, interrupted indexing recovery and expert isolation.
2. Source hashes and old document/vector identities remain unchanged. All 38 new
   originals are accessible through existing authenticated preview/download APIs.
3. Non-retrieval material stays excluded on a full sync. Exact duplicate chunks
   consume neither a new embedding call nor a new vector; citations retain a
   searchable source. Original chunks are not removed to optimize this import.
4. Real embeddings are indexed in the independent Wellness collection; direct
   source retrieval and representative questions verify all three categories.
5. Run the complete offline suite, lint and compilation; record actual delivery
   counts and limitations. A retrieval check is not a clinical/model quality audit.

## Tasks

- Implement the scoped operator importer and source eligibility policy.
- Extend existing sync with managed-source exact text deduplication and recovery.
- Attach historical provenance to retrieved model evidence.
- Test, import, restart and verify authenticated document delivery.

## Operator usage

Stop the local API gracefully and ensure no other corpus writer is running. Keep
Qdrant available. From the backend directory:

```bash
uv run python -m wellness_backend.skill_import \
  --skill-root /Users/eric/.codex/skills/nihaixia
```

Then start the backend normally, or use the client's `scripts/start-local.sh`.
The command refuses to run while local port 18085 is listening. It never reads
SKILL.md or scripts, overwrites changed originals, or updates the source directory.
If interrupted, run it again with the identical source snapshot. Changed source
versions that conflict with the installed destination are deliberately rejected;
review and migrate a new version before replacing old evidence. Provenance is
stored at `data/knowledge_bases/nihaixia/skill-corpus-import.json`; package deployments
must carry the document data and corresponding Wellness collection together.

## Delivery results (2026-10-12)

| Category | Original documents copied | Retrieval documents | New unique chunks |
| --- | ---: | ---: | ---: |
| modules | 14 | 14 | 2,968 |
| references | 17 | 10 | 277 |
| cases | 7 | 7 | 493 |
| Total | 38 | 31 | 3,738 |

- Whole default-library inventory: 179 documents (141 existing + 38 snapshots).
  All old originals and all new originals match their recorded source hashes.
- Five whitespace-equivalent chunks were skipped. A second real import writes
  zero new vectors and copies zero files. This is exact text deduplication only;
  different summaries of the same topic can still overlap semantically.
- All 24,891 pre-existing Wellness point IDs/source/digest/scope payloads remain;
  the independent collection now contains 28,629 points. The reference collection
  remains at 24,870 points. The import never upserts/deletes old point identities.
- Real embeddings retrieve three passages each from a module, a teaching reference
  and the historical case table. Three ordinary expert-scoped questions return
  ten distinct passages each and include new snapshot documents.
- Authenticated preview and original-byte downloads pass for all 38 snapshots.
  Ordinary-user sync is denied (403); cross-expert retrieval is denied (422).
- A real stateless learning answer succeeds using policy 1.1.0, three queries and
  ten passages, including snapshot sources, with nine valid numeric citations.
  It completes in 20.5 seconds; history consent stays false. This checks the live
  processing chain and citation bounds, not citation semantics or clinical quality.
- Offline backend: 108 passed, one opt-in paid integration test skipped. Frontend
  transport/state: 23 passed. Ruff, compilation, diff whitespace checks, wheel
  build and unpacked importer/policy smoke check pass.
- An isolated browser account verifies the real 179-document catalog, default
  collapse, category expansion, preview and matching original download at 320,
  390 and 1280 pixel widths. No app console errors or horizontal overflow. Browser
  screenshots are temporary QA artifacts outside the repository. Synthetic
  accounts/sessions are removed; user history is untouched.
- The local API is restarted and healthy. No cloud/SSH deployment or native binary
  changes were made. Existing 17 image-only PDFs still need OCR; this delivery
  does not claim to index their image content. Some source case/category labels
  are inaccurate; preserved categorization is not a validated clinical taxonomy.

## Subsequent quality iteration

Use a fixed, reviewed learning-question set to measure passage relevance, topic
coverage, source traceability and contradictions before changing retrieval or
rewriting source summaries. Add reviewed topic labels and conservative overlap
handling only when those measurements reveal a concrete failure. Historical
case outcomes must remain source claims throughout any such iteration.
