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
