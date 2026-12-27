# Issue 356 live MCP evidence

Verified source `15a86a665a9058708ee4dc2f9915d31f7b68b3d1` using the built ordinary-stdio MCP server against local Huly at host.docker.internal port 8087. Local Huly version was reported as 0.7.409, while the original report used 0.7.426.

Loaded `.env.local` without printing credentials and replaced localhost with host.docker.internal in HULY_URL. Built with `node scripts/build-mcp.mjs` after successful native build. Each public MCP invocation used `node scripts/run-bundled.mjs scripts/integration-mcp-call-main.ts TOOL JSON`.

Disposable MCP fixtures were projects M356A and M356B and issue M356A-1. Workspace attachment seed command used `node scripts/run-bundled.mjs scripts/integration-issue-workspace-label-fixture.ts M356A M356A-1 LABEL`.

`bash scripts/integration-issue-workspace-label.sh M356A M356A-1 M356B mcp356-final` passed. It proved workspace label visibility through get_issue and unfiltered list_issues, label filtering, exclusion from the other project, idempotent addition and removal. Log `/tmp/mcp356-final.log` ended with `PASS workspace label reads, filter isolation, idempotent addition and removal`.

Ordinary add_issue_label with mcp356-project succeeded and get_issue contained that label. Logs `/tmp/mcp356-project-add.json` and `/tmp/mcp356-project-read.json` preserve the result.

Duplicate removal was verified independently through MCP. Two workspace references were seeded for mcp356-duplicate. Their IDs were 6b26a2da10d794c395734c7f and 6b26a2dc3db16740887501f6. remove_issue_label returned `labelRemoved: true`. A fresh get_issue returned only the unrelated mcp356-project and mcp356-workspace labels. Logs `/tmp/mcp356-dup1.json`, `/tmp/mcp356-dup2.json`, `/tmp/mcp356-dup-remove.json` and `/tmp/mcp356-dup-read.json` preserve the observations.

Independent reviewer compared unfixed master a768e20d and the earlier feature candidate against the same attachment. Master returned empty labels and no filtered matches. Candidate returned the workspace label and matching issue. Reviewer owns `/tmp/356-base-candidate-evidence.json`.

The first executable fixture run exposed jq's reserved variable name label. Renaming the jq variable fixed the runner in commit 56237095. The failure occurred before fixture creation. Later live runs passed.

Cleanup through public MCP tools confirmed deleted true for five label definitions, issue M356A-1, and both projects. Logs `/tmp/mcp356-clean-*.json` preserve the cleanup results. No MCP fixtures remain.
