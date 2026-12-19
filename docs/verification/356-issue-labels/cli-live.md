# CLI live verification for issue 356

Candidate source 15a86a66. CLI version 0.55.0. Built by `pnpm build:cli` in independent Linux worktree /tmp/hulymcp-356, exit 0, log /tmp/356-duplicate-cli-build2.log. Credentials sourced from .env.local with container URL override. Local Huly version remains distinct from reporter v0.7.426.

Use `node packages/huly-cli/dist/index.cjs` as CLI below. Public commands used disposable projects C356A and C356B and issue C356A-1, names prefixed cli356.

```bash
CLI projects create cli356a C356A --json
CLI projects create cli356b C356B --json
CLI issues create --project C356A --title cli356-duplicate-fixed --json
node scripts/run-bundled.mjs scripts/integration-issue-workspace-label-fixture.ts C356A C356A-1 cli356-fixed
# Seed repeated to create two attachments sharing tag ID.
CLI issues get C356A C356A-1 --json
CLI issues list --project C356A --json
CLI issues list --project C356A --label cli356-fixed --json
CLI issues list --project C356B --label cli356-fixed --json
CLI issues labels add --project C356A --identifier C356A-1 --label cli356-fixed --json
CLI issues labels remove --project C356A --identifier C356A-1 --label cli356-fixed --yes --json
CLI issues get C356A C356A-1 --json
```

Results asserted using jq. Detail and unfiltered list include cli356-fixed once. Filter returns C356A-1. C356B filter returns []. Add returns labelAdded false. Remove returns labelRemoved true. Following detail returns labels []. Seven assertions passed. JSON evidence /tmp/cli356-fixed-{get,list,filter,isolation,add,remove,after}2.json.

Project-space baseline used `issues labels add --project C356A --identifier C356A-1 --label cli356-project-fixed --json`, returned labelAdded true. Following get includes that label. Both jq assertions passed.

Initial duplicate removal before correction returned labelRemoved true while detail retained the label. This justified production correction 15a86a66 to remove all selected-tag attachments. One attempted post-fix build used nonexistent scripts/build-cli.mjs and shell continued against stale CLI. That result was discarded. Actual package build succeeded before all accepted final assertions.

Cleanup through public CLI succeeded, each response deleted true.

```bash
CLI issues delete C356A C356A-1 --yes --json
CLI labels delete cli356-fixed --yes --json
CLI labels delete cli356-project-fixed --yes --json
CLI projects delete C356A --yes --json
CLI projects delete C356B --yes --json
```

Earlier fixture round also cleaned its issue, both projects and definitions cli356-label, cli356-project-label, cli356-duplicate, each public deletion completed. Logs /tmp/cli356-clean-*.json and /tmp/cli356-fixed-clean-*.json. No live customer objects changed.
