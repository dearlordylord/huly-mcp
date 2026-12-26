# Implementation handoff: resident MCP #323–#328

Historical handoff. On 2026-12-26, cleanup found the recorded temporary implementation directory already absent. The named branch and its committed history were retained. This document does not establish that its earlier uncommitted files remain recoverable. Do not treat the workspace paths or progress statements below as current state.

Scope: only activity after the instruction to implement these tickets. The user paused the implementation goal and requested this handoff in the current directory. **Do not resume implementation merely because this document exists.** No ticket is complete.

## Objective and authoritative requirements

Implement [#323](https://github.com/dearlordylord/huly-mcp/issues/323), [#324](https://github.com/dearlordylord/huly-mcp/issues/324), [#325](https://github.com/dearlordylord/huly-mcp/issues/325), [#326](https://github.com/dearlordylord/huly-mcp/issues/326), [#327](https://github.com/dearlordylord/huly-mcp/issues/327), and [#328](https://github.com/dearlordylord/huly-mcp/issues/328), under [#322](https://github.com/dearlordylord/huly-mcp/issues/322). Read those bodies instead of relying on a summary here.

Dependencies: 323 → 324 and 325; 324 → 326; 325 + 326 → 327; 327 → 328. Only #323 implementation has begun.

During this implementation period, #328 was updated and read back to require removing the superseded prototype/artifacts/worktree and deleting both local and remote `prototype/resident-lifecycle-321` after production integration and qualification. Its criteria require checking uncommitted and unmerged work, preserving useful work/evidence, and updating obsolete documentation. **Do not delete that branch now.**

## Workspace and branch

- Implementation worktree: `/tmp/hulymcp-resident-implementation` (macOS resolves this to `/private/tmp/hulymcp-resident-implementation`).
- Branch: `implement/resident-mcp-323-328`.
- Base/current HEAD: `1e74e62561654893c17c6439cbf06190dc316857`.
- **All implementation changes are uncommitted.** No implementation commit, push, merge, publication, issue closure or production/default activation occurred.
- Canonical checkout is the directory containing this handoff. It already had unrelated untracked artifacts; they were not modified. Work on the implementation worktree, not those artifacts.
- Worktree bootstrap was run against the canonical Darwin checkout. `node_modules`, `.reference`, `.env.local` and `CLAUDE.local.md` are symlinks to its resources. Do not reinstall shared dependencies or expose credentials.
- The authoritative base package reports MCP `0.53.1`; do not substitute versions from earlier conversation/research. No version was changed in this work.

## Changes so far

Inspect the actual diff and untracked files; do not overwrite them from this summary:

- `src/launcher.ts`: recognizes explicit `MCP_TRANSPORT=stdio-http` and imports a separate adapter entrypoint; existing normal startup remains the other branch.
- `src/resident/manual-adapter-main.ts`: explicit Effect NodeRuntime entrypoint; does not acquire Huly resources.
- `src/resident/manual-adapter.ts`: initial manual stdio→HTTP implementation. Effect Schema parses config and protocol envelopes; requests/notifications and success/error responses have schema-owned types. Authorization is redacted. The mode requires `MCP_STDIO_BACKEND_URL` and `MCP_AUTH_TOKEN`; endpoint admission currently allows HTTP loopback literals only, without userinfo/query/fragment. HTTP redirects are disallowed. Typed static transport errors avoid reflecting secret payloads. No retry or backend process creation exists.
- `test/resident/manual-adapter-process.test.ts`: real bundled subprocess boundary with two separate stdio adapter processes, colliding numeric request IDs and distinct host identities/results. The selected backend is an actual local Node HTTP fixture requiring authorization, **not** the real Huly backend. Each case closes its owned child processes/listener in `finally`. The suite builds an isolated bundle through the existing helper.

The source currently uses `response.text()` followed by JSON decoding, and a Stream map with concurrency 8. These are incomplete implementation choices, not accepted final architecture or bounds.

## TDD and verification evidence

All paths below are private local logs; do not blindly count old logs as current gate evidence.

1. Initial JSON-only process test failed before implementation: `/tmp/huly-resident-323-red.log` (SchemaError: missing `result`). Old startup did not provide the deliberately selected HTTP backend's reply.
2. Basic adapter implementation made that case pass. Last JSON-only run: `/tmp/huly-resident-323-green.log`, one test passed, exit 0.
3. TypeScript and Effect diagnostics passed after the source envelope-union/config changes: `/tmp/huly-resident-323-typecheck.log`; 1,191 files checked, 0 errors/warnings. This is **not** `check-all`, and it predates the final SSE test parameterization.
4. Focused Oxlint and complexity checks on changed source/test paths passed after replacing HTTP status literals with named constants; formatting was run on changed files. The older `/tmp/huly-resident-323-lint.log` contains superseded magic-number warnings and must not be presented as the successful run. The successful later focused run was tool session 54789, exit 0; it did not redirect a fresh lint log.
5. The next TDD increment parameterized the process test over JSON and `text/event-stream`. **Current test suite is red:** `/tmp/huly-resident-323-sse-red.log`, JSON passes and SSE fails with SchemaError: missing `result` (one pass, one failure). This is the intended next gap; do not remove/weaken the SSE case to regain green.

The outstanding SSE test handle 53531 was polled during handoff and authoritatively returned exit 1. Other known implementation test/typecheck/lint handles had already completed. There is no confirmed live implementation command to wait on or restart. No broad process kill was performed.

Reproduce from the implementation worktree:

```bash
PATH=/tmp/node-v24.14.0-darwin-arm64/bin:$PATH pnpm exec vitest run test/resident/manual-adapter-process.test.ts
PATH=/tmp/node-v24.14.0-darwin-arm64/bin:$PATH pnpm typecheck
```

The pinned Node24.14.0 executable above exists locally and was used. No dependency installation was needed.

## Exact interruption point / next steps after resume

The next action was to implement streaming response decoding to make the existing SSE case pass. The installed pinned Effect API already has useful surfaces:

- `node_modules/effect/src/encoding/Sse.ts`: `decodeDataSchema(schema, { maxEventSize })` provides a channel; `Retry` is an error directive, **not permission to reconnect/replay a mutation**.
- `node_modules/effect/src/Stream.ts`: `fromReadableStream`, `decodeText`, channel composition and `runForEach`.
- The installed MCP server's HTTP conversion emits `data: <JSON>\n\n` SSE frames.

These APIs were read, but **no SSE implementation was written**. The current fixture exercises SSE comments plus a final response; actual chunked progress, disconnect and cancellation scenarios still need additional behavior tests.

Continue one vertical TDD increment at a time at the already-agreed real-process seam. Do not write a batch of imagined tests or claim #323 is done after the simple fixture passes.

## Known incomplete work / audit targets

This is an early tracer bullet, not release-ready code. At least the following remain for #323:

- Streaming/SSE framing, progress and full response consumption; bounded input/output/message sizes and body reading (current `response.text()` is unbounded).
- Correct cancellation/EOF behavior with independent surviving clients; HTTP abort must reach the request. The current concurrency-limited Stream reader may starve cancellation messages behind eight active requests.
- Correct protocol header mirroring, including method/name where required; current forwarding mirrors method and protocol metadata but not the MCP name header.
- Validate response ownership/IDs and supported interactive/legacy protocol behavior; no complete initialization/session bridge or supported server→client handling has been qualified.
- Downstream backpressure, output-close/error handling, failure propagation and useful explicit bounds; no finished admission policy exists.
- Full manual attachment/generation/identity contract and configuration failure tests. The current config refinement does not establish the complete private daemon authentication/ownership design.
- Quint model and code-observation alignment. **No new Quint spec or instrumentation has been written.** Existing HTTP admission coverage is not resident lifecycle coverage.
- Real packaged HTTP/Huly parity and integration demonstration, documentation of the manual mode, package evidence, full quality gate and fresh Standards/Spec review.

No implementation of automatic daemon ownership/startup (#324), profile/policy isolation (#325), lease/idle lifecycle (#326), crash/upgrade recovery (#327), or final qualification/cleanup (#328) has begun.

No `pnpm check-all`, full test suite, local-Huly qualification, native Windows/Linux evidence, cross-adapter memory benchmark, formal verification, code review or new production packaging receipt has been completed for this candidate. Do not infer those from the process fixture, old reports or the HTML prototype.

## Constraints already in force

- Main behavioral test seam was explicitly confirmed: multiple real stdio adapters + shared HTTP backend; transition properties additionally checked with Quint.
- Ordinary pure transition functions plus Effect resource ownership; no new state-machine library. Preserve the full six-ticket goal and parent contract.
- Follow current project instructions, existing test harness/quality gates, no module mocks or type casts; use explicit dependency injection and Effect time.
- Source ownership remains separate from protocol/request ownership. Do not share mutable routing state or replay ambiguous writes.
- No real-recipient messages, global host configuration rewrite, service installation, npm publication or silent default promotion.

## Suggested skills

Call/read these skills as appropriate when the user resumes:

- `implement`: active six-ticket implementation workflow; fetched #323 title is “Connect independent stdio adapters to an explicitly started shared Huly backend”.
- `tdd` and `test-behaviour`: continue the existing red SSE case and process-level behavior increments at the confirmed seam.
- `ponytail`: smallest complete implementation without weakening requirements.
- `quint-modeling`, `quint-lang`, `quint-verification-framing`: when actually authoring/checking resident Quint behavior; inspect the existing admission model and oracle prior art first.
- `quint-oracle-instrument`: when connecting new observed transitions to implementation tests, using its applicable existing-project workflow.
- `code-review`: fresh Standards and Spec review when a coherent implementation candidate exists; reviewers must read the project review rules.
- `diagnosing-bugs`: if a failure needs a distinguishing diagnosis rather than another identical retry.

Effect reference prerequisites were already consulted: project Effect lookup order, installed Effect4 AGENTS guidance, `effect-solutions list` and relevant guide output saved at `/tmp/huly-resident-effect-guides.txt`. Installed declarations and the project-patched package override generic guidance. Quint Studio consultation was attempted via available-tool inventory; no Studio tools were available, so no Studio state was changed or claimed.
