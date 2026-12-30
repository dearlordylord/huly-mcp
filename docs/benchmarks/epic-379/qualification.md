# Qualification evidence

Qualified source: `76cc79b8a379eb54d40e31efe1a18dc017ddfcdd`. The full `pnpm check-all` gate passed on this source: 572 test files, 6,294 tests passed, and two existing skips. Coverage is statements 99.43%, branches 99.00% (13,262/13,395), functions 99.02%, and lines 99.55%. Strict TypeScript and Effect diagnostics checked 1,605 files with zero errors and warnings. All thresholds and deadlines remained enabled.

- Quality log SHA-256: `27ac8b3290edb367b7112328baa9d983741f456ed68910fb3c2ec700956a2b63`.
- Quality input fingerprint: `a18867b2f97703dc948215d1d5fe75736568566b9796fb900065e07c8b5f44d1`.
- Runtime artifact fingerprint: `ea7d759fc3fae6a585aaad99af6f8ff66c1d261e3f6e564ec083275c59b240d2`.
- Independent Spec and Standards reviews passed. The Standards correction rejects excess rendered JSON fields. All 14 focused process checks passed.
- Final Node 22.23.5 and 24.22.3 reports agree. Five alternating pairs verified 290 MCP observations and 100 CLI observations, with no failures.

## Five-suite live campaign

The stock coordinator completed with exit 0 and no expiration. It verified reusable receipts under INTEGRATION_TESTING.md, including log hashes, source and generated runtime inputs, environment fingerprints, and empty process custody. Original tested revisions remain below; these are verified reuse, not new executions. The final full-quality run produced the same runtime artifact fingerprint as the original accepted live campaign. No new live fixture was created for this verification.

| Suite | Original tested source | Exit | Log SHA-256 |
|---|---|---:|---|
| search_discovery | `4b05edae91b4ee75ecb414a9b28cb0a1dc3bd8c7` | 0 | `60cfb065a17e7fa3b29486224d52fde0c0746d1889b64d69b4d85372ed63ceea` |
| issue_state | `7eff39af5b414fa1090ad96a4aac3e2d78db5a69` | 0 | `27ee4a9b9d2e1068b0684cdd8474530a0dcc133591d2368e6fa809ac5f76e1c4` |
| issue_compact | `7eff39af5b414fa1090ad96a4aac3e2d78db5a69` | 0 | `7f9a49211bfef088e76a9ac5caac7bf6a5bb26bf0d08e475d8694c716a0731e6` |
| issue_context | `7eff39af5b414fa1090ad96a4aac3e2d78db5a69` | 0 | `4595d722772bb1f865d37f3d9ade736e47ff577eaa179f7d66f4aa9c859cce63` |
| tool_scope | `7eff39af5b414fa1090ad96a4aac3e2d78db5a69` | 0 | `dadac0cec42f551046f9bb212867b15d05442cb7e9ba475fcb62c0a6d99b3a28` |

The suite bound is 1,200,000 ms. State and compact scenarios include MCP/CLI parity; context includes native/proxy sessions, JSON/human CLI, populated/truncated/moved reads, inverse relations, and cleanup. Discovery and scope use their stock fixtures.

## Actual fresh clients

These processes ran source `4b05edae91b4ee75ecb414a9b28cb0a1dc3bd8c7` and used an explicitly scoped server with `list_issues`, `get_issue` and `get_issue_context`. They are actual clients; the full-catalog benchmark profiles are simulations. Initial protocol discovery messages were not instrumented as model-visible calls.

| Client | Observed auto mode | Visible catalog | Completed MCP calls | Selected facts |
|---|---|---|---:|---|
| Codex CLI 0.180.0 | proxy; clientKind codex | 4 proxy tools plus 2 utilities; 3 business candidates | 9; 3 business invocations | default outputSchema absent; explicit true present; compact 4 rows with the six allowed keys; context limits 1, children hasMore true |
| Claude Code 2.1.358 | native; clientKind claude-code | 3 business tools plus 2 utilities; one connected MCP server | 4; 3 business invocations | context/list compact/get succeeded; context limits 1, children hasMore true, comments hasMore false |

Both processes exited 0. Configured model settings and normal authentication were retained. The first Codex attempt stopped before model/tool startup on an unrelated invalid global connector transport; the successful invocation omitted global connector configuration without changing it on disk. Raw client events remain private.

- codex event log SHA-256: `1a79044f6ccd6603cd7ddbc5f7f4d90d5f2f9985828a25d9075da19b031565e9`.
- claude event log SHA-256: `5d0c1f4ad450c04618ef1a6d7ab9191c25ada37fcb146e136299c37141e6bde9`.

## Cleanup

The common fixture cleanup acknowledged removal of five owned issues and two owned projects and confirmed their absence. The context fixture cleanup acknowledged five owned issues, two projects, one document and one teamspace, with absence receipts for its inspected kinds. A separate read-only check confirmed absence of all three acknowledged context comments and verified all three ledger owners. Cleanup used ledger IDs and project scopes.

- Context cleanup ledger SHA-256: `e0a551aa49f623efea944609e99ff3aa9706320d79896b2580413803a26e4733`.

## Limits and environment

Linux arm64; Node 24.22.3 for quality and paired measurements, with deterministic verification on Node 22.23.5. Dependencies are Linux-local; shared Darwin dependencies were not reinstalled. Existing local Huly containers use s0.7.409. Compiler concurrency is GOMAXPROCS=2. Native-prior preparation uses empty NODE_OPTIONS and HULY_PROFILE.

Generated checks cover 606 shared operations and native CLI commands with zero deferrals, four proxy tools, 47 categories, and three resource templates. Installed SDK classification passes; the optional reference model-area comparison is unavailable because `.reference/platform/models` is absent.

Failed preparation and live receipts remain retained with their original logs and hashes. They were not relabeled as passing or removed. Raw live logs, client events, credentials, workspace IDs, and fixture bodies remain private. Offline artifacts contain synthetic data.

The evidence branch is separate from the qualified source branch. No merge, release, or deployment was performed.
