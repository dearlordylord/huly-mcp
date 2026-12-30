# Offline MCP discovery and issue-read benchmark

This benchmark freezes the controls for #379 before behavior changes. It uses the
production registry, registration layer, request-scoped MCP HTTP protocol handler,
operation dispatch, output codecs, and tool-response serializers. Requests run in
memory through `HttpRouter.toWebHandler`. It opens no listener and makes no network
request. Only the Huly service port is replaced by an injected deterministic
read-only fixture store. No tool operation or response is replaced.

Run from the repository root with the pinned dependencies installed.

```sh
pnpm bench:mcp --output=.bench/candidate.json
pnpm bench:mcp:check
```

Create `.bench` before writing there. `bench:mcp:check` runs the correctness checks,
compares two independent fresh processes, and proves that wrong facts, omitted
warnings, scope leaks, unexpected errors, and missing cases each fail their own
gate. CI runs this command on Node 22.23.5 and 24.22.3. Timing is deliberately absent.
These measurements establish serialization cost and call counts, not production
latency or billed model usage.

## Frozen controls

`test/fixtures/mcp-benchmark/corpus-v1.json` contains synthetic SDK records and
markup. `expectations-v1.json` owns independently specified facts and acceptable
search tools. It contains the fixed seventeen primary searches, five schema tools,
and ten separate held-out searches. Misses and scoped-out targets are excluded
from recall denominators. Every returned search hit must remain visible. Search
failures in the old catalog are recorded as failures, not relabeled as successes.

The corpus has thirty open issues, newer closed decoys, two assignees and authors,
custom status names, two statuses in one category, labels, and a milestone. A
separate context issue has fifteen comments, children, both blocking directions,
a related issue, a document, and a missing relation target that must warn. Expected
facts remain fixed when implementation changes. The old open-work task combines
three status-category reads and globally sorts their results. The assigned task
uses the same union with an assignee filter.

The paired thirty-row native read uses `hasAssignee: true, limit: 30` to exclude the
unassigned closed decoys. Its ordered stable IDs equal the open-work task. Future
compact results must match those same IDs. The context control composes detail,
comments, children, and relations. It selects the newest ten from all fifteen
comments. The separate limit-ten scenario proves that the old oldest-first reader
cannot retrieve the newest ten without increasing its limit. That gap is explicit.

`baseline-v1.json` is the named historical result. Regenerate an observational copy
with the original source revision and the same fixture and tokenizer.

```sh
pnpm bench:mcp --output=.bench/regenerated-v1.json
```

Initial baseline publication requires independent review and an explicit command.
The command refuses to overwrite an existing file.

```sh
pnpm bench:mcp --freeze --reviewed-baseline
```

Rebaselining requires explicit review. Preserve v1 and publish a new named control
with `--baseline=test/fixtures/mcp-benchmark/baseline-v2.json --freeze
--reviewed-baseline`. Never rewrite the historical fixture or expected answers to
make a candidate pass. Add candidate tasks in `candidate-scenarios.mjs`; they append
calls and facts without changing the historical controls. Add each feature's
budget assertion to `compareBaseline` with that feature.

## Accounting

Each call records arguments, discovery or invocation classification, SDK reads,
warning codes, and separate text and structured result metrics. Each optional
structured metric includes its payload digest. Comparison reports each increase
in discovery definitions, wire bytes, text and structured costs, SDK reads, and
profile or task-path call counts separately. Model-space reads
are counted separately from backend port reads; their sum is the SDK read count.
These are fixture port calls, not measured production network requests. The gate uses
compact JSON of JSON-RPC `result.structuredContent.result` for default unpinned
auto Codex searches and schema lookups. Search and schema savings are
`1 - candidate median / baseline median` using unrounded counts. List savings
compare the frozen native thirty-row summary with candidate compact and also
report candidate summary on the same ordered IDs. Keep each individual regression
in the comparison report and recheck budgets against the final catalog.

UTF-8 wire counts use Effect's production `RpcSerialization.ndJsonRpc` serializer,
a fixed string request ID, exact JSON-RPC framing, request metadata, and a trailing
LF. They describe the stdio JSON frames for the actual in-memory protocol results,
not HTTP headers or TLS overhead. Discovery records both name, description, and
input-only definitions and full definitions. Text metrics count the JSON content
blocks. Structured metrics count only compact `structuredContent.result`. Never
sum these two representations as model usage.

Each task reports a known-tool path and a cold path assembled from its measured
listing, searches, schema retrievals, and invocations. The labels identify every
included call. Native cold paths include listing only. The pinned profile exposes
`list_issues` and `get_issue` directly while retaining the full deferred proxy
catalog. Strict scope permits issue tools and the comment/relation component reads,
and rejects out-of-scope schema lookup and invocation. These are simulated client
profiles. They are not evidence of a real Codex or Claude Code client session.

The tokenizer is the exact dev dependency `js-tiktoken@1.0.21` with bundled
`o200k_base` ranks. No ranks are fetched at runtime. Results record its data SHA-256,
fixture and expectation hashes, catalog hash, source revision, Node, OS, and CPU
architecture. Benchmark imports live only under `scripts`; runtime entrypoints do
not import the tokenizer.

## Search budget

`#381` adds `search-ranking` scenarios through the actual proxy protocol dispatch
and requires at least 50% savings in the frozen default Codex search median.
The historical primary and held-out recall gates still apply to every proxy
profile. The added scenarios check tracker intent, scoped literal matches,
default five results, Unicode preview lengths, and preserved mutation warnings.
No historical fixture, expectation or baseline is rewritten. `pnpm bench:mcp:check`
runs these checks and the existing deterministic comparison and negative controls.

The read-only stdio scenario `bash scripts/integration_test_search_discovery.sh`
checks full, pinned and strict discovery against the built server. It is authored
for the final authorized integration campaign; offline benchmark checks do not
constitute live Huly certification.

## Input-focused schema lookup budget

The five frozen `schema:` calls now measure default input-focused lookup. Each
must omit the `outputSchema` key while preserving the exact registered input
schema and full metadata. Additive `schema-output:` calls pass
`includeOutputSchema: true` and compare the complete result to its registry entry.
Both representations still pass the production result codec and text parity
checks. The default auto-Codex median must be at most half its frozen v1 median.
The comparison reports each tool's baseline, default and opt-in tokens, both
medians and the unrounded reduction. Opt-in cost is reported separately and is
excluded from the default median. Historical controls and negative controls remain
unchanged; added opt-in calls remain visible in the profile counts.

## State filtering

State candidates append one-call open and assigned-open scenarios without changing
historical controls. Each compares complete summary rows with the frozen union
facts and asserts one issue selection using all four open status IDs. Additional
candidates combine state with assignee, creator, label, milestone, title and parent
filters under a global limit. Call records retain every SDK read, including model
status reads and summary enrichment. Live MCP/CLI parity is executable through
`scripts/integration_test_issue_state.sh` with `ISSUE_STATE_PROJECT` and
`ISSUE_STATE_ASSIGNEE` set to the final certification fixture. Live execution remains
part of the combined epic campaign.

## Compact list candidate

The additive `candidate-summary-30` and `candidate-compact-30` invocations select
exactly the frozen thirty paired rows. Both assert independent summary facts,
ordered stable IDs and exact compact keys. The compact result must use at least
40% fewer o200k_base tokens. All four exposure profiles run the pair, followed by
paired state and metadata filters. The injected SDK port asserts that an
unfiltered compact list performs only project, workflow status and issue reads.

Read result-only savings from the pair's semantic checks. The recorded call
metrics retain proxy wrappers and wire request/response bytes separately. Native
schema growth remains visible in `tools/list` full definitions and output-schema
lookup deltas against the immutable historical baseline. Additive edge contracts
cover moved IDs, empty titles, absent metadata, omitted optional fields and
warnings from label filtering that compact still performs.

The authored live fixture is `scripts/integration_test_issue_compact.sh`. Set
`ISSUE_COMPACT_PROJECT` to the certification fixture project and
`ISSUE_COMPACT_MOVED_ID` to a stable issue ID already moved into that project.
It compares explicit summary/compact views and CLI JSON with and without each
state selector, then checks the moved identity, human columns and help. Live
execution is pending final certification under the combined campaign.

## Advisory timing instrumentation

`makeRuntime` accepts an optional `observeTiming` sink. It measures with the
installed Effect Clock's monotonic nanoseconds from dispatch through complete
HTTP response text receipt, before JSON parsing, codecs, tokenizer or wire size
accounting. Failed receipts are retained. Timing remains separate from the
repeatable serialization report and does not establish production latency or
billed savings. The final paired driver must retain at least five alternating
baseline/candidate repetitions, task equivalence, raw samples and failures.
An instrumented baseline snapshot must identify its original source revision and
exact instrumentation hashes; the frozen baseline must remain untouched.

## Paired observational driver

Run `pnpm bench:mcp:paired --baseline-root=/path/to/read-only-baseline --manifest=test/fixtures/mcp-benchmark/paired-tasks-v1.json --output=/path/to/paired.json`.
The manifest covers discovery, default and opt-in schema lookup, open and assigned
open lists, known issue detail, thirty compact rows and bounded working context.
It runs 29 applicable task/profile pairs. Native Claude Code omits proxy-only
discovery/schema tasks. Codex uses invoke_tool; pinned list_issues/get_issue remain
first-class calls. Strict issue scope uses its actual proxy-only exposure.
Each task supplies shared expected facts and separate baseline/candidate request
sequences and fact paths. Collected facts merge complete arrays, sort old status
categories by modification time, select the newest comments, and project summary
children to compact fields. Whole arrays are compared, including order and full
bodies; extra or missing rows fail. Exact warning codes
and error states are checked before the task contributes a timing summary. Record
an explicit `gap` for newest comments unavailable through old bounded operations.
The equivalent context control reads all fifteen comments with limit 50 and then
selects the newest ten. The old limit-ten path cannot establish equivalent savings.
The baseline has no per-group limit/hasMore metadata; the dedicated candidate
context scenario verifies those contracts. Large-body stress evidence is separate
from the frozen fixture used by this manifest.
The historical corpus, expectations and baseline JSON remain unchanged.

The default is five paired repetitions, alternating which revision runs first.
Each side starts in a fresh process. Raw per-request timings, separate cold
`tools/list` receipt timings, wire/token/backend-read accounting, failures and
per-task minimum/median/maximum milliseconds are retained. Set a finite worker
hang guard with `--timeout-ms=120000`; repetitions below five are rejected.
`accepted` stays false on any worker, semantic or source-freeze failure. Failed
observations remain in the report and never contribute to timing summaries.

For a Git archive without `.git`, pass `--baseline-revision=<full-source-SHA>`.
The driver verifies every baseline source/package/lock byte against that revision's
Git objects available in the candidate checkout before and after the run. It
bundles the same instrumented harness against each source tree without writing
the baseline. Only `protocol.mjs` imports current source contracts to parse both
revisions, including additive candidate-only payloads. Runtime registry, dispatch,
operations and fixture service ports resolve against the selected production
revision; missing baseline production modules fail bundling without fallback.
Provenance includes exact source and harness hashes, bundle hashes,
control and manifest hashes, package versions and the original source revisions.
The snapshot is observational instrumentation, not a replacement frozen baseline.
These injected-fixture measurements are advisory offline evidence and cannot
establish production latency, billed savings or real client-session behavior.

`pnpm test:discovery-process` tests fact rejection, alternating order, timing
receipt boundaries and the scoped campaign's quality-before-fixture sequencing.
The discovery campaign also reuses the stock coordinator's receipt, fingerprint,
lock, finite timeout and process-custody contracts.

## Bounded issue context

`candidate-working-context` checks the complete bounded result against the frozen standalone detail, comment, child and relation facts. It records one invocation with independently bounded sections and bounded SDK reads. The overflowing discussion comparison records a semantic gap: oldest-first standalone comments cannot retrieve the newest discussion window. The controls remain unchanged.

Measure large bodies separately with:

```bash
node scripts/run-bundled.mjs scripts/mcp-benchmark/context-bodies.mjs --measure-context-bodies
```

This additive fixture retains one full discussion body and one full description of approximately 64 KiB each, checks all facts against four equivalent standalone reads, and reports UTF-8 bytes, tokenizer estimates, invocation counts and backend reads for each profile. It does not claim production latency or billed savings. Paired timing belongs to the final campaign driver.

The executable live fixture is `bash scripts/integration_test_issue_context.sh`. It checks populated, truncated and moved stable-ID reads through fresh native and proxy SDK sessions plus CLI JSON/human output. It verifies inverse predicates, backend sort/limit behavior, and uses a private ownership ledger with bounded cleanup. Live execution remains pending the authorized final certification campaign.
