# Historical initialization and incremental discovery experiment

The bounded discovery experiment succeeded. Reviewers received pinned source paths selected by source stratum and dependency fanout, without the expected feature names. Starting at the paired editor kit, they followed delegated CommonKit/ServerKit composition and discovered Platform GIF and callout nodes. A separate registration review discovered the GIF library and workspace notification defaults. This is evidence that the process can find these cases without a feature-specific search prompt; it is not evidence that every capability has been reconciled.

The historical Platform composition at `6fcd1b3d38faf2cc84384aa7e5850bc11b3aa9e7` lacks the two node registrations. The current composition at `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` contains them. Both introduction commits are reachable from current and absent from historical history. Callout developed on a parallel branch; the historical pin need not be its ancestor. Independent source evaluation and an executable check agree; deleting either discovered case makes the evaluator fail.

## Actual client behavior

Fresh testing against Platform VERSION `0.7.445`, MODEL_VERSION `0.7.438`, used client source `affd8ff2bfe6330badc1e5d3a4f78e76dba285ae` rebuilt with isolated Linux dependencies. The isolated snapshot matched 968 relevant tracked files at that pin.

| Document content | Fresh browser reopen | CLI read | MCP read |
| --- | --- | --- | --- |
| Ordinary Markdown | Not captured separately | Exit 0, expected Markdown | Expected structured content |
| Native callout | Stored callout node present | Exit 1, `INTEGRATION_FAILED` | `isError=true`, `HulyConnectionError` |
| Native GIF | Stored GIF node present | Exit 1, `INTEGRATION_FAILED` | `isError=true`, `HulyConnectionError` |

Creation invoked the live editor's registered commands, not toolbar controls. The GIF used an external placeholder URL: provider integration and image download were not tested. MCP's process exit was zero even for failed tool responses; the response's `isError` field establishes the failure.

The client delegates Markdown conversion to `@hcengineering/text-markdown` 0.7.21. Its serializer has neither node handler and throws on unknown node types. Platform has registered handlers. The client translates this content failure into misleading connectivity/retry guidance. Current paired Huly source lacks the corresponding native node registrations. Installed Huly is the older s0.7.409; this run does not certify latest deployed Huly. Image digests were not freshly captured.

## Repeating the checks in this environment

Artifacts live in `/workspace/platform-selfhost-access/upstream-ledger/wave-003/`.

```bash
node /workspace/platform-selfhost-access/upstream-ledger/wave-003/evaluate-heldout.mjs
node /workspace/platform-selfhost-access/upstream-ledger/wave-003/integrate-source.mjs
```

The first checks the held-out cases against exact Git source and discovery evidence; it does not rerun blind agent discovery. The second composes eight new source mappings into the partial receipt while retaining all existing IDs and unresolved causes.

The live reproduction uses the separate `platform.env`, existing browser authentication state, installed Playwright and the isolated built CLI/MCP artifacts. It resets only the disposable document recorded in `live-content/create.json`.

```bash
set -a
source /workspace/platform-selfhost-access/platform.env
set +a
unset HULY_TOKEN HULY_PROFILE
LD_LIBRARY_PATH=/tmp/bsg-browser-libs/root/usr/lib/aarch64-linux-gnu \
  node /workspace/platform-selfhost-access/upstream-ledger/wave-003/live-content/reproduce.mjs
node /workspace/platform-selfhost-access/upstream-ledger/wave-003/integrate-live.mjs
```

Keep evaluator expectations out of future discovery assignments. These commands replay evidence checks and a known regression; they do not constitute a fresh blind experiment.

## Remaining work and cost limits

The partial current inventory contains 3708 behavioral mappings. Eight were added by this source wave; this is not eight independently tested product features. Two of 304 changed source packets are fully reviewed, 302 remain pending, and 3176 existing mappings retain unresolved current source support. The broad current baseline is not accepted. The original historical receipt is unchanged.

One shared task-model change was qualified separately for 82 dependency relationships. Eighty-one had other changed dependencies and stayed open. A single label capability could retain its source judgment after all nine recorded direct references were qualified. This prevents a small proof from silently clearing unrelated work.

Whole-file AST normalization reused zero files and had poor return. Named declarations remain a navigation aid, not a semantic proof. This continuation's token-counter checkpoint is recorded in `cost-checkpoint.json`; it was expensive and does not establish a cheaper recurring run or a measured speedup. Reuse is demonstrated only for the specific qualified dependencies. Full recurring cost remains unproven.
