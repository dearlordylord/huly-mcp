#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/test-telemetry-env.sh" || exit 1
source "$(dirname "${BASH_SOURCE[0]}")/integration-mcp-adapter.sh"
: "${ISSUE_COMPACT_PROJECT:?Set ISSUE_COMPACT_PROJECT to the final certification fixture project}"
CLI=(node packages/huly-cli/dist/index.cjs)
ARGS=$(jq -nc --arg project "$ISSUE_COMPACT_PROJECT" '{project:$project,limit:200}')
project_compact() {
  jq -Sc '[.[] | {issueId,identifier,title,status} + (if .priority == null then {} else {priority} end) + (if .assignee == null then {} else {assignee} end)]'
}
for state in omitted open closed all; do
  CALL_ARGS="$ARGS"
  CLI_FILTERS=()
  if [[ "$state" != omitted ]]; then
    CALL_ARGS=$(jq -c --arg state "$state" '.+{state:$state}' <<<"$ARGS")
    CLI_FILTERS=(--state "$state")
  fi
  FULL=$(movement_mcp_call list_issues "$(jq -c '.+{view:"summary"}' <<<"$CALL_ARGS")")
  SHORT=$(movement_mcp_call list_issues "$(jq -c '.+{view:"compact"}' <<<"$CALL_ARGS")")
  CLI_ROWS=$("${CLI[@]}" issues list --project "$ISSUE_COMPACT_PROJECT" --limit 200 "${CLI_FILTERS[@]}" --view compact --json)
  [[ "$(project_compact <<<"$FULL")" == "$(jq -Sc . <<<"$SHORT")" ]]
  [[ "$(jq -Sc . <<<"$SHORT")" == "$(jq -Sc . <<<"$CLI_ROWS")" ]]
done
: "${ISSUE_COMPACT_MOVED_ID:?Set ISSUE_COMPACT_MOVED_ID to a stable issue ID moved into the fixture project}"
DETAIL=$(movement_mcp_call get_issue "$(jq -nc --arg project "$ISSUE_COMPACT_PROJECT" --arg identifier "$ISSUE_COMPACT_MOVED_ID" '{project:$project,identifier:$identifier}')")
jq -e --arg id "$ISSUE_COMPACT_MOVED_ID" --arg identifier "$(jq -r '.identifier' <<<"$DETAIL")" \
  'any(.[]; .issueId == $id and .identifier == $identifier)' >/dev/null <<<"$SHORT"
HUMAN=$("${CLI[@]}" issues list --project "$ISSUE_COMPACT_PROJECT" --view compact)
grep -q identifier <<<"$HUMAN"
grep -q status <<<"$HUMAN"
HELP=$("${CLI[@]}" issues list --help)
grep -q -- '--view' <<<"$HELP"
printf 'PASS: compact MCP/CLI exact projection, state composition, human help and moved stable ID\n'
