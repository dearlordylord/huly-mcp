# Parallel Luna wave: 48 additional packets

Completed all 48 selected primary source reports, covering 99 changed paths. Final executable validation reports 48 valid, zero pending and zero invalid. All three negative controls reject their deliberately broken reports. Together with waves004 and005, the primary index now contains 84 unique packets covering 179 changed paths.

An independent final check recomputed every indexed report and input hash, verified that the previous 12+24 entries remain, and confirmed that the original historical receipt is byte-for-byte unchanged. This establishes preservation and mechanical coverage, not semantic acceptance.

## Execution and corrections

New delegates used `gpt-6-luna` at high effort. A Luna dispatcher maintained up to four source workers, within the six-slot runtime limit including the root and dispatcher. Every final report came from a fresh one-packet assignment with fixed historical/current source and a complete diff. No Astra delegates or Luna token/cost collectors were used.

The dispatcher required root oversight. It initially dispatched multi-packet jobs; these were interrupted before producing reports. It later reused one worker for a different packet. That packet was reviewed again by a fresh worker. The first report was overwritten without the requested archive; that intermediate artifact is not recoverable from the final report and was not reconstructed. A separate report cited an evidence interval beyond the file's length; validation rejected it and Luna corrected it. These are orchestration and artifact errors, not product defects. This run supports parallel primary review with checks; it does not establish an unattended dispatcher as reliable.

Selection spans the six source strata, taking up to eight bounded packets from each and filling shortages deterministically. Packets contain at most eight changed paths and 110,000 old-plus-new Git blob bytes. Total changed Git blob occurrence volume is 1,193,055 bytes. Large packets and deferred sensitive areas remain pending; the selection is not a full-reconciliation throughput estimate.

## What the reports provide

The 75 overlapping candidate statements and 154 question strings include model changes, implementation changes, tests, translations and deleted build files. They are not counts of distinct capabilities or defects. Examples requiring further comparison include read-only audit field registration, notification email decisions, timer batching, meeting attachment resolution and telephone-channel actions.

One report raises a specific suppression-key question: Gmail handler code reads a notification ID while its new test fixtures appear to populate suppression entries with an attached-object ID. The producer/consumer contract and executable test result remain unverified. Other reports explicitly distinguish TypeScript interface members from registered runtime fields. Root sampled candidate summaries and selected full reports; it did not semantically certify all 48.

No live product tests or product changes were performed. Canonical current acceptance remains 2 of 304 changed packets source-reviewed, with 302 pending and 3,176 unresolved capability decisions. The 84 primary drafts remain separate from those decisions. The two deeper source comparisons from wave005 also retain their runtime limitations.

## Replay

Artifacts reside in `/workspace/platform-selfhost-access/upstream-ledger/wave-006-luna-primary/`. Frozen inputs and reports are in `units/`; `manifest.json`, `validation.json`, `primary-drafts.json` and `followup-queue.json` preserve selection and results. The project checkpoint is `.audit/reconciliation-luna-wave-006.todo.md`.

```bash
node /workspace/platform-selfhost-access/upstream-ledger/wave-006-luna-primary/validate-units.mjs
```

The next stage is to group related candidates, trace counterparts and consumers, and choose behavior checks before accepting support decisions. More primary drafts alone do not close reconciliation.
