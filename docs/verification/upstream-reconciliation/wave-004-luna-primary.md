# Luna primary wave: twelve packets

Completed primary source drafts for all 12 selected packets and their 27 changed paths. Workers used `gpt-6-luna`; no Astra agent was started. This wave identifies local changes and follow-up questions. It does not accept compatibility mappings or certify deployed behavior.

## What the drafts provide

The wave covers two packets each from shared packages, models, product plugins, servers, resources, and build/documentation. Selection used fixed size quantiles among bounded eligible packets. Old and current changed Git blobs total 304,937 bytes. The selection is not a random sample or a full-reconciliation cost estimate.

| Area | Concrete candidate for further source tracing |
| --- | --- |
| Notifications | New inbox loading/pagination interface; workspace default resolution; request-local provider coverage and suppression records |
| Planner | A chat-message action opening a planning popup; email-provider defaults for new ToDos |
| Controlled documents | Metadata title updates now resolve and check the stored metadata target before constructing an update |
| Text editor | GIF insertion handler declaration and labels for adding multiple table rows |
| Panel and theme | Optional activity printing and direction-relative table header alignment |
| Model assembly | GIF model registration, application labels, Questions default, and empty model/migration extension seams |
| Resources and documentation | Translation keys, development branding entries, fulltext configuration documentation, and upstream engineering instructions |

The 22 candidate statements overlap, include previously known findings, and include documentation or test expectations. They are not 22 distinct features or defects. The 55 question strings also overlap and are not 55 independent verification tasks. No new defect was confirmed and no live test was run in this wave.

The next useful source checks are the inbox implementation and our listing contract, notification coverage producers/consumers, planner action persistence, ToDo email defaults, controlled-document metadata consumers, and print caller/style composition. These establish actual consequences before any support classification or product fix.

## What execution showed

The initial four Luna `medium` workers each received three autonomous source-review packets. All returned without the required drafts; one resumed attempt also remained incomplete. That work and its cost are retained.

The successful retry used one fixed source packet per fresh Luna `high` worker. A script supplied exact old/current source and full diffs; the requested artifact was narrowed to local changes and explicit unknowns. All twelve drafts were produced. Because input preparation, scope, and effort changed together, this does not isolate an effort-level effect.

Mechanical checks caught two reports copying the example repository instead of the actual Huly packet identity. Luna corrected both. Source review also narrowed an asserted locale-helper effect to the observed argument change, leaving helper semantics unconfirmed. One failed read command was successfully retried. No truncated source outputs were observed in the completed unit runs.

The reusable recipe is fixed source preparation, one packet per Luna worker, structured drafts, and deterministic identity/path/evidence checks. A primary draft must retain unknowns. Model confidence and agreement do not close them.

## Cost and limits

| Luna work | New input plus output tokens | Cached input, separately |
| --- | ---: | ---: |
| Failed initial attempts | 34,550 | 550,846 |
| Completed units and corrections | 177,738 | 2,487,389 |
| Total workers | 212,288 | 3,038,235 |

Coordination is additional. A checkpoint of the inherited `gpt-6.1-sol` coordinator recorded 87,990 new input plus output tokens and 10,136,659 cached input tokens; later reporting is excluded. Thus no Astra workers were used, but the entire process is not claimed to be Luna-only. These are token counters, not invoices; no monetary saving or speedup is inferred.

Validation checks exact packet/path coverage, frozen input hashes, source line bounds and output schema. Three negative controls reject omitted paths, wrong packet identity and invalid evidence intervals. Source path headers for all 27 assigned paths appeared in candidate tool outputs. These checks do not establish semantic correctness of every draft statement.

## Artifacts and reuse

Artifacts are under `/workspace/platform-selfhost-access/upstream-ledger/wave-004-luna-primary/`: `result.json`, `primary-drafts.json`, `followup-queue.json`, `validation.json`, runtime/read audits, and the twelve `units/*/report.json` files. Initial assignments and failed-attempt instructions remain as history.

```bash
node /workspace/platform-selfhost-access/upstream-ledger/wave-004-luna-primary/validate-units.mjs
```

This rechecks existing drafts and composes the next source-check queue. It also updates `/workspace/platform-selfhost-access/upstream-ledger/primary-index.json` with packet IDs and input/report hashes. Subsequent waves can skip unchanged primary work while keeping it separate from acceptance. Do not regenerate or overwrite frozen unit inputs when starting a new wave.

The canonical inventory remains 2 of 304 changed packets source-reviewed, with 302 pending. Twelve of those pending packets now have drafts from this wave; 290 were outside it. No support judgment or canonical receipt was changed by the primary wave.
