# Luna primary wave: 24 additional packets

All 24 selected packets produced valid primary drafts covering 53 changed paths. Together with wave004, 36 packets now have primary drafts. These are inventories of local source changes and follow-up questions, not accepted compatibility decisions.

The same bounded recipe ran with one frozen source packet per fresh `gpt-6-luna` worker at high effort. All 24 passed without report repairs. Validation checks packet identity, complete assigned path coverage, frozen input hashes, output schema and source line intervals. Negative controls reject a missing path, a wrong packet ID and an invalid interval. These checks establish artifact integrity, not the truth of every interpretation.

The drafts contain 34 overlapping candidate statements and 105 question strings. These counts include translations, deployment instructions and test expectations; they do not count distinct features, defects or independent verification tasks. The source selection spans six strata, with bounded packet sizes and fixed size quantiles. It is not a random sample. Large packets and deferred sensitive areas remain in the inventory.

## Two source comparisons completed

The previous wave's inbox candidate led to a concrete three-way comparison. Current Platform's inbox starts with 1,000 activity notifications and can increase that limit by 1,000 when scrolling. Its `hasMore` value is a threshold heuristic rather than proof that another record exists. The paired current Huly inbox implementation retains the fixed activity limit. Our notification listing operation performs one bounded query and returns an array. It supports ordinary listing; continuation is not exposed by that operation. This comparison does not establish deployed behavior or a defect in ordinary listing.

The planner trace initially risked overstating an absence in Huly. Following the actual counterpart showed that Huly already has a generic document-to-ToDo popup, including object attachment and configurable work slots. Platform adds a specialized chat-message action: its popup saves a ToDo and work slot, deriving the title from the first message line and a description containing a message link. The paired Huly popup starts with blank text fields. Our client has ToDo creation and reading operations. Visibility of the actions in a running UI, persistence timing and complete client coverage remain unverified here. It would be incorrect to report that Huly lacks all message planning.

Both traces were revised after counterpart challenges. Their reports now retain the narrower claims and open runtime questions. A separate executable check verifies 26 source-reference bindings against the pinned Git revisions and line bounds. A `PASS` in those reports means the scoped source investigation completed; it is not a runtime compatibility certificate.

Other draft candidates include calendar creation deduplication within an employee-activation batch, meeting-minutes attachment modeling, unavailable Gmail sender handling, portrait video controls, selectable UI categories and search, emoji matching, and automatic paragraph/heading text direction. Each still needs an appropriate counterpart or behavioral check before a support decision.

## Reproduction and remaining work

Artifacts are under `/workspace/platform-selfhost-access/upstream-ledger/wave-005-luna-primary/`, including frozen `units/*/input.md`, reports, `validation.json`, `primary-drafts.json` and `followup-queue.json`.

```bash
node /workspace/platform-selfhost-access/upstream-ledger/wave-005-luna-primary/validate-units.mjs
node /workspace/platform-selfhost-access/upstream-ledger/wave-005-source-verification/check-evidence.mjs
```

The targeted reports and evidence are in `wave-005-source-verification/inbox/` and `planner/`. No live tests or product changes were performed in this wave. Canonical current acceptance remains 2 of 304 changed packets source-reviewed, with 302 pending and 3,176 unresolved capability decisions. Primary drafts reduce repeated discovery work but do not close those decisions.

Per the user's instruction, Luna token expenditure is no longer measured or optimized. Execution tracks completed work, failures and latency. No Astra delegates were started. Wave006 expands the same recipe to a larger parallel batch; source interpretation remains subject to counterpart checks and behavior verification.
