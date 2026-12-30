# Discovery and issue-read comparison

Candidate `76cc79b8a379eb54d40e31efe1a18dc017ddfcdd` compared with reference artifact `1424845928939651c10acaedcd24aab43b1932f0`. The original reference capture records `9792d525b57f26f329be092fb548d5c0957ea571`. All offline data is synthetic. Live verification and actual client evidence are recorded separately in [qualification.md](qualification.md).

## Deterministic budgets

| Structured result | Reference tokens | Candidate tokens | Saving |
|---|---:|---:|---:|
| Default search median | 1,178 | 277 | 76.5% |
| Default five-tool schema median | 1,473 | 365 | 75.2% |
| Thirty identical rows, summary versus compact | 3,876 | 1,477 | 61.9% |

Top-five recall remains unchanged. Eligible primary and held-out denominators exclude targets outside the selected scope. Misses remain visible in the raw reports.

## Catalog costs

| Simulated profile | Visible tools reference/candidate | Full definition tokens reference/candidate | Listing response bytes reference/candidate |
|---|---:|---:|---:|
| auto-codex | 6/6 | 6,152/6,229 | 27,049/27,447 |
| auto-claude-code | 607/608 | 580,643/584,106 | 2,602,275/2,617,022 |
| pinned-proxy | 8/8 | 10,540/11,085 | 46,374/48,843 |
| strict-issues | 6/6 | 6,152/6,229 | 27,049/27,447 |

Native catalog growth increases cold listing cost and can outweigh a compact response saving. Default and output-opt-in schema costs are separate in the raw comparison. Text and structured payloads are alternative representations and must not be added as model usage.

`list_issues` adds state/view selectors and both result alternatives, increasing its schema contract. Default lookup decreases from 2,577 to 1,726 tokens, a 33.0% saving; the 50% requirement applies to the five-tool median. Its output-opt-in lookup increases from 2,577 to 3,034 tokens. Updated `get_issue` metadata increases output-opt-in lookup from 1,809 to 1,820 tokens. The output-opt-in median remains 1,473. These individual increases remain in the raw regression register.

## Matched tasks

[MCP task accounting](task-costs.csv) contains 29 matched task/profile rows. [CLI task accounting](cli-task-costs.csv) contains 10 matched task/format rows. The reports retain 290 MCP and 100 CLI observations, with zero failures. Each side has 5 samples per task and raw timing minimum, median, and maximum.

The MCP CSV separates discovery and invocation calls, fixture SDK/backend/model reads, request and response bytes, text and structured bytes/tokens, and additional cold listing costs and timings. The CLI CSV records command counts, fixture reads, JSON-serialized argv bytes/tokens, exact stdout bytes/tokens, and timing spread. CLI discovery/schema exchange is not applicable.

MCP timing includes server request parsing, execution, response encoding, and complete HTTP response text receipt. CLI timing includes production argument parsing, operation execution, rendering, and captured stdout writes. Both exclude runtime construction, module loading, bundling, observer validation, and tokenization. Each paired comparison launches 10 fresh worker processes. Each MCP worker runs 29 tasks with fresh sessions; module caches can warm within a worker. These are not 290 cold processes. Timing is advisory and establishes neither production latency nor billed savings.

CLI JSON output must match the complete operation result. Human output projects and clips fields, so human byte differences are unscored for full-body savings. The known-issue human formatter limitation is tracked in [#401](https://github.com/dearlordylord/huly-mcp/issues/401).

## Large bodies

Each profile retains a 65,536-byte description and a comment of the same size. Context uses 1 invocation and 15 backend reads; the same candidate component operations use 4 invocations and 21 reads. Context costs 134,902 bytes and 23,136 estimated tokens, versus 134,680 bytes and 23,070 tokens for components. That is 222 more bytes and 66 more tokens. Fewer calls and reads do not establish blanket payload savings. Row bounds do not bound body size.

Token estimates use pinned `js-tiktoken@1.0.21` with `o200k_base`. SDK reads count injected fixture port calls, not production network requests. Full-catalog client profiles are simulations. Actual scoped clients and live fixture receipts retain their original tested revisions.
