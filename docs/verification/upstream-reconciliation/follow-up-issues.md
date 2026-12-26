# Deferred upstream reconciliation follow-ups

These issues record decisions deferred beyond the 2026-12-26 source reconciliation and a defect found while checking the persistence runner. They do not describe product implementation or claim broad live compatibility.

## Supported version matrix

[Issue #359: Define the supported Huly and Platform version matrix](https://github.com/dearlordylord/huly-mcp/issues/359)

Decide and document which Huly/Platform release combinations, client versions, and Node lines the project supports, and the evidence needed for each status. This is broader than the token-specific release work in #203/#208 and the SDK package upgrade question in #90.

## Reconciliation ownership and cadence

[Issue #360: Set ownership, triggers, and cadence for upstream reconciliation](https://github.com/dearlordylord/huly-mcp/issues/360)

Choose the responsible project role, event triggers, and maximum manual review interval. The issue explicitly excludes implementing scheduled or event-driven automation.

## Changed-wave speed and token measurement

[Issue #361: Benchmark speed and token cost for the next changed reconciliation wave](https://github.com/dearlordylord/huly-mcp/issues/361)

Measure the next actual changed-commit wave, including elapsed time and available token telemetry. The accepted baseline contains 3,846 capability records, and the unchanged-head advance found zero changed packets. Those facts do not measure changed-wave speed or cost; speedup remains unknown.

## TypeScript compiler failure propagation

[Issue #362: Preserve native TypeScript compiler startup failures in the typecheck gate](https://github.com/dearlordylord/huly-mcp/issues/362)

During Linux verification with the canonical Darwin dependency tree, the compiler could not start because `@typescript/typescript-linux-arm64` was missing, while the filtered `typecheck:tsc` pipeline returned status 0. A clean Linux-local Node 24 install runs TypeScript 7.0.2 and its direct project check passes. The issue asks the gate to preserve compiler startup failures without weakening diagnostics.

## Reconciliation plan integrity

[Issue #363: Verify persisted reconciliation plan integrity](https://github.com/dearlordylord/huly-mcp/issues/363)

A persistence review found that a stored baseline whose plan content no longer matched its plan ID could conceal a source change. The current candidate checks plan integrity before `advance` and `check`, and confirms the receipt belongs to that plan. A mutation regression made both commands refuse without changing baseline bytes; an independent reviewer reproduced the guard. The Linux-focused suite passed 21/21 checks, and native TypeScript plus Effect diagnostics reported zero errors. The fix is included in the persistence change; this verification does not establish a published release.

See the [runner tests](../../../scripts/upstream-reconciliation/cli.test.mjs), [CLI](../../../scripts/upstream-reconciliation/cli.mjs), and [receipt model](../../../scripts/upstream-reconciliation/model.mjs).

## Evidence boundary

The accepted source inventory and no-op result are recorded in `docs/verification/upstream-reconciliation/functional-checkpoint.md`. Those records distinguish source disposition from live product verification. The 3,846 count is an inventory count, not 3,846 passing features or tests.
