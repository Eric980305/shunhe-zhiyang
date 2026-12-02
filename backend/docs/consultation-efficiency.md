# Consultation efficiency: policy 1.3.2 (2026-11-18)

## Authorized scope

Deduplicate answer instructions, inspect provider-reported prompt-cache usage,
and batch existing Qdrant query/library pairs. Preserve model and reasoning
settings, both model calls, common safety, conversation/profile/birth data,
retrieval/evidence/citation budgets and the public API. No category routing,
new model parameters, answer cache, paid retry or client release is included.

## Changes and retained requirements

- `skills/nihaixia/SKILL.md`: version 1.3.1 to 1.3.2. Shared and Retrieval stay
  byte-identical. Consolidate the Chinese answer sequence, its English duplicate
  and `answering.py`'s duplicate sequence into the policy's Answer section.
  Retain supported 3-5 distinct options (more when explicitly requested and
  supported), indications/exclusions, no name-only lists, evidence gaps, focused
  2-3 follow-up questions, a fillable example, chronology/profile corrections,
  no individual prescribing/unsafe self-use and direct concept explanations.
  Keep the remaining unique English policy paragraphs unchanged; wholesale
  translation or persona rewriting is outside this performance change.
- `answering.py`: TCM uses that single reviewed sequence; the other experts'
  writing instructions and all dynamic model payloads stay unchanged.
- `rag.py`: at most 32 query/library pairs per Qdrant batch. Keep every original
  scoped filter, per-pair candidate limit, score clamp, stable library/query
  ordering, round-robin merge, text/ID deduplication and per-source cap. Validate
  response cardinality and fail rather than accept partial evidence. Do not
  retry batch failures or rebuild any vectors.
- `providers.py`: numeric `Chat usage` events at INFO, with elapsed_ms,
  prompt_tokens, cached_prompt_tokens and completion_tokens. No prompt, response,
  user/account identity, model-returned strings or credentials are logged. Usage
  does not mutate requests or become shared last-request state. Unsupported or
  invalid counts appear as `None`, not an invented zero/cache miss.

## Cache interpretation

Fixed system instructions already precede user inputs. Preserve that exact
ordering. Do not send provider-specific cache parameters to an unverified
OpenAI-compatible gateway. Only a successful provider response with positive
`usage.prompt_tokens_details.cached_tokens` establishes a reported cache hit.
Zero means a reported miss; absent/invalid usage means unknown. Enable INFO for
`wellness_backend.providers` in the server's existing logging configuration to
collect these events. Avoid enabling unrelated HTTP/body debug logging.

The events are diagnostics, not a medical-answer cache or proof that caching is
supported. They do not shorten output generation, remove model reasoning or
guarantee identical outputs. A new answer is generated on each request.

## Verification and limits

Use the existing offline suite, pytest and Ruff, plus serial-vs-batch regression
against in-memory Qdrant and synthetic message capture in both supported
locales. The latter verifies identical model payload data/options, two calls per
case, unchanged common safety and unchanged planning prompt except its version.
Coverage includes ties, reversed library/query order, duplicate/archived text,
normal/deep limits, empty scopes, invalid dimensions and incomplete batches.

Prompt measurements are character counts, not tokenizer/billing measurements
or latency claims. Batch count reductions exclude unchanged embeddings,
collection readiness checks and model calls. In-memory Qdrant is not a real
network/HNSW performance benchmark. Real-model quality and production p50/p95
require a separate representative comparison; mocked output cannot prove them.

The source was prepared in a disposable copy because the independent backend
is outside this session's writable roots. Follow the app project's checked
application/rollback manifest; do not describe this candidate as activated.
