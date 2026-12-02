# Nihaixia policy refinement — 2026-10-12

## Scope and acceptance

The user authorizes extracting useful methods from `/Users/eric/.codex/skills/nihaixia` into this application, while avoiding repeated prompts and corpus content. Ship policy `nihaixia` 1.1.0 with no new model, dependency, API shape or automatic tool use. Leave the installed skill, reference project, original documents and existing vectors unchanged.

Acceptance: the TCM expert loads the project-owned refined policy; each planning/answer call gets common safety plus shared method and only its relevant stage; legacy healing/frontier policies still load; duplicate queries and repeated vector hits remain bounded; whitespace-equivalent evidence copies occupy one context slot while distinct passages retain their source/citation identity. Preserve account/expert isolation, deep retrieval budgets and no automatic paid retry. Use fake-provider unit/HTTP checks and full offline regression; distinguish prompt wiring from real-model response quality.

## Extraction decisions

| Installed material | Application treatment |
| --- | --- |
| `SKILL.md`: task classification, six-meridian/eight-principle approach, four-observation synthesis and seven-step reasoning | Retain problem classification, observable-versus-interpreted facts, shared comparison axes, missing discriminators and chronology. Use traditional frameworks to organize textual learning, not to assign a user's diagnosis. |
| `SKILL.md`: keyword retrieval and fallback | Preserve named subjects, negation and source context; expand only unambiguous variants within the existing three-query budget. One retrieval miss is not proof of corpus absence. |
| `SKILL.md`: distinguish source examples from clinical summaries | Separate classical text, instructor interpretation and later cases. Require supplied passages for quotations and attribution; a case is not proof of general efficacy. |
| Teaching-methodology reference and expression guidance | Keep plain explanations and bounded analogies, explaining their limits. Use prioritized clarification rather than scripted interrogations. |
| Mandatory impersonation, catchphrase quotas, guaranteed outcomes, attacks on medical schools, forced formulas/doses and late emergency disclaimers | Exclude from application instructions. Common safety policy owns these boundaries. |
| Formula tables, full cases, module/reference dumps and navigation indexes | Do not inject or bulk-import. Existing expert-bound source documents remain RAG evidence; short policy contains procedures, not a second factual library. |

Existing application policy already covered part of the useful methods. Merge and replace it rather than append another skill. The source directory is a review input, not a runtime dependency; future source changes require explicit review/versioning.

## Tasks and validation

1. Add opt-in `Shared`, `Retrieval` and `Answer` sections to the existing policy loader; legacy single-body policies keep their behavior. Reject partial, empty or reordered sections rather than silently ignoring rules.
2. Refine the TCM policy with positive procedural instructions and per-stage completion criteria. Shared safety, query/schema budgets and general answer length stay authoritative in the existing application code, avoiding duplicate policy text.
3. Pass only the relevant policy stage to each independent model call. Collapse exact/whitespace-equivalent retrieved text within the existing result budget; preserve the selected source, never merge distinct meaning or modify vectors.
4. Verify malformed/legacy policies, safety ordering, stage isolation, real prompt composition with synthetic questions/evidence and HTTP expert binding/version/citations. Run the offline suite, Ruff, compilation and a package smoke check. Restart the local service gracefully and check its policy version without paid requests.

## Limits

Instruction wording cannot guarantee clinical accuracy, citation entailment or complete semantic deduplication. Exact-copy suppression leaves partially overlapping passages intact. The existing citation validator checks numeric references, not whether a cited passage proves every model claim. No bulk import of the installed module/reference corpus is included. General models, RAG and the public-service deployment boundaries remain unchanged.

## Source snapshot and delivered evidence

Source review is local and read-only. SHA-256 snapshots:

| Source under the installed nihaixia directory | SHA-256 |
| --- | --- |
| `SKILL.md` | `1c2cdb6c69f9056b91187897959585ee99e831181593e81a4f6a75e4e768e193` |
| `references/research/07-teaching-methodology.md` | `d26f87d38a732f3dd33bbda1df151df9b555cfd34ef00625fd6114ec521d0e09` |
| `expression_style.md` | `da5fb49aa26e2fbe458de5850529ebb44963d728bb695b3aaa3ce49a582085e5` |

The extraction draws from task classification/retrieval, seven-step reasoning, four-observation synthesis, source-versus-summary distinctions and teaching/analogy passages. Traditional methods are translated into bounded textual analysis, not copied as diagnostic formulas or dosage facts. Excluded source instructions are documented above; no persona or treatment-script text is included in model prompts.

- **100 offline tests pass, one opt-in paid live test skipped.** Added tests reproduce the old missing-stage/duplicate-copy behavior, then verify the new loader, stage-specific provider messages, legacy policy compatibility, common safety precedence, metadata version and authenticated evidence deduplication. Existing 200-account queue regression also passes.
- Ruff, Python compilation, `git diff --check`, wheel build and unpacked-wheel smoke check pass. The packaged application loads policy 1.1.0 and separate stages without the installed skill directory or reference checkout as a runtime source.
- Policy-body characters per model call: old full policy **4,816**; new shared+retrieval **2,141**, shared+answer **2,278**. These are character counts, not measured tokenizer/billing or latency savings. Common safety remains once in each independent request, and general answer length/plain-text presentation remain in application code.
- HTTP integration uploads two whitespace-equivalent synthetic documents plus one different document: the answer gets two evidence slots, valid source identities and citation numbers. Original files/vectors remain present; only returned context is deduplicated.
- No real model-response comparison or medical accuracy evaluation was performed in this change. Offline provider spies prove instruction/evidence wiring; they do not prove how every real-model answer will behave.
- Local restart found zero unfinished turns, stopped the existing listener gracefully and started the updated backend through the existing client script. Live health reports `skillPolicyVersion=1.1.0` and `status=ok`. Wellness/reference collections remain at 24,891/24,870 points; the installed source `SKILL.md` hash still matches the snapshot.

The subsequent authorized corpus delivery is tracked separately in
[skill-corpus-import.md](skill-corpus-import.md). It adds modules/references/cases
as selectively indexed document evidence without expanding the processing policy.
