# Architectural hardening decisions and risks

Base: `affd8ff2`. Source reachability is the evidence for ranking, since production usage metrics were unavailable.

## Architecture map

| Priority | Surface | Evidence and audit targets |
| --- | --- | --- |
| 1 | Resident stdio and MCP HTTP | README recommends `stdio-resident`. `src/mcp/http-request-context.ts` owns request middleware and delegates lease state to `request-client-lifecycle.ts`. Resident admissions, attachment ownership and publication have separate state modules in `src/resident`. Audit acquisition, disconnect, lease release and shutdown as separate ownership boundaries. |
| 2 | Huly writes through MCP and CLI | Both published entrypoints consume the shared operation registry. Tracker issue status is assigned on create in `issues-write.ts` and resolved for updates in `issues-update.ts`. Employee activity is projected from the Huly employee record in `employee-lifecycle-state.ts`; employee provisioning/deactivation adapters need a complete writer audit. Issue movement crosses SDK writes and recovery reads with eventual consistency. |
| 3 | Client lifecycle | This repository ships MCP and CLI clients and adapters. Browser component loading flags were not identified in those entrypoints. Resident stream disconnect, cancellation and in-flight requests are the applicable lifecycle concerns. |
| 4 | Quality gates | CI already caches Vitest transforms and runs full coverage on two Node versions. An initial search found 21 references to `setTimeout` or `Effect.sleep` under `test`; classify waits before converting them. Existing formal assets use Quint for resident launch, response ownership and HTTP admission. |

## Confirmed bugs fixed

Wave 1 targets request-scoped lease ownership. Abort dispatch is synchronous: a reentrant close can schedule duplicate release. The acquisition callback also runs before the original owner records its pending promise, so synchronous close during acquisition can miss the lease.

## Structural changes

Wave 1 gives close a single discriminated state and publishes both owned promises before invoking callbacks. The existing HTTP middleware and native ownership test use the same owner.

## Ambiguous or deferred

- Complete the persisted-state writer and lifecycle inventory before changing Huly record semantics.
- Live movement fixtures remain subject to the coordinated final campaign.
- Lean table generation, broader architectural ratchets, and CI performance changes remain for later waves.

## Wave 1 design and evidence

| Decision | Evidence | Result |
| --- | --- | --- |
| Publish the pending acquisition before invoking the adapter. | Running the original owner directly on Node reproduced zero releases when acquisition called close synchronously. | The property suite covers this callback order and the unit suite covers reentrant resolve and a synchronous throw. A synchronous adapter throw now shares one failed acquisition, matching promise rejection. Previously another resolve could retry a synchronous throw within the same request. |
| Publish close completion before dispatching abort. | Running the original owner directly on Node reproduced two releases and two completion promises. | Reentrant abort listeners share the close promise and the valid lease is released once. |
| Check the two publication windows in Quint. | `pnpm verify:request-client-model` checks the source digest and traverses the lease model to a fixed point. | Both invariants hold for all reachable fixed-model states. Each old ordering reaches a state that violates its expected invariant. |
| Keep the formal claim to bounded safety. | The model represents one successful lease and one nested abort callback. Retention, failures, and promise execution are covered by implementation tests. | No eventual-drain proof or Lean theorem is claimed. The older Quint HTTP model references a removed attachment API and was not used as evidence. |
| Preserve synchronous invocation of the acquisition adapter. | The supported Node baseline provides `Promise.withResolvers`, and TypeScript needs its explicit library declaration. | The compiler adds `ES2024.Promise` while keeping the existing JS target. |

The optional direct-server HTTP fallback ignores the abort signal. Standard startup supplies an abort-aware lease resolver. Audit the fallback's supported consumers and cancellation semantics in a separate wave. Adapters must avoid awaiting operations whose completion depends on the adapter itself.

The source-digest check requires a reviewed model-header update on any owner edit. The commit-trailer waiver and broader model-source inventory remain pending.

### Remaining audit leads

- Inspect tracker workflow publication in `workflow-status-writes.ts`, approval request transitions in `approval-request-writes.ts`, notification state in `notifications-state.ts`, and employee mutations in `employee-lifecycle.ts` and `employee-deactivation.ts`. These are source-search leads. Establish the SDK transaction conditions and all callers before consolidating writers.
- Keep real-time process deadlines distinct from unit-test waits. The timer search includes process-termination fixtures and resident lease-expiry coverage, where converting to an in-process fake clock would change what the test exercises.
- Risk and rollout: this wave adds a Quint check to one GitHub Actions matrix job and changes the ordering of internal lifecycle publication. It needs no data migration or deployment ordering. Review the hosted ARM job before merging.

### Local verification

- `pnpm test` over the lifecycle unit/property, HTTP context/transport/server, runtime lease, and native ownership files passed 76 tests across seven files in 45.99 seconds. The property uses 50 seeded generated cases and two explicit callback-order examples.
- `GOMAXPROCS=2 pnpm check-all` completed build, 26 native tests, TypeScript and Effect diagnostics, lint, and the other pre-coverage gates. Duplication was 0.88%. Full Vitest took 376.44 seconds: 6,156 passed, 7 failed, and 2 skipped. Coverage was 99.43% statements, 99.02% branches, 99.02% functions, and 99.54% lines.
- Full-suite failures occurred in mixed launch, managed live reads, operator stop, output isolation, HTTP port-zero listening, and the issue-transfer property. The full log is at `/tmp/hulymcp-hardening-check-retry.log`.
- The application diff adds 14 net lines. The staged patch includes the model, test, CI and audit artifacts. No live Huly movement fixtures or hosted CI run were used as evidence.
- Reduced-concurrency rerun of the six files (`pnpm test --maxWorkers=2`): 39 passed, one managed live-read test failed, and one operator-stop suite timed out in setup. On unchanged `affd8ff2`, the same operator-stop scenario hit its fixture supervision deadline, with nine other tests passing. The candidate managed live-read file passed in isolation with `pnpm test --maxWorkers=1 test/resident/managed-live-read-pair-process.test.ts`. That does not resolve the full-suite failures.
- Node 22.22.2 directly ran both lease reentrancy cases successfully. Two fresh read-only reviews checked the implementation and formal harness. Their actionable findings were addressed by removing the conditional local reassignment and naming the model invariant for lease ownership.

## Dependency refresh

### Confirmed bug fixed

- PostHog 6 printed delivery failures to stderr when no error listener was
  registered. Two built CLI process tests reproduced the resulting extra line
  before the JSON error. Registering an SDK error listener preserves the CLI
  output contract. The focused rerun passed 41 tests across three files.

### Structural changes

- Updated 19 direct dependency versions across MCP and CLI. The release script
  uses the frozen lockfile's Changesets CLI for both versioning and publishing.
- Linux arm64 ran `GOMAXPROCS=2 pnpm check-all`. Vitest passed 6,163 tests,
  skipped two, and covered 99.43% of statements, 99.02% of branches, 99.02% of
  functions, and 99.54% of lines. The Vitest run took 212.11 seconds.
- GitHub release-evidence run 46232155300 refreshed the canonical Linux x64
  packed-artifact measurements. The Linux arm64 MCP receipt was regenerated locally.

### Deferred items

- Huly SDK 0.7.423 ships incomplete TypeScript declarations. The published
  0.7.382 alternative also contains unresolved workspace dependencies.
- Effect 4.1.7 needs a separate migration of the patched MCP and RPC behavior.
  The current code produces 484 unstable API warnings under effect-tsgo 0.74.1.
- Live Huly movement fixtures are reserved for the coordinated qualification run.

## Effect 4.1.7 migration

### Confirmed fixes

- Reuse native HTTP termination for resident session release with an identity
  check. An HTTP probe covers rejected adoption, ping before release, repeated
  release, 404 after retirement, and native DELETE followed by owner release.
- Retain the existing HTTP parse status and typed missing-resource response.
  The updated boundary tests exercise both wire contracts.
- Use the same protocol selection for legacy single messages and batches.
  A direct HTTP probe exercises a batch-capable 2025-03-26 adapter. The
  application keeps 2025-06-18 and its existing batch policy.
- Restore the Effect CLI boundary's first-occurrence parsing for repeated single
  flags. The application still merges repeated operation arguments in argv
  order, so the last explicit field wins while profile routing keeps the first
  flag. The CLI input suite pins scalar, boolean, file and output precedence.

### Structural changes

- Update Effect, Effect Vitest and Effect Platform Node to 4.1.7. The Huly SDK
  and Effect tsgo version pins stay in place.
- Keep resident adoption, legacy sessionless requests, request-local resource
  listing, tool exposure and fallback, and stdio draining. Drop the old HTTP
  interruption hunks because upstream now cancels unfinished requests on
  scope exit.
- Regenerate the 605-tool catalog with upstream JSON Schema generation. The
  generated schema reflects safe-integer bounds, flattened unions and direct
  references whose local descriptions upstream omitted.

### Deferred items

- The stdout drain still inherits the stalled-sink and failed-write retry
  behavior from the old patch. The application retains its hard stdio
  process-exit deadline.
- Live Huly movement fixtures remain in the coordinated qualification run.

## Integrated toolchain refresh

### Confirmed bug fixed

- Node 24.22.3 rejects file-handle synchronization under the permission model.
  Keep resident locator and generation publication atomic by completing the
  temporary file write before linking it into place. These records describe a
  live local process, so they do not require survival across a host restart.
  The existing restricted and unrestricted process cases and the attachment
  and generation registry suites passed on Node 24.22.3 (24 tests).

### Structural changes

- Integrate the Node, pnpm, native toolchain, GitHub Actions, and formatter
  updates in one tree and certify its packed outputs for Linux x64 and arm64.

### Deferred items

- Keep the Huly SDK cohort pinned for the separate SDK upgrade.
