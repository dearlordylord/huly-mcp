# Integration Testing Guide

## Prerequisites

```bash
pnpm build
```

## Local Docker Setup Notes (OrbStack)

The `.huly-local/docker-compose.override.yml` applies two fixes required on OrbStack:

**nginx port 80**: `/etc/hosts` maps `nginx → 127.0.0.1`. Huly's `config.json` returns `http://nginx/_accounts` (internal Docker hostname) as `ACCOUNTS_URL`. Without port 80 exposed, `http://nginx` from the host hits `127.0.0.1:80` → connection refused. The override adds `"80:80"`.

**redpanda tmpfs + mem_limit**: OrbStack's VM uses btrfs. Redpanda sets `abort_on_allocation_failure=true` and without a cgroup memory limit it sees the full ~15GB VM RAM, hits OOM at startup, and dies silently (exit 137). The override caps it at 1g and uses tmpfs to avoid the btrfs path.

`HOST_ADDRESS=nginx` in `huly_v7.conf` is intentional — Docker-internal services construct URLs from it (`ACCOUNTS_URL=http://nginx/_accounts`). Do not change it to `localhost:8087`; that breaks internal container-to-container routing.

## Environment Variables

```bash
# Local Docker Huly (preferred):
set -a && source .env.local && set +a

# Remote Huly (only when explicitly needed):
# set -a && source .env.production && set +a

# Required: HULY_URL, HULY_WORKSPACE, and either HULY_TOKEN or (HULY_EMAIL + HULY_PASSWORD)

# Employee position lifecycle fixture (required by the full suite):
# HULY_EMPLOYEE_ID=<active Employee/Person id> is preferred; otherwise set
# HULY_EMPLOYEE_EMAIL=<exact email returned by list_employees>. Password-based
# runs may use HULY_EMAIL as the fallback employee email. The suite fails if
# this selector does not resolve to exactly one active employee; it does not skip
# the lifecycle. The original position is restored after set + clear verification.

# Optional for DM message integration:
# HULY_TEST_DM_ID=<existing direct-message conversation id>
# If unset, the suite uses the first conversation returned by list_direct_messages.
```

## Local Workspace Bootstrap Status

The current local fixture is not a complete from-scratch test bootstrap. The
checked-in instructions start Huly and point the suite at an existing
`test-workspace`, but they do not yet create every data condition needed for
zero-skip integration coverage.

Known incomplete fixture:

- The local account service persists employee invitations but its configured mail
  provider can reject delivery. Employee lifecycle coverage accepts only the
  typed `EmployeeInvitationPartialFailureError` for that provider boundary,
  then verifies the persisted Person/SocialIdentity/Employee transitions through
  fresh sessions and deletes the unique disposable Person. This certifies safe
  retry and lifecycle state, but a successful outbound delivery requires a
  configured local mail sink.
- A cleanup-safe kick needs a disposable accepted account with credentials. The
  inverse account operation, `assignWorkspace`, is service-token-only; owner
  credentials cannot restore a kicked member. Do not run kick coverage against
  the owner, actor, or reviewer fixtures until automated invite consumption and
  post-test membership restoration are available.

- A second workspace member is needed to deterministically test notification
  write tools. Huly does not normally create inbox notifications for actions
  performed by the same account that later reads the inbox, so a one-member
  workspace leaves notification mutations skipped.
- Two non-self workspace members are needed to deterministically test
  `create_group_direct_message`, because that tool intentionally requires at
  least two other participants and automatically includes the authenticated
  account.

Manual setup that works for the first non-self member:

1. Open `http://localhost:8087`.
2. Log in as the owner from `.env.local` (`agent@local.dev` in the default local fixture).
3. Use the Huly UI to invite a workspace member.
4. Open the invite link in a private/incognito browser session.
5. Join as:

   ```bash
   HULY_TEST_ACTOR_EMAIL=actor@local.dev
   HULY_TEST_ACTOR_PASSWORD=actor123
   ```

6. Confirm `list_workspace_members` returns both the owner and actor accounts.
7. Create one cross-user notification by acting as `actor@local.dev` in the UI
   (for example, assign/comment/mention the owner on an issue) before expecting
   notification mutation checks to run.

Attempted automation paths on the local self-host image:

- `AccountClient.signUp(...)` can create a standalone local account such as
  `actor@local.dev`.
- `AccountClient.assignWorkspace(...)` with the workspace owner token returns
  `Forbidden`; it appears to require service/admin privileges.
- `AccountClient.createInviteLink(...)` with the workspace owner token returns
  `Forbidden`.
- `AccountClient.createAccessLink(...)` succeeds, but consuming the returned
  token through `signUpJoin`, `joinByToken`, `checkAutoJoin`, or `checkJoin`
  returns `InternalServerError` on the current local image.
- Temporarily enabling `allowGuestSignUp` as the owner does not let the actor
  account join/select the workspace; `selectWorkspace` returns `Forbidden` and
  `checkAutoJoin` returns `InternalServerError`.

Once the actor account is present, set these local-only values in `.env.local`
so future harness changes can seed cross-user notifications directly:

```bash
HULY_TEST_ACTOR_EMAIL=actor@local.dev
HULY_TEST_ACTOR_PASSWORD=actor123
```

Manual setup for the second group-DM participant:

1. While logged in as the owner, invite another workspace member from the same
   Members/Invite UI.
2. Open the invite link in a fresh private/incognito browser session, or fully
   log out of the actor session before accepting it.
3. Join as:

   ```bash
   HULY_TEST_REVIEWER_EMAIL=reviewer@local.dev
   HULY_TEST_REVIEWER_PASSWORD=reviewer123
   ```

4. Confirm the workspace has at least three accepted members:

   ```bash
   set -a && source .env.local && set +a
   printf '%s\n%s\n' \
   '{"jsonrpc":"2.0","method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"test","version":"1.0"}}},"id":1}' \
   '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"list_workspace_members","arguments":{},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"test","version":"1.0"}}},"id":2}' \
     | HULY_TOOL_MODE=native node dist/index.cjs 2>/dev/null | grep '"id":2'
   ```

5. Confirm `list_employees` shows the owner plus two non-self employees with
   unique exact names. Email channels are not required for chat integration
   tests; the harness resolves channel members and group-DM participants by
   exact display name when email is absent.

Do not mark the local setup as fully automated until a documented host-side
command or script can create that second workspace member from a clean Huly
deployment.

## Running from a Container (e.g., Claude Code devcontainer)

When the test environment runs inside a container, `localhost:8087` is unreachable. Huly's `/config.json` also returns internal URLs pointing to `localhost:8087` (`ACCOUNTS_URL`, `COLLABORATOR_URL`, etc.), so simply changing `HULY_URL` isn't enough.

**Fix**: Connect this container to the Huly Docker network and use a CJS preload patch that rewrites `localhost:8087` → `nginx` (the Docker service name) for both `fetch` and `ws` (WebSocket).

### One-time setup

```bash
# From the HOST — find your container and the Huly network, then connect them:
docker network ls | grep huly           # e.g., huly_v7_huly_net
docker ps --format '{{.ID}} {{.Names}}' # find your devcontainer
docker network connect <huly_network> <container_id>
```

### Running tests from the container

The suite uses TypeScript fixture helpers in addition to the MCP executable. If
`node_modules` was last installed on another OS or architecture, create a
platform-local dependency installation in an isolated checkout first; do not reinstall a dependency tree shared with a host on another platform. The suite checks esbuild before
its first durable Huly write and exits with repair guidance if the native binary
does not match the current platform.

```bash
set -a && source .env.local && set +a
NODE_OPTIONS="-r ./scripts/container-patch.cjs" bash scripts/integration_test_full.sh
```

The patch (`scripts/container-patch.cjs`) rewrites `localhost:8087` → `nginx` in all `fetch` and `ws` calls at runtime. `.env.local` stays unchanged — same `HULY_URL=http://localhost:8087` as on the host.

### Tool Scope Matrix

Use the dedicated scope matrix when changing MCP tool discovery, client mode mapping, or `TOOLSETS` / `TOOLS` behavior:

```bash
pnpm build
set -a && source .env.local && set +a
HULY_URL="${HULY_URL/localhost/host.docker.internal}" pnpm integration:tool-scope
```

The matrix exercises stdio discovery with multiple representative clients and env permutations: default `auto` proxy exposure for Codex, exact `claude-code` native exposure, explicit `HULY_TOOL_MODE` overrides, `TOOLSETS` / `TOOLS` scoped native pins in non-strict proxy mode, `PROXY_OUTPUT_STRICT=true` allow-listing, and all-invalid active strict scope. It asserts visible and hidden tools through `tools/list`, `get_huly_context`, proxy meta-tools, and representative `tools/call` results.

The full integration suite below exercises direct native Huly tools. `scripts/integration_test_full.sh` therefore exports `HULY_TOOL_MODE=native` when the variable is unset and exits early if it is explicitly set to `auto` or `proxy`. Keep proxy exposure assertions in this dedicated tool-scope matrix.

### Rechecking Huly and Intabia together

Use the compatibility matrix to build once and run the same full native-tool suite against original Huly and Intabia in sequence. It runs Intabia even when Huly fails, writes separate private logs, prints each final assertion summary, and exits nonzero when either target fails.

Run it from a checkout with Linux-local dependencies. The shared macOS/container `node_modules` tree can contain native binaries for the wrong platform; use the isolated-checkout procedure in this document when needed.

Prerequisites:

- Original Huly is reachable from this container and `.env.local` contains its private connection settings.
- The disposable Intabia fixture is running at the URL recorded in `.env.intabia.local`. The validated fixture is Intabia `0.8.33` / model `0.8.4`, workspace `mcp-compat`.
- Both env files are ignored and contain `HULY_URL`, `HULY_WORKSPACE`, and either a token or email/password credentials. Keep the actor/reviewer variables in the corresponding env file.
- The Intabia workspace retains the native fixtures listed in [the compatibility report](docs/research/intabia-broad-integration.md#native-ui-fixture-follow-up), including its Test Management project. The original Huly workspace currently has no Test Management project, so that section will be reported as skipped there until one is created through the Huly UI.
- If Intabia upstream containers were recreated, follow the fixture checkout's `INTABIA-COMPAT.local.md`: reload its nginx so it resolves the new container addresses. If `setup.sh` was rerun, restore the documented HTTP branding protocol override first.

```bash
HULY_ENV_FILE="$PWD/.env.local" \
INTABIA_ENV_FILE="$PWD/.env.intabia.local" \
COMPAT_LOG_DIR="/tmp/hulymcp-compatibility-$(date +%Y%m%d-%H%M%S)" \
pnpm integration:compatibility
```

Do not treat the assertion pass ratio as a support percentage. Review every failure and skip in both logs. The runner covers 521 of the 601 registered tools statically; [the 601-tool Intabia index](docs/research/intabia-compatibility-index.md) also includes focused probes that are not yet one-command automation. Repeating a release-level compatibility certification therefore consists of the matrix run plus reconciling that index for newly exercised, changed, skipped, and unverified tools. Preserve the previous report rather than silently changing a failure into a pass when a fixture is absent.

### Running the full suite over HTTP

The same full integration suite can exercise the HTTP MCP transport instead of stdio:

```bash
pnpm build
set -a && source .env.local && set +a
HULY_URL="${HULY_URL/localhost/host.docker.internal}" \
  INTEGRATION_TRANSPORT=http \
  bash scripts/integration_test_full.sh
```

This starts `node dist/index.cjs` with `MCP_TRANSPORT=http` and lets the server resolve Huly credentials from process environment variables. The suite sends the released MCP `2026-07-28` request envelope and required HTTP headers through Effect AI's stateless protocol adapter. The server also configures Effect AI's MCP `2025-06-18` compatibility adapter; focused transport tests cover initialized `Mcp-Session-Id` sessions and isolated bare stateless calls rather than a separate integration-harness mode. Record release-candidate results in [the transport certification](docs/MCP_TRANSPORT_CERTIFICATION.md).

To test hosted URL header configuration, provide a Huly API token and run the same suite with credentials sent as request headers:

```bash
pnpm build
set -a && source .env.local && set +a
export HULY_URL="${HULY_URL/localhost/host.docker.internal}"
export HULY_TOKEN=...
INTEGRATION_TRANSPORT=http \
  INTEGRATION_HTTP_CONFIG=headers \
  bash scripts/integration_test_full.sh
```

`INTEGRATION_HTTP_CONFIG=headers` starts the MCP server without `HULY_*` process env vars and sends `x-huly-url`, `x-huly-workspace`, `x-huly-token`, and optional `x-huly-connection-timeout` on each HTTP tool call. Header mode requires `HULY_TOKEN`; email/password headers are intentionally not supported.

## Quick Smoke Test

```bash
printf '{"jsonrpc":"2.0","method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"test","version":"1.0"}}},"id":1}
{"jsonrpc":"2.0","method":"tools/call","params":{"name":"list_projects","arguments":{},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"test","version":"1.0"}}},"id":2}
' | HULY_TOOL_MODE=native node dist/index.cjs 2>&1 | grep '"id":2'
```

Expected: JSON with `"projects": [...]`

**Note**: The stdio server exits whenever stdin closes; no lifecycle environment flag is required.

## API-token certification preparation

The opt-in certification harness exercises the built MCP server with an operator-supplied token through both
stdio environment configuration and request-scoped HTTP `x-huly-*` headers. The token must be supplied only
through `HULY_TOKEN`; do not put it in command arguments or redirect raw process output to an artifact.

Build and run the active phase against the currently supported legacy-token flow:

```bash
pnpm build
set -a && source .env.local && set +a
HULY_URL="${HULY_URL/localhost/host.docker.internal}" \
  pnpm certify:api-token --phase active
```

Set `HULY_CERT_PROJECT` when the disposable issue should use a project other than `HULY`. The active phase
performs representative core read/create/update, account-service read, attachment upload/download, and
collaborative document create/edit operations. It removes every resource whose identifier was confirmed. Each
confirmed cleanup is attempted once. The summary records one lifecycle for each disposable issue, attachment, and
document: `NotCreated`, `WriteUncertain`, or `Confirmed` with a cleanup outcome of `cleaned`, `uncertain`, or
`failed`. The harness does not guess an identifier or retry a destructive call.

After an operator independently revokes a credential, run the revoked phase with existing, non-secret fixture
identifiers. These fixtures must remain readable before revocation and must not be disposable artifacts from the
active phase, because that phase cleans up its own writes:

```bash
set -a && source .env.local && set +a
export HULY_URL="${HULY_URL/localhost/host.docker.internal}"
export HULY_CERT_ATTACHMENT_ID="<existing attachment id>"
export HULY_CERT_TEAMSPACE="<existing teamspace id or exact name>"
export HULY_CERT_DOCUMENT="<existing document id or exact title>"
pnpm certify:api-token --phase revoked
```

The structured report keeps `core-rest`, `account`, `storage-file`, and `collaborator-markup` outcomes separate.
Revoked-phase statuses are deliberately neutral: `call-succeeded`, `call-failed`, or `uncertain`. A call failure is
not labeled as proof of revocation because validation, fixture, authorization, and service failures may look alike
at this boundary. Captured process output and successful or failed MCP responses are scanned in memory for the
supplied token, retained diagnostics are immediately sanitized, and the summary reports the number of captured
artifacts checked plus whether the secret was detected. A detected secret or uncertain result fails the command
without printing the credential.

**Last verified**: 2026-08-10 — the active legacy-token phase passed all four service surfaces over stdio and
request-scoped HTTP, each transport reported `Confirmed` with `cleanup=cleaned` for its issue, attachment, and
document, and all 77 captured artifacts were checked with `secretDetected=false`.

This harness certifies only that the preparation works with the legacy-token flow. Personal API-token
compatibility remains **uncertified** until #205–#208 are completed against a published Huly Platform release
containing PR #10624. The harness does not mint, decode, revoke, print, or persist tokens.

## Resource Read Smoke Tests

MCP Resources are read-only JSON context. `resources/list` is intentionally empty in v1; discover templates with `resources/templates/list`.

```bash
printf '%s\n' \
'{"jsonrpc":"2.0","method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"test","version":"1.0"}}},"id":1}' \
'{"jsonrpc":"2.0","method":"resources/templates/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"test","version":"1.0"}}},"id":2}' \
'{"jsonrpc":"2.0","method":"resources/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"test","version":"1.0"}}},"id":3}' \
'{"jsonrpc":"2.0","method":"resources/read","params":{"uri":"huly://projects/HULY","_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"test","version":"1.0"}}},"id":4}' \
  | node dist/index.cjs 2>/dev/null | grep -E '"id":[234]'
```

For HTTP header mode, send the same JSON-RPC methods to `/mcp` with `x-huly-url`, `x-huly-workspace`, and `x-huly-token` headers. Resource reads use the same request-scoped header config as tool calls.

## Full Integration Test Suite

All integration entrypoints disable MCP and CLI telemetry for themselves and
their child processes, overriding caller opt-in. Vitest also disables both
surfaces; SDK stdio tests use an explicit environment because the SDK filters
inherited variables. Harness traffic must stay out of production usage analytics.

**Coverage**: 800+ tool calls across 22 domains. Self-cleaning: all created entities are deleted at the end of each section. Tools that would leak data (no delete counterpart) are skipped.

**Last verified**: 2026-08-13 — native stdio passed 1095, failed 0, and skipped 27;
HTTP environment and request-header modes each passed 1091, failed 0, and skipped
31 (of 1122 total per surface). The focused packed CLI passed all 123 labeled
checks, and its full mirror passed 1095, failed 0, and skipped 27 of 1122.

### How to Run

```bash
pnpm build
set -a && source .env.local && set +a
pnpm integration:mcp:full
```

The script requires `jq` for JSON parsing.

The script is a native-tool lifecycle suite, not a proxy exposure suite. It selects `HULY_TOOL_MODE=native` by default so the documented command works with the new `auto` default, where unknown or generic clients resolve to proxy mode.

## CLI Integration Test Suites

The standalone CLI has its own live integration suite. This is required before publishing `@firfi/huly-cli`, the same way the MCP full suite is required before publishing MCP changes.

```bash
pnpm build
pnpm verify-cli-integration-coverage
set -a && source .env.local && set +a
HULY_URL="${HULY_URL/localhost/host.docker.internal}" pnpm integration:cli
HULY_URL="${HULY_URL/localhost/host.docker.internal}" pnpm integration:cli:full
```

Both CLI suites build, pack, and install `@firfi/huly-cli` into a temporary project before invoking it; they do not exercise the source tree as a substitute for the published artifact.

The full CLI mirror allows 60 seconds per call because each case starts both an adapter and a fresh packed CLI, and valid calls against shared local Huly can exceed 30 seconds. Native MCP integration retains its 30-second default. Set `TOOL_TIMEOUT` to override either deadline. A failed CLI adapter reports its exit status; status 124 means the tool deadline expired. Mutations are not retried automatically.

`scripts/integration_test_cli.sh` is the focused CLI adapter and safety suite. It verifies native argument parsing, output conventions, confirmation boundaries, representative risks, and self-cleaning lifecycles.

`scripts/integration_test_cli_full.sh` runs the same lifecycle program, fixtures, tool payloads, result assertions, and cleanup as `scripts/integration_test_full.sh`, but routes every `tools/call` through the installed CLI command catalog. The adapter normalizes CLI JSON, warnings, errors, and image files into the MCP result envelope consumed by the shared assertions. This makes a passing MCP run and a passing full CLI run direct behavioral evidence for the same tested operations, rather than two independently maintained approximations.

MCP resource discovery and `huly://` resource reads are protocol-only. The CLI mirror explicitly substitutes native command discovery plus `list_projects`, `get_project`, and `get_issue`; it does not claim that MCP resources are CLI commands.

`pnpm verify-cli-integration-coverage` is the static drift gate for the focused suite's reviewed live risk decisions. The full mirror additionally exposes `--list-tool-cases` on both entrypoints, and its unit contract requires identical inventories (currently more than 700 invocations across more than 400 unique tools).

`scripts/local_release.sh` reruns `pnpm verify-cli-integration-coverage` when the CLI package needs publishing, but it intentionally does not depend on a live Huly workspace. Run this live CLI suite on the clean release-candidate commit immediately before publishing; after it passes, `pnpm local-release` remains the single version-and-publish command.

### What It Tests

The full suite tests CRUD lifecycles with cleanup for all domains:

| Section | Tools Tested | Notes |
|---------|-------------|-------|
| 1r. MCP Resources | resources/templates/list, resources/list, resources/read project, resources/read created issue | Read-only JSON resources over the same stdio or HTTP transport |
| 1. Projects | list, get, list_statuses | create/update/delete skipped (pollutes workspace) |
| 1a. Task Management | list_project_types, get_project_type, list_task_types, create_task_type, create_issue_status | Creates a disposable task type/status and removes matching workflow refs/docs on exit |
| 2. Issues | create, get, list, update, delete, sub-issues, move, relations (add/list/remove), labels (add/remove), comments (add/list/update/delete), activity, time tracking (log/report/detailed), preview_deletion | Full lifecycle with all issue-related operations |
| 3. Components | create, list, get, update, delete, set_issue_component | CRUD + assignment |
| 4. Milestones | create, list, get, update, delete, set_issue_milestone | CRUD + assignment |
| 5. Templates | create, list, get, update, delete, add_template_child, remove_template_child, create_issue_from_template | Full lifecycle including children |
| 6. Labels & Tags | create/list/update/delete tag_category, create/list/update/delete label | Full CRUD for both |
| 7. Documents | list_teamspaces, create/list/get/update/delete document, list_inline_comments | Full CRUD + inline comments |
| 8. Teamspaces | create, get, update, delete | Full CRUD |
| 9. Channels | list, get, messages, DMs, DM messages (list/send/update/delete), create channel, send_message, thread replies (add/list/update/delete), reactions (add/list/remove), save/unsave, update/delete channel | Channel messaging in temp channel (deleted at end); DM message test cleans up its own message and requires `HULY_TEST_DM_ID` or at least one existing DM |
| 10. Contacts | list_persons, list_employees, list_organizations, get_user_profile, create/update/delete person | CRUD (create_organization skipped — no delete tool) |
| 11. Calendar, Time, Planner | list events/work_slots/time_reports/recurring, create/get/update/delete event, create/list/get/update/complete/reopen/delete ToDo, schedule/unschedule ToDo, create_work_slot, start/stop timer | Event + Planner lifecycle; create_work_slot is covered through a disposable ToDo (create_recurring_event skipped — no delete tool) |
| 12. Notifications | list, count, contexts, settings, get, mark_read | Read operations (+ mutation if notifications exist) |
| 13. Search | fulltext_search | Uses `searchFulltext` API |
| 13a. SDK Discovery | list_huly_classes, get_huly_class, list_huly_attributes, list_huly_enums | Read-only model discovery for class IDs, attributes, inherited fields, purpose-built tool hints, and enum totals |
| 13b. Spaces | list_spaces, get_space, list_space_types, get_space_type, list_space_permissions, update_space, add_space_members, remove_space_members, set_space_owners, set_space_role_members, add_space_role_members, remove_space_role_members | Generic space discovery plus safe metadata/member/owner updates against a disposable teamspace, and typed role-member updates against a restorable role fixture verified through get_space |
| 13c. Generic Associations | list_associations, create_association, delete_association, list_relations, create_relation, delete_relation | Disposable association + relation lifecycle, including idempotency, in-use association delete rejection, public association cleanup, cardinality violation, and card endpoint locators by ID and title |
| 13d. Security Administration | create/update/delete_huly_permission, set_space_role_permissions, get/set/delete_class_collaborator_metadata | Guarded permission lifecycle, restorable typed-space role permission mutation, and disposable direct class collaborator metadata |
| 14. Cards | list_card_spaces, list_master_tags, list_cards, create_card, get_card, delete_card | Read operations plus derived master-tag create/get/delete coverage with cardSpace |
| 15. Activity | list_mentions, list_saved_messages | Read operations |
| 16. Workspace | get_workspace_info, list_workspace_members | Read-only (management tools skipped) |
| 17. Attachments | add_issue_attachment, list/get/pin/update/download/delete attachment | Full CRUD (upload_file standalone skipped — no blob delete) |
| 18. Test Management | Full suite/case/plan/run/result lifecycle | Requires TM project in Huly UI |
| 19. Processes | list_processes, get_process, list_process_executions, start_process, cancel_execution | Read/write; write checks run only when the workspace has a process with an initial state and a matching safe card fixture, then cancel the created execution |
| 20. User Statuses | list_user_statuses | Read-only presence records; filtered call runs when at least one row exists |

### Intentionally Skipped (18 fixed + up to 15 conditional)

**Always skipped (18):**
- **create/update/delete_project** (3): Would pollute workspace
- **Workspace management** (6): list_workspaces, create/delete_workspace, get_regions, update_member_role, update_guest_settings — dangerous
- **update_user_profile** (1): Would modify test user
- **create_organization** (1): No delete tool — would leak data
- **create_recurring_event, list_event_instances** (2): No delete tool — would leak data
- **upload_file(standalone)** (1): No blob delete tool — would leak data
- **get_person** (1): Covered by create+update cycle
- **update_card** (1): Card update lifecycle is skipped; create/get/delete_card are exercised by the derived master-tag card lifecycle and the generic association card locator smoke
- **add_attachment, add_document_attachment** (2): Covered by add_issue_attachment

**Conditionally skipped (up to 15):**
- **Notification mutations** (7-9): Skipped based on whether notifications exist at test time
- **Event get/update/delete** (3): Skipped if create_event returns no eventId
- **Documents** (1): Skipped if no teamspace found
- **test_management** (1): Skipped if no TM project exists in workspace
- **list_user_statuses(filtered)** (1): Skipped if no user status rows exist in workspace

### Response Field Reference

Key response fields used by the test script for entity IDs:

| Tool | ID Field |
|------|----------|
| create_issue | `.identifier` (e.g., "HULY-1"), `.issueId` (object ID) |
| create_component/milestone/teamspace/document | `.id` |
| create_issue_template | `.id` |
| add_template_child | `.id` |
| create_event | `.eventId` |
| add_comment | `.commentId` |
| add_issue_attachment | `.attachmentId` |
| run_test_plan | `.runId` |
| create_label | `.id` |
| create_tag_category | `.id` |
| create_person | `.id` |
| send_channel_message | `.id` |
| add_thread_reply | `.id` |

## Stdio EOF and In-Flight Request Draining

The stdio server always exits when stdin closes; `MCP_AUTO_EXIT` is no longer needed and cannot disable connection ownership. EOF or stdin close starts a bounded shutdown: in-flight requests have up to 30 seconds to finish, followed by concurrent wire, telemetry and client cleanup, each capped at three seconds. An independent 35-second global watchdog forces process exit 1 if shutdown has not finished. SIGINT, SIGTERM and programmatic stop instead use a two-second request drain and a ten-second global watchdog.

This matters for operations that make HTTP round-trips to Huly's collaborator service (e.g., `edit_document` with content changes calls `updateMarkup`). Without draining, the stdin-close event would race against the HTTP call, and the response would be lost even though the mutation succeeded on the server.

**For script authors**: closing stdin starts the EOF drain deadline. A `printf` pipeline is suitable only when the request finishes within that allowance. Keep stdin open until the matching response for longer workflows, then close it and verify process cleanup. Capture process status and stderr separately; a missing reply does not prove that a mutation was refused. Movement has separate initial-inspection and execution bounds, so its total request lifetime can exceed the EOF drain allowance.

The tree fixture uses `scripts/integration-mcp-call-main.ts` through `scripts/run-bundled.mjs`. Its SDK client keeps stdin open until the matching reply and supplies the discovered tool definition to prevent automatic mutation retries. The helper sets the supported `LAZY_ENVS=true` mode so the SDK’s disposable discovery process does not authenticate Huly clients. The real session resolves the normal process-owned clients on its first tool call; configuration and authentication failures remain typed tool errors. Native tool registration is unchanged. Stdout contains the reply envelope; stderr contains schema-owned phase names and elapsed milliseconds only. Preserve both streams separately when diagnosing a failed call. The phase sequence distinguishes connection, tool discovery, invocation, reply and close; `bundle-ready` starts after bundling, so bundling time requires the outer process owner's timestamps.

The tree command has an 80-second outer guard: ten seconds for bundling and setup, ten seconds for connection, ten seconds for tool discovery, 45 seconds for invocation, and up to four seconds for SDK transport close. Whole-phase connection, discovery and invocation deadlines abort their SDK requests; cleanup is still awaited. The server's ten-second inspection and 30-second execution bounds remain unchanged. These are transport envelope limits, not permission to repeat a mutation. On any missing reply, inspect phase events and reconcile server state read-only before rebuilding the call; the certification campaign's absolute deadline still limits the entire run.

**Implementation**: `src/mcp/server.ts` routes stdin EOF/close, SIGINT/SIGTERM, and programmatic stop through one idempotent shutdown coordinator. New requests are rejected after quiescing, and request completion notifications release the drain without polling timers.

## Eventual Consistency

Huly REST API is eventually consistent. Reads immediately after writes may return stale data. The full test suite avoids read-after-write verification within the same entity (each tool call is a separate connection). For manual testing with update-then-read:

```bash
# Update, then wait, then read in separate connections
printf '...update...' | node dist/index.cjs
sleep 2
printf '...get...' | node dist/index.cjs
```

## Individual Tool Test Pattern

```bash
META='"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"test","version":"1.0"}}'

printf '%s\n' \
  "{\"jsonrpc\":\"2.0\",\"method\":\"tools/call\",\"params\":{\"name\":\"TOOL_NAME\",\"arguments\":ARGS,$META},\"id\":2}" \
  | HULY_TOOL_MODE=native node dist/index.cjs 2>/dev/null | grep '"id":2'
```

## Checking Results

```bash
# Filter response
... | grep '"id":2'

# Check for errors
... | grep '"isError":true'

# Pretty print
... | grep '"id":2' | jq -r '.result.content[0].text' | jq .
```

### Shared local profiles

Run `pnpm build`, source `.env.local`, and run `HULY_URL="${HULY_URL/localhost/host.docker.internal}" pnpm integration:profiles` from a Linux-local checkout in this container. The focused harness packs/installs the CLI, logs into local Huly through a real pseudo-terminal, imports the token through hidden input and explicit stdin, checks failed-replacement preservation, removes environment credentials, compares CLI/stdio live project reads, and checks offline status, explicit connectivity, destination binding, and logout without metadata loss. Requires Python 3, jq, and a Unix pseudo-terminal. Test telemetry is disabled by the shared harness helper.

`HULY_TEST_CREDENTIAL_STORAGE=os` runs the same workflow with the native backend.
On Linux, run it in a user D-Bus session with an already-unlocked Secret Service
collection. `HULY_TEST_SECRET_TOOL` can select the fixture's `secret-tool` path;
it is used privately to retrieve the token for import testing, never printed or
passed in token arguments. Native mode inspects application-managed files for
credential material. Keep GNOME Keyring test data in an isolated `XDG_DATA_HOME`.
The application never uses `secret-tool`; it makes noninteractive D-Bus calls.

The standalone adapter probe can run in that same native session:

```bash
pnpm exec tsx scripts/native-credentials-probe.ts
# In a disposable Linux session/collection only: locks the collection.
pnpm exec tsx scripts/native-credentials-probe.ts --locked
# In a private D-Bus session with no Secret Service:
dbus-run-session -- node_modules/.bin/tsx scripts/native-credentials-probe.ts --unavailable
```

The default probe exercises real write/read/replace/delete and idempotent
missing-item deletion. The locked probe verifies read/save/delete failures.
The unavailable probe verifies all three operations fail without fallback.
A successful Linux probe does not certify macOS. macOS requires actual packaged
CLI/MCP-host execution, Keychain denial/locked/unavailable checks, and observed
system-prompt/update behavior under the same OS user/session. See
[local authentication](docs/local-authentication.md) for the operator contract.

## Destination-based same-project movement

After building, run the focused MCP/CLI tree and aggregate certification:

```bash
set -a
source .env.local
set +a
HULY_URL="${HULY_URL/localhost/host.docker.internal}" bash scripts/integration_test_issue_movement.sh
```

This creates and cleans up a three-level tree with old/new ancestors, verifies
preserved fields and relations, and checks actual `parents`, `subIssues` and
`childInfo` data. Movement refuses inconsistent trees;
it does not repair or resume a partially moved tree automatically.

The fixture waits 30 seconds between independent MCP and CLI scenario groups
to respect the ordinary server's shared account RPC quota window. Each movement
and its immediate no-op remain together; concurrent actors run without an
intervening cooldown. These fixture waits do not change operation deadlines,
fresh inspection guards, or assertions, and failed movements are not retried.
They isolate independent certification cases from cumulative quota pressure;
they are not evidence of improved product latency.


## Fast resident regression checks

Resident lease transitions run locally with `TestClock` in
`test/resident/admission-expiry.test.ts`, including expiry, renewal, survivor
isolation, capacity reclamation and cleanup fencing. Do not wait for the real
30-second lease merely to repeat these state transitions in a process test.

The packaged active-query smoke checks EOF on both MCP protocols. The shared
model-wait matrix checks creator and joiner cancellation on both protocols using
the controlled-clock backend; the duplicate wall-clock backend matrix is removed.
Native backend process tests retain compatibility refusal, independent-parent
catalogs and profile lifecycle checks.

The former SIGKILL/SIGSTOP expiry scenarios and active-query SIGKILL scenarios
are removed from the routine suite. Their exact operating-system-to-lease
composition is no longer asserted by this gate; the local lease tests and EOF
smoke checks cover separate parts of that behavior. Historical process receipts
remain historical evidence, not proof that the removed scenarios ran again.

The idle-restart process smoke uses two independent replacement parents after
verified retirement. The separate first-launch race keeps its ten-parent case;
the routine restart smoke does not repeat that load matrix.

## Bounded movement qualification

Preparation tracks detached quality-stage groups in private `<log>.custody`
directories. A successful leader exit alone never proves cleanup. Each stage
writes a schema-owned starting record before launch, registers its group after
installing cleanup handlers and removes the record only after proving group
absence. The default termination grace is five seconds followed by at most two
seconds of group-absence proof, within the outer ten-second cleanup allowance.
TERM/KILL escalation and group-absence checks are finite; missing close
or failed registration leaves custody unconfirmed. Any retained entry, including
a malformed record, keeps the coordinator lock and prevents live-suite admission.
Inspect the recorded owner/group and prove cleanup before removing custody;
never delete a lock simply to restart. Physical nested-process regressions run
through `check-all`/CI. See [the campaign retrospective](docs/postmortems/issue-305-integration-churn.md#bounded-campaign-outcome).

For #305–311, use all five movement fixtures. The coordinator runs attributes,
tree and concurrency before movement and rich transfer, putting unresolved
feature boundaries ahead of previously passing checks. They own feature integration through MCP and CLI. The
routine concurrency profile retains all fourteen unique cases through MCP and
four representative CLI cases; `HULY_MOVEMENT_CONCURRENCY_PROFILE=expanded`
selects the historical 28-case transport matrix. Whole-server unrelated-tool
regressions remain separate checks, not a substitute for these feature cases.

Run focused failure checks during repair. Run `pnpm check-all` once on a coherent,
reviewed production candidate. A fixture-only correction uses shell/preflight
and affected fixture checks; do not restart passed, unchanged feature cases just
because the commit changed. Reused evidence must retain its original tested
commit, environment, inputs and log. It is source-equivalent characterization,
not an assertion that an earlier run executed the newer commit.

For an authorized repair of a known failing feature boundary, run `pnpm build`,
`pnpm verify-movement-fixtures`, `pnpm test:movement-process`, and the affected
focused dependency tests before one bounded stock fixture run. This is repair
feedback, not certification. The existing coordinator exports
`boundedProcess(root, script, log, deadline)` for an overseer-owned private driver;
it owns process groups and custody under the worktree lock. The CLI has
`--plan`, `--run`, `--deadline`, `--state-dir`, `--diagnostic`, and `--prepare`;
it has no single-suite selection flag. Do not invent one. The package `pnpm integration:movement` command verifies persistent quality evidence before its suite inventory; unchanged successful evidence avoids repeating preparation.

For repeated fixture calls on the same immutable build and environment, prepare
one read-only native discovery prior in an owned private directory:

```bash
prior_directory=$(mktemp -d)
node scripts/run-bundled.mjs scripts/integration-mcp-call-main.ts --prepare-prior "$prior_directory"
export HULY_INTEGRATION_MCP_PRIOR="$prior_directory/native-discovery.json"
```

Preparation captures ordinary native discovery once; each later helper call
still owns a fresh stdio session and uses an explicit tool definition. The cache
is schema-parsed, private, and bound to the exact executable, bundle and
environment identity. An invalid or stale prior fails before invocation; it does
not authorize replaying a mutation. Keep the prior private and include its hash
in the coordinator's input audit.

All five movement fixtures use the official SDK helper with the published
`2026-07-28` protocol. The four fixtures other than tree use the shared Bash
adapter `scripts/integration-mcp-adapter.sh`; tree retains its own strict reply
and ownership-ledger wrapper. Tool calls retain
stdin until their matching reply, supply the discovered tool definition, and do
not resend mutations. Read-only inventory uses the helper's `--list-tools`
mode. Telemetry opt-outs are normalized before prior identity construction.
The concurrency gateway changes the endpoint, so its MCP movement child omits
the upstream discovery prior and performs fresh discovery for that endpoint;
upstream CLI reads and the independent writer retain their ordinary routes.
Transport source, prior/helper modules and their regression fixtures are included
in every stock suite fingerprint, not merely the private continuation audit.

When the authorized coordinator provides `MOVEMENT_PRIVATE_EVIDENCE_DIR` (an
owned, normalized 0700 directory), the tree fixture atomically retains a 0600
`tree-ledger.json`. It records known project, issue, component, milestone,
document, teamspace and reference IDs plus acknowledged comment, attachment and
time-report IDs before subsequent effects. Stage/tool intent and conservative
unresolved-creation flags remain evidence limitations. Label tools do not return
tag-reference IDs, and a failing reference helper may have unobservable partial
IDs. The ledger preserves those limitations without inventing IDs. Ledger failure
keeps a failing exit status while existing known-ID cleanup is still attempted.
The current cleanup receipt proves absence only for its explicitly inspected
resource kinds; retaining nested IDs does not prove their absence or authorize
broader deletion.

Current qualification must run the fresh ordinary `pnpm check-all` successfully
before any live fixture writes. The stock `pnpm integration:movement` preparation
already enforces this order. For the authorized no-overall-deadline continuation,
run the same-candidate gate first, then one read-only native prior preparation,
then all five feature suites serially on that frozen candidate: concurrency,
tree, movement, transfer and attributes. Concurrency is the currently reproduced
failure frontier and runs first; this changes feedback order, not required scope. Build and cheap
process checks may precede the gate; they do not replace it. A failed lint,
typecheck or coverage stage stops before live setup and cannot be carried forward
as a passing prerequisite.

Before the qualification owner launches a frozen candidate:

1. Finish source, tests and the complete fingerprint dependency inventory.
2. Every source producer explicitly acknowledges the exact candidate HEAD and
   private helper manifest, then ceases all writes to executable inputs.
3. The owner verifies producers are idle or interrupts them, hashes the final
   manifest and launches the owned run. The owner monitors it without activating
   producers, including an integration agent with queued editing tasks.
4. Any needed edit waits until the owned run is terminal and process custody is
   resolved. Apply the edit, review it and establish a new freeze before launch.

A clean or unchanged HEAD alone does not establish input stability: uncommitted
source and private helper edits can change execution under the same commit.
Existing source/runtime fingerprint guards must reject that drift. Never upgrade
such a run or describe an edit made after launch as a prelaunch change.

The earlier authorized tree-first repair feedback order is historical. It helped
establish that the rich MCP/CLI tree scenarios were reachable, but it also spent
live setup time before discovering a gate failure. Do not use that order for the
next qualification. Retain its original receipts without retagging them. Only a
successful current-candidate gate, all five successful suite receipts and final
source, environment, runtime, log, file and directory artifact audits qualify the
candidate. Stop on failure. This order does not authorize mutation retries,
increase deadlines, reuse a predecessor gate or certify a subset of criteria.

The movement coordinator uses one absolute deadline, a worktree lock, retained
logs and input fingerprints. The package command includes final-gate preparation
inside the same deadline. Preparation removes inherited `HULY_*` values from
the unit-test subprocess; the parent retains them for live suites. Inspect `pnpm integration:movement --plan`
before running. After process preparation, the user’s delivery budget is twenty
minutes including the final gate, queueing, diagnosis and live work. Never reset
that budget for a new commit or subtask. Expiry is an incomplete outcome, never
qualification. Compute the stop time once before final preparation and retain the
same state directory across repairs. In this Linux container:

```bash
set -a
source .env.local
set +a
export HULY_URL="${HULY_URL/localhost/host.docker.internal}"
MOVEMENT_STOP_UTC=$(date -u -d '+20 minutes' '+%Y-%m-%dT%H:%M:%SZ')
pnpm integration:movement --run --deadline "$MOVEMENT_STOP_UTC" --state-dir .movement-certification
```

The twenty-minute delivery budget above records the original campaign constraint.
The user subsequently removed that overall limit for completion of #306–311.
Keep the expired campaign unchanged. For this authorized continuation, use a
separate evidence directory and serial suite execution with finite per-suite
hang guards, worktree ownership, input fingerprints, retained logs and verified
process custody. A per-suite timeout diagnoses a stalled run; it does not
reinstate the removed overall delivery budget or authorize mutation retries.
All five feature suites and the quality gate remain required.

### Campaign policy and evidence publication

Use the stock coordinator for new campaigns. Choose one immutable policy:

- `--deadline <UTC>` retains an absolute delivery deadline, capped at twenty
  minutes from first admission. Reusing its state directory cannot extend an
  expired campaign.
- `--per-suite-timeout-ms 1200000` bounds preparation and each individual suite
  at twenty minutes, without a total campaign deadline. It represents the user's
  removal of the overall delivery limit, not permission to retry failed mutations.
  Values must be positive safe integers no greater than 1200000.

For an authorized continuation without a total limit, use a new state directory:

```bash
set -a
source .env.local
set +a
export HULY_URL="${HULY_URL/localhost/host.docker.internal}"
export NODE_OPTIONS='' HULY_PROFILE=''
pnpm integration:movement --plan --state-dir .movement-certification-continuation
pnpm integration:movement --run --per-suite-timeout-ms 1200000 --state-dir .movement-certification-continuation
```

Keep that directory across repairs. Valid receipts are reused; failed matching
receipts still need the existing named diagnostic. Changing modes or the
per-suite bound requires a new campaign and preserves the original evidence.
Full certification rejects `HULY_MOVEMENT_CONCURRENCY_CASES` before preparation:
selected cases are characterization, and require an independently verified case
union to qualify a complete matrix. The stock coordinator runs the full matrix.

Before another costly repair attempt, record the first causal failure, failed
command, unexecuted suffix and the next distinguishing experiment in the existing
handoff. After two attempts without new distinguishing evidence, or thirty
minutes of active repair, change the diagnostic method before another broad run.
Waiting on a confirmed live handle is separate from active repair. Reuse the
existing runner and evidence format before adding a private coordinator.

Publish a report from its frozen draft by changing only top-level adjudication,
per-criterion certification and the precise pending-adjudication annotation.
Preserve nested historical statuses, source excerpts, original requirements,
test declarations and receipt identities. Run:

```bash
pnpm verify-completion-evidence --compare /path/to/frozen-draft.json /path/to/published-report.json
pnpm verify-completion-evidence --manifest /path/to/integrity.json
```

The integrity manifest stores the reviewed frozen draft's hash and its immutable
evidence projection. The explicit manifest command verifies this projection. Path sanitization
applies only to declared artifact locators. This detects publication drift; it
does not independently certify the truth of tests or deployed observations.
Reports supplied explicitly use `pnpm verify-completion-evidence --manifest <manifest.json>`
with their reviewed baseline. Updating a digest requires independent
review of the evidence change.

Do not recompute `MOVEMENT_STOP_UTC` for a retry. The persisted campaign rejects
extension and expiry. A retained custody lock means cleanup is unconfirmed:
inspect its owner and descendants before removing it; never delete it merely to
force another launch. CI runs the fixture and process checks through `check-all`.

Do not relaunch an unchanged failed case without a named,
distinguishing diagnostic; after two non-advancing attempts, change the method.

Before each expensive run, record expected duration, UTC stop time, failed
boundary and unexecuted suffix in the existing handoff. Preserve safe phase and
line diagnostics before assertions, with private result/log files where needed.
A lost response permits bounded read-only reconciliation, never another write.
Use retained evidence to separate fixture, startup, transport and product faults.

This workflow adopts the finite-work controls in sibling Dalph’s
`docs/development/workflow.md` and Hapsland’s `docs/testing-matrix.md`. It changes
qualification selection, not the movement API, coverage thresholds, permissions,
or truthfulness requirements.

Cross-project pre-send inspection consumes the remaining shared 30-second execution budget after fresh admission and sequence allocation; it does not start a separate ten-second allowance. Initial discovery and pre-allocation inspection retain their ten-second bounds. The full fresh pre-send guard must succeed before a task batch is sent. Expiry preserves confirmed reservations and a not-sent task batch; no mutation is replayed.

### Native movement stage evidence

When a movement deadline fails without identifying its slow stage, enable the
native observer for the next distinguishing run. Before preparing native
discovery, create a private report directory and export
`HULY_MOVEMENT_STAGE_REPORT_DIRECTORY` with its canonical absolute path. The
directory must already exist, belong to the current user, have mode `0700`, and
contain no symlink in its canonical path. Keep that same environment value for
discovery preparation and every suite, including proxy subprocesses: changing
it invalidates the prepared discovery identity. The observer is disabled when
the variable is absent.

Each native `move_issue` request writes an exclusive mode `0600` file named
`movement-<process-id>-<request-ordinal>.json`. Reports contain only allowlisted
stage names, Effect outcomes and clock-derived elapsed milliseconds; they
contain no issue identifiers, span attributes, raw errors or credentials.
Decode report content with `MovementStageReportSchema` from
`src/mcp/movement-stage-observer.ts`. A successful Effect span can return a
blocked domain result: establish movement completion from the actual tool
reply and preservation assertions, independently of stage outcomes.

Reporting has a one-second write budget and preserves the original operation
result when reporting fails. Its schema-owned status is `recorded` or
`unavailable`. A timed-out filesystem promise may finish later, so a later
report file does not overturn an unavailable status or establish completed
filesystem cleanup. Empty, malformed or unavailable reports provide no
diagnostic coverage and cannot turn a failed movement into a passing one.

Before and after each suite, capture report filenames and retain hashes for
new files. Recheck every attempted suite's report hashes in the final audit,
including failed suites. Fingerprint the observer, report parser and collector
sources with the qualification inputs; treat the growing report directory as
output rather than a changing input. Collect evidence only after verifying
the suite process has terminated. Keep report validation finite and separate
from the underlying suite outcome. Preserve this evidence before choosing a
repair; do not infer a deadline's cause from a different read-only profile.


Generated runtime fingerprints include every file under `dist` and the CLI's
`dist`, except files ending in `.tsbuildinfo`. Those files are incremental compiler
cache data, not runtime inputs, and native typechecking can update them without
changing an executable bundle. Bundle changes and every other generated artifact
still invalidate live evidence; source, configuration, lockfile and fixture/tool
dependencies remain in scope. This distinction applies prospectively and does
not establish the sole cause of any historical fingerprint drift whose original
per-file hashes were not retained.


### Reusing verified movement quality evidence

Movement qualification checks the native-prior environment before expensive preparation.
Run with an explicitly empty `NODE_OPTIONS` and `HULY_PROFILE`; the prior identity
cannot bind mutable preload/profile context. This applies to preparation and every
fixture child, rather than clearing flags only after a gate has passed.

The coordinator retains `quality-receipts.jsonl` separately from live-suite receipts.
Quality reuse requires the last matching preparation command and input fingerprint,
actual exit zero, confirmed custody, stable inputs, an intact hashed log, and unchanged
built artifacts. Inputs cover source, tests, gate tooling, configuration, patches,
installed dependency signatures and Node/platform identity. `.tsbuildinfo` is derived
compiler metadata. Only stock `integration_test_*.sh` fixture shells are excluded from
the quality identity; other helper/source/test changes invalidate it.

When quality and all five live receipts remain valid, preparation is skipped. A changed
live environment or fixture shell runs the stock fixture preflight and movement process
checks before fresh affected live evidence. The scoped preparation grant independently
revalidates the quality receipt; there is no unconditional skip-gate flag. Missing or
edited logs and failed matching quality receipts block automatic reuse. A named
`quality:` diagnostic admits a measured repair attempt while preserving the original
failed receipt. Source/dependency changes require fresh quality evidence. Existing
suite deadlines, custody and coverage thresholds remain unchanged.

This repair follows the `77f66` receipt: all401 files/5348 tests and all global99%
coverage thresholds passed, then prior preparation failed at its identity boundary
because ambient `NODE_OPTIONS` contained only a heap flag. Repeating the same quality
gate could not repair that environment mismatch. Earlier lost concurrency replies
and fixture SIGTERM cleanup races likewise require retained stage evidence and
bounded process custody, rather than another undifferentiated full campaign.

### Resident mutation response-loss probe

`scripts/integration-resident-uncertain-write.ts` qualifies one narrow boundary:
a packaged adapter sends a request to a test TLS endpoint. That endpoint forwards
exactly one `create_project` call through a second packaged adapter and its native
managed backend, then discards the confirmed response. It does not qualify
backend-owner death or every mutation fault schedule. The project operation
is idempotent; the probe separately requires exactly one dispatch and makes no
general exactly-once claim.

Compile the probe with the candidate's version define and external `ws`, then run
it under `test/resident/fixtures/reap-descendants.py --report-reaped` with one JSON argument:
`{"bundle":"/absolute/candidate/index.cjs","upstreamProtocol":"2026-07-28","responseLoss":"after-progress","evidence":"/absolute/new/private/evidence","project":{"identifier":"RTEST","name":"Unique disposable resident fixture","private":true}}`.
Choose `responseLoss` explicitly. `before-headers` discards the confirmed response
without sending HTTP headers. `after-progress` sends one schema-encoded progress
notification from the test TLS endpoint, waits until the downstream host observes
it, then truncates the response. This notification tests adapter forwarding; it
does not demonstrate a native Huly progress producer. The receipt records the
selected fault boundary. In the latter case, host stdout must contain exactly the
progress notification and no terminal response.
`renewal-loss` holds the downstream mutation response after the real managed
backend confirms creation, then returns HTTP 403 to the next lease renewal.
The fault endpoint supplies a one-second lease renewed every ten milliseconds;
production lease defaults remain unchanged. The adapter must report uncertainty
and exit without terminal output or replay. Phase evidence requires exactly one
renewal refusal after creation. This tests the packaged adapter's heartbeat
failure handling, not lease expiry or a crash of the native backend owner.
Choose `upstreamProtocol` explicitly: `2026-07-28` uses modern request metadata;
`2025-06-18` requires a checked initialize reply and initialized notification
before the native mutation. The receipt names the upstream protocol. This selects
the real managed hop; the outer fault endpoint remains synthetic.
Use an unused identifier and a unique name for each attempt. The probe currently
requires the container's local `host.docker.internal` Huly URL; authentication
stays in the usual environment/config boundary. Do not pass credentials in JSON.

The receipt requires one confirmed creation, adapter exit 1, no host terminal
bytes, the uncertainty/no-replay diagnostic, and matching fresh-client readback.
Readback is explicit fixture reconciliation, not a generic resolution of unknown
writes. After any submitted create, cleanup uses fresh readback and checks the
fixture name before deleting it. A missing or mismatched project leaves cleanup
unresolved; it never authorizes another create. Private schema-encoded phase
records distinguish submitted, confirmed, proved and cleanup outcomes. Require
supervisor exit zero and the final receipt, including the exact backend
`waitpid` exit 0 and empty managed namespace. The upstream managed adapter must
close with exit 0 before backend retirement. Retain failed attempts and
unresolved cleanup evidence.

### Discovery and issue-read campaign

`pnpm integration:discovery --plan` validates the five fixture paths for
`search_discovery`, `issue_state`, `issue_compact`, `issue_context`, and
`tool_scope`. `--run` requires the same finite timeout policy flags as movement
certification. This entrypoint uses the existing coordinator, worktree lock,
receipts, process custody and quality grants. Its preparation runs ordinary
`pnpm check-all` before any fixture writes, or verifies an unchanged successful
quality receipt. It does not select or replace the stock movement inventory.
Complete the final source freeze before launching. A failed fixture remains
blocked without a recorded diagnostic; missing replies never authorize mutation
replay. Live evidence is pending until the final integrated candidate is run.


For fixtures that need a populated project and a moved stable issue ID, first run
`pnpm integration:discovery --prepare-only --per-suite-timeout-ms 1200000`
with the final frozen candidate and an explicitly empty `NODE_OPTIONS` and
`HULY_PROFILE`. This uses the same owned preparation, custody and quality receipt
path as `--run`. Success reports `prepared-not-qualified` with every suite pending;
it creates no live-suite receipts and does not certify the candidate. Preparation
failure or unstable inputs cannot admit fixture bootstrap.

After successful preparation, bootstrap the owned disposable fixture with the
existing helpers, then capture the full live environment including
`ISSUE_STATE_PROJECT`, `ISSUE_STATE_ASSIGNEE`, `ISSUE_COMPACT_PROJECT`, and
`ISSUE_COMPACT_MOVED_ID`. Run ordinary `--run` with the same state directory and
timeout policy. It verifies the unchanged quality receipt and runs all five suites.
Quality evidence intentionally does not depend on live fixture configuration;
live receipts bind these selectors through the redacted, hashed environment
fingerprint. Never publish raw credentials, emails or fixture IDs. Changing a
selector invalidates live receipt reuse. `--prepare-only`, `--plan` and `--run`
are mutually exclusive; discovery owns its preparer and accepts no `--prepare`
override. The movement CLI options and suite inventory remain unchanged.
