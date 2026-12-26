# Reconcile Huly, Platform and the client

Run the project skill at [.agents/skills/upstream-reconciliation/SKILL.md](../.agents/skills/upstream-reconciliation/SKILL.md). It combines deterministic Git snapshots with source-backed agent review. It inventories capabilities we expose and upstream capabilities we may need to expose. The runner prepares work and validates review contracts; it does not infer complete compatibility from file counts.

The 2026-12-26 reconciliation was accepted through the actual runner, followed by a successful unchanged-head advance. See the [accepted outcome and evidence](verification/upstream-reconciliation/functional-checkpoint.md#accepted-reconciliation-and-executable-reuse--2026-12-26). The accepted inventory contains understood compatibility gaps and pending runtime checks; acceptance does not mean every feature works on both products.

## Portable accepted baseline

The accepted 2026-12-26 baseline and its referenced evidence are preserved in [`baseline-v4`](verification/upstream-reconciliation/baseline-v4/manifest.json). It contains 3,846 capability mappings across 304 reviewed packets. The package includes compressed, content-addressed evidence objects, the source-to-object hash map, and the extra archived fixtures used by REC-001, REC-002, REC-045 and REC-048. Nine Gitleaks `generic-api-key` spans were redacted in packaged copies only; original evidence was left untouched, and both original and packaged hashes are recorded.

Run the portable no-change check from the repository root with a config that points to the three pinned source trees:

```bash
node scripts/upstream-reconciliation/portable-check.mjs /local/config.json
```

The check verifies the archive and evidence hashes, restores the baseline into temporary state, and runs `advance`; it expects zero new packets. Repository checkout paths may differ from the archived machine as long as each configured tree has the pinned commit and identical tracked files. To restore state manually, decompress `verification/upstream-reconciliation/baseline-v4/portable-baseline.json.gz` to `baseline.json` inside the configured output directory, then run the CLI from the repository root so packaged evidence paths resolve.

## Inputs and execution

Keep local state outside the checkout, or in an ignored directory. Credentials are unnecessary for source reconciliation and must not appear in configs or receipts.

```json
{
  "repositories": {
    "huly": { "path": "/local/huly", "ref": "<commit-or-tag>" },
    "platform": { "path": "/local/platform", "ref": "<commit-or-tag>" },
    "client": { "path": "/local/huly-mcp", "ref": "<commit-or-tag>" }
  },
  "output": "/local/reconciliation-state"
}
```

Use explicit immutable commits for historical experiments. For normal runs, fetch the intended upstream branches/tags first, then resolve refs; the runner does not silently fetch or choose a release. The client's committed tree is the input, not uncommitted edits. Clone submodules separately when referenced Git trees require them; a gitlink is not an inventory of its contents.

```bash
pnpm reconcile:upstream init /local/config.json
pnpm reconcile:upstream check /local/config.json /local/PLAN.json /local/RECEIPT.json
pnpm reconcile:upstream accept /local/config.json /local/PLAN.json /local/RECEIPT.json
pnpm reconcile:upstream advance /local/config-current.json
```

An agent can be invoked with: “Use `.agents/skills/upstream-reconciliation/SKILL.md` with `/local/config.json`; resume saved work, persist partial findings, and reconcile all pending packets.” The Node command prepares work; the agent performs source discovery and semantic reconciliation.

`init` covers the full tracked tree of all three repositories. Read pinned blobs to perform the semantic inventory described by the skill. Produce review evidence before accepting. `advance` compares against accepted state and prepares only changed modules plus recorded capability invalidations. Agent review must trace indirect dependencies, runtime registration and configuration effects; these are not computed completely by the runner.

Source review and live verification are separate. A source-reviewed baseline may contain understood compatibility gaps and pending live checks. An unresolved investigation cannot be accepted. Never interpret acceptance as certification of every feature.

For executable probes, use public entrypoints and the options their actual consumers provide. Compare these with isolated defaults; passing a processor-only fixture does not establish a successful full conversion or read-after-write. Trace promise completion through real dependencies before claiming work finished or concurrency was bounded. Keep native-library results separate from deployed browser/API/CLI/MCP results, and record the resolved dependency graph without claiming a historical lockfile reproduction unless it was actually installed.

## Historical validation

Keep expected discoveries separate from the reviewer. Resolve ancestors before the held-out capabilities were introduced, initialize at those commits, review the initial inventory, accept, then advance to current refs. Do not tell the reviewer which capabilities should appear. Evaluate its outputs against independent expectations afterwards.

For a preliminary discovery experiment before the entire semantic baseline is reviewed:

```bash
pnpm reconcile:upstream init /local/historical.json
pnpm reconcile:upstream preview /local/current.json /local/HISTORICAL_PLAN.json
```

`preview` compares pinned snapshots but cannot be accepted. It tests change discovery without pretending the initial semantic inventory was completed. Regression tests exercise actual initialization/acceptance/advancement on small Git fixture histories. Real upstream discovery experiments and product behavior tests provide different evidence; publish their results separately.

## Scope and completion

A complete run accounts for every packet and maps each discovered capability to Huly, Platform and client behavior with pinned references, dependencies, support disposition and independent verification status. Excluded/generated/documentation packets require rationale; absence from our tool catalog is not grounds for excluding an upstream capability. Every unresolved path, dynamic registration and untraced dependency remains visible. Trace client writes through registered backend triggers and middleware before absence decisions: indirect storage/projection effects can establish partial coverage even when no native API is imported. Keep such side effects distinct from explicit caller control and independent reads.

Use shared state to resume interrupted initial inventory; do not replace it with a new full scan each turn. Reuse unchanged mappings on later runs and preserve known gaps. A new analysis mechanism or discovered missing dependency invalidates the affected inventory coverage and may require a broader scan.

Run the runner's focused checks with `pnpm test:upstream-reconciliation`. Native tooling in shared macOS dependencies is not usable in Linux; this workflow itself only needs Node and the installed Effect Schema JavaScript package.

## Review artifact contract and resumption

Runtime payloads are defined by Effect Schema in [model.mjs](../scripts/upstream-reconciliation/model.mjs). The review artifact contains `plan` (plan ID), `capabilities` and `packets`. Capabilities contain a stable `id`, observable `behavior`, source `references` (`repository`, tracked `path`, full `commit`), three-way `support`, independent `verification`, evidence-file paths and a source-backed `rationale`. Packet decisions contain their `id`, `disposition`, evidence-file paths, linked capability IDs and scope rationale.

Evidence for each capability records Huly, Platform and client dispositions separately. Include dependent paths, unresolved questions and executable verification commands/results. Support explicitly contains `huly`, `platform` and `client`, each one of `supported`, `partial`, `absent`, `excluded` or `unresolved`; verification is `passed`, `failed`, `pending` or `not-applicable`. An understood failure or missing capability may be retained in a source-reviewed baseline. An unresolved investigation cannot be accepted.

Save a partial artifact after each batch. Resume it with:

```bash
pnpm reconcile:upstream status /local/config.json /local/PLAN.json /local/PARTIAL_RECEIPT.json
```

Without the last argument, `status` reports the whole pending queue. It returns the next pending module and its changed paths. Split a large module into per-path investigations in its evidence artifact; keep its packet unresolved until every path and dependency question is accounted for. Do not mark the whole module reviewed after sampling one contract.

For subdivided packets, run `node scripts/upstream-reconciliation/closure-report.mjs PLAN RECEIPT PARENT_READINESS`. The readiness input contains `basis` and a `parents` object keyed by plan module, with `reviewed` and `pending` fragment ID arrays and optional `integration`/`promotion` strings. The report flags contradictions and lists exact remaining original packets. Fragment counts cannot increase original coverage. The snapshot is advisory; an empty backlog does not establish accepted state or compatibility. The command reads only its explicit inputs and writes its report to stdout.

Worker assignments should reference the plan rather than embed all three file inventories. Include only the repository locations, pinned commits and assigned component paths. Review corresponding Huly and Platform components together, reading identical blobs once and checking registration context in both. Use actual source size and nested package/folder boundaries to split large work; a few changelog files can exceed a whole implementation package. Count configuration, locale, test, generated and history payloads in the read budget too, and record whether bytes include all unique assigned blobs. If an estimate was incomplete, audit it without replacing active assignment IDs. Keep a persistent queue and collect evidence after each unit. An incomplete worker response requires continuation or a concrete blocker; it does not establish that the methodology failed.

For subdivided packets, retain the original packet ID and check that fragments cover every assigned path exactly once. Keep the parent pending until component findings and cross-component dependencies are integrated. Pure resources and verification sources can be classified through their shared executable loading or test/build mechanism, with per-path content evidence. Translated labels and test names remain discovery leads, not proof of product support. Record whether an independent reviewer checked every source body or sampled mechanisms while checking all source anchors and path coverage.

Known capability IDs cannot disappear on advancement. The runner validates source anchors, regular evidence files, reviewed-packet coverage, stale baselines and prior capability retention. It cannot establish that prose is true or that the reviewer discovered every behavior. That requires source review and independent checks.

Acceptance uses an exclusive `.accept-lock` directory and atomically replaces `baseline.json` with the plan and review together. A process crash may leave the lock or `baseline.pending.json`. Inspect the accepted baseline and unfinished candidate before removing these local files; the runner deliberately does not guess whether another reviewer is still accepting.

A minimal partial review file is `{ "plan": "<plan-id>", "capabilities": [], "packets": [] }`. Add reviewed capabilities and packet decisions as work proceeds. A capability record has this shape:

```json
{
  "id": "<stable-behavior-id>",
  "behavior": "<observable behavior>",
  "references": [{ "repository": "platform", "path": "<tracked-path>", "commit": "<full-sha>" }],
  "support": { "huly": "supported", "platform": "supported", "client": "partial" },
  "verification": "pending",
  "evidence": ["/local/evidence/behavior.md"],
  "rationale": "<source-backed support decision>"
}
```

A packet decision is `{ "id": "<packet-id>", "disposition": "reviewed", "evidence": ["/local/evidence/module.md"], "capabilities": ["<stable-behavior-id>"], "rationale": "<reviewed scope and dependency impact>" }`. Use `unresolved` for unfinished packet investigation. Excluded non-behavior packets can have an empty capability list with source-backed exclusion evidence; do not use exclusion to skip upstream functions missing from our API.
