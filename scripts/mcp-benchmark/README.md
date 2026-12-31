# Discovery and issue-read benchmarks

Run the offline checks from the repository root with the pinned dependencies installed:

```sh
mkdir -p .bench
pnpm bench:mcp --output=.bench/candidate.json
pnpm bench:mcp:check
pnpm test:discovery-process
```

The benchmark uses the production registry, MCP HTTP handler, operation dispatch,
output codecs, and response serializers. Requests run in memory through
`HttpRouter.toWebHandler`. An injected read-only Huly fixture replaces network
access. No listener or live Huly credentials are required.

## Controls and correctness

The controls are in `test/fixtures/mcp-benchmark/`:

- `corpus-v1.json` contains synthetic issues, statuses, people, comments, and relations.
- `expectations-v1.json` defines expected facts and acceptable search tools.
- `baseline-v1.json` contains the reference measurements.
- `paired-tasks-v1.json` defines MCP comparison tasks and exposure profiles.
- `cli-paired-tasks-v1.json` defines five business tasks in human and JSON formats.

Keep reference controls unchanged when testing a candidate. Add candidate scenarios
in `candidate-scenarios.mjs`. Search checks cover primary and held-out recall,
visibility, ranking, preview lengths, and mutation warnings. Schema checks cover
input-only lookup and explicit output-schema lookup. Issue checks compare complete
facts, ordered IDs, warnings, state filters, compact fields, and bounded context.

The token budgets require at least 50% median savings for default search and schema
lookup, and 40% savings for the thirty-row compact result. Recall must not decrease.
`bench:mcp:check` compares independent fresh processes and checks that wrong facts,
lost warnings, scope leaks, errors, and missing cases fail acceptance.

To create a separately reviewed reference, choose a new filename:

```sh
pnpm bench:mcp --baseline=test/fixtures/mcp-benchmark/baseline-v2.json --freeze --reviewed-baseline
```

The command refuses to overwrite an existing reference.

## Paired comparisons

Use a read-only checkout or archive of the reference production source:

```sh
pnpm bench:mcp:paired --baseline-root=/path/to/baseline --baseline-revision=<full-SHA> --manifest=test/fixtures/mcp-benchmark/paired-tasks-v1.json --output=.bench/mcp-paired.json
pnpm bench:cli:paired --baseline-root=/path/to/baseline --baseline-revision=<full-SHA> --output=.bench/cli-paired.json
```

The drivers verify source files against Git objects before and after measurement.
They run at least five alternating reference/candidate pairs in fresh worker
processes. Missing reference production modules fail bundling. Each report retains
source, control, module, bundle, and tokenizer hashes, raw observations, failures,
and timing minimum, median, and maximum. A failed observation cannot contribute
to an accepted timing summary. `--timeout-ms=120000` sets the worker timeout.

The MCP manifest covers discovery, schema lookup, open and assigned work, known
issue detail, compact lists, and working context across applicable native, proxy,
pinned, and strict-scope profiles. These profiles simulate client exposure.
Actual Codex and Claude Code sessions require separate verification.

The CLI comparison uses the production command catalog, argument parser,
`runCliToolWithPorts`, and renderer. Each task runs in both human and JSON formats.
Reports retain exact arguments and stdout, warning codes, SDK reads, bytes, and
token estimates. JSON output must match the complete operation result. Human
output is a projection, so its byte differences do not establish full-body savings.
The known-issue human formatter limitation is tracked in
[#401](https://github.com/dearlordylord/huly-mcp/issues/401).

## Measurement boundaries

SDK reads count fixture port calls, with backend and model reads reported
separately. They do not measure production network requests. Wire sizes use the
production JSON-RPC serializer, fixed request IDs, metadata, and trailing LF.
Text and structured representations are reported separately and must not be added
as model usage. Token estimates use pinned `js-tiktoken` and bundled `o200k_base`
ranks. They do not measure billed tokens.

MCP timing covers dispatch through complete HTTP response text receipt, including
server decoding and encoding. CLI timing covers argument parsing through operation
execution and captured stdout writes. CLI rendering uses a non-TTY terminal with
the default width and no color. Both exclude runtime construction, module loading,
bundling, observer validation, and tokenization. Neither measures process startup
or production latency.

Measure full description and discussion bodies separately:

```sh
node scripts/run-bundled.mjs scripts/mcp-benchmark/context-bodies.mjs --measure-context-bodies
```

This check compares one bounded context call with four component reads on the
same complete bodies. Payload overhead remains visible in the report.

## Live verification

The discovery campaign uses these fixtures:

- `scripts/integration_test_search_discovery.sh`
- `scripts/integration_test_issue_state.sh`
- `scripts/integration_test_issue_compact.sh`
- `scripts/integration_test_issue_context.sh`
- `scripts/integration_test_tool_scope.sh`

Follow [the integration testing policy](../../INTEGRATION_TESTING.md) for fixture
configuration, preparation, receipt reuse, time limits, and cleanup. Offline
benchmark acceptance does not certify live Huly behavior.
