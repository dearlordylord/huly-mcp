#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/test-telemetry-env.sh" || exit 1
source "$(dirname "${BASH_SOURCE[0]}")/integration-mcp-adapter.sh"
: "${ISSUE_STATE_PROJECT:?Set ISSUE_STATE_PROJECT to the final certification fixture project}"
CLI=(node packages/huly-cli/dist/index.cjs)
PROJECT="$ISSUE_STATE_PROJECT"
ARGS=$(jq -nc --arg project "$PROJECT" '{project:$project,limit:200}')
canonical_issue_rows() {
  jq -Sc 'sort_by([.modifiedOn,.issueId])'
}
assert_modified_on_descending() {
  jq -e 'all(.[]; (.modifiedOn|type)=="number") and ([.[].modifiedOn] == ([.[].modifiedOn]|sort|reverse))' >/dev/null
}
for selection in open closed assigned-open; do
  STATE=open
  CATEGORIES=(UnStarted ToDo Active)
  CALL_ARGS="$ARGS"
  CLI_FILTERS=()
  if [[ "$selection" == closed ]]; then STATE=closed; CATEGORIES=(Won Lost); fi
  if [[ "$selection" == assigned-open ]]; then
    : "${ISSUE_STATE_ASSIGNEE:?Set ISSUE_STATE_ASSIGNEE to the fixture assignee}"
    CALL_ARGS=$(jq -c --arg assignee "$ISSUE_STATE_ASSIGNEE" '.+{assignee:$assignee}' <<<"$ARGS")
    CLI_FILTERS=(--assignee "$ISSUE_STATE_ASSIGNEE")
  fi
  REF='[]'
  for category in "${CATEGORIES[@]}"; do
    ROWS=$(movement_mcp_call list_issues "$(jq -c --arg category "$category" '.+{statusCategory:$category}' <<<"$CALL_ARGS")")
    REF=$(jq -nc --argjson left "$REF" --argjson right "$ROWS" '$left+$right')
  done
  REF=$(jq -Sc 'sort_by(.modifiedOn)|reverse|.[0:200]' <<<"$REF")
  jq -e 'length > 0' >/dev/null <<<"$REF"
  MCP=$(movement_mcp_call list_issues "$(jq -c --arg state "$STATE" '.+{state:$state}' <<<"$CALL_ARGS")")
  CLI_ROWS=$("${CLI[@]}" issues list --project "$PROJECT" --state "$STATE" --limit 200 "${CLI_FILTERS[@]}" --json)
  printf 'Checking %s issue rows and descending modification time\n' "$selection"
  assert_modified_on_descending <<<"$MCP"
  assert_modified_on_descending <<<"$CLI_ROWS"
  [[ "$(canonical_issue_rows <<<"$MCP")" == "$(canonical_issue_rows <<<"$REF")" ]]
  [[ "$(canonical_issue_rows <<<"$CLI_ROWS")" == "$(canonical_issue_rows <<<"$REF")" ]]
done
ALL=$(movement_mcp_call list_issues "$(jq -c '.+{state:"all"}' <<<"$ARGS")")
LEGACY=$(movement_mcp_call list_issues "$ARGS")
assert_modified_on_descending <<<"$ALL"
assert_modified_on_descending <<<"$LEGACY"
[[ "$(canonical_issue_rows <<<"$ALL")" == "$(canonical_issue_rows <<<"$LEGACY")" ]]
for state in open closed all; do
  if "${CLI[@]}" issues list --project "$PROJECT" --state "$state" --status-category Active --json >/dev/null 2>&1; then
    printf 'FAIL: accepted conflicting state selector %s\n' "$state" >&2
    exit 1
  fi
done
HELP=$("${CLI[@]}" issues list --help)
grep -q -- '--state' <<<"$HELP"
printf 'PASS: issue state MCP/CLI equivalence and selector rejection\n'
