# Model judgment comparison

On six previously reviewed source cases, `gpt-6.3-astra` at high effort returned the expected judgment for all 18 claims in both fresh runs. `gpt-6-luna` at medium effort returned 17/18 and 16/18. This compares those two configurations on supplied evidence, not independent discovery or general accuracy.

| Configuration | First run | Second run | New input plus output tokens, both runs | Cached input, separately |
| --- | --- | --- | ---: | ---: |
| gpt-6-luna, medium | 17/18 | 16/18 | 48,215 | 170,448 |
| gpt-6.3-astra, high | 18/18 | 18/18 | 47,556 | 318,081 |

These are three claims per case. Repeating cases does not create 36 independent real-world tasks. Cases deliberately cover difficult or previously misclassified behavior; they are not a random sample of the 302 pending change packets.

## What was tested

Both configurations received the same 37,446-byte packet with 27 source evidence sections and no expected labels. Cases cover an undecorated model property, cursor APIs versus bounded lists, two different table-copy resources, workspace notification defaults consumed indirectly by client writes, native content codecs, and onboarding capability fallbacks. Expected labels and grading rules were recorded before dispatch. Each claim required a label, citations, a short reason and confidence.

All errors occurred in the model-property case. One Luna run abstained where the supplied decorator mechanism allowed a definite refutation. The other invented a decorator on the new field and claimed a reflected attribute was added, with confidence 0.99; it also abstained on whether an unreviewed additional dependency prevented closing the capability. The three wrong labels consist of two conservative abstentions and one positive claim contradicted by source. All five other cases were correct in both Luna runs.

Both Astra runs distinguished the TypeScript declaration from attributes explicitly registered by the `Prop` decorator. They also preserved the other open dependency. Coordinator review checked each candidate's reasons and citations against source evidence, in addition to exact-label scoring.

## Selective escalation

A router compared only the two Luna outputs. Disagreement on two claims selected one whole case for an independent Astra review, without consulting expected labels. The review corrected all three claims in that case. Combining it with the remaining cheap-model judgments produced 18/18 for one routed trial.

The extra review used 4,896 new input plus output tokens and 76,011 cached input tokens. Two cheap runs plus that review used 53,111 new input plus output tokens and 246,459 cached input tokens for one final answer set. This does not establish lower monetary cost than one strong run. Tariffs were unavailable, input/output prices differ, and cache behavior varied. Agreement can conceal shared mistakes. Self-reported confidence would not have caught the false claim.

All five candidate runs together used 100,667 new input plus output tokens and 564,540 cached input tokens. Preparation, coordination, source checking and scoring are additional work. Their earlier checkpoint records 64,970 new input plus output tokens and 3,009,339 cached input tokens; subsequent reporting is excluded. These are runtime counters, not invoices. No latency or monetary saving is claimed.

## Verification and replay

Exact runtime records confirm the requested models and effort levels. All four initial runs read every evidence section; escalation read its seven assigned sections. No read errors, truncated outputs or reads of expected labels were observed. File isolation was instructed and checked through tool calls, not enforced by a separate filesystem sandbox.

The scorer rejects missing answers, duplicate claims, invalid labels and unrelated evidence IDs. Changing one valid label changes its score by one. It does not replace semantic review of reasons.

Artifacts are in `/workspace/platform-selfhost-access/upstream-ledger/model-comparison-v1/`.

```bash
node /workspace/platform-selfhost-access/upstream-ledger/model-comparison-v1/score.mjs
python3 /workspace/platform-selfhost-access/upstream-ledger/model-comparison-v1/collect-runtime.py
node /workspace/platform-selfhost-access/upstream-ledger/model-comparison-v1/summarize.mjs
```

These recheck existing outputs and runtime evidence. Repeating inference requires fresh agents with the recorded configurations and identical `input.md`, separate output files, and no access to expected answers in their instructions. Escalation input and routing are retained separately. Do not overwrite the frozen trial for a new run.

## Practical conclusion

The cheaper configuration handled most supplied-source judgments but should not independently approve semantic compatibility conclusions based on this pilot. The stronger configuration was consistent on these cases. This supports testing cheap initial extraction with strong review of consequential contract decisions. It does not prove an economical routing policy, sufficient confidence thresholds or end-to-end reconciliation cost. Maximum effort was not required for the strong configuration here; lower strong-model effort and higher cheap-model effort were not tested.
