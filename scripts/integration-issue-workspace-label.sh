#!/usr/bin/env bash
set -euo pipefail
# Supply disposable issues and a unique label. This run removes that label attachment.
project=${1:?project required}
identifier=${2:?issue identifier required}
other_project=${3:?second project required}
label=${4:?unique label required}
call() {
  node scripts/run-bundled.mjs scripts/integration-mcp-call-main.ts "$1" "$2" |
    jq -er '.result | if .isError then error("MCP tool failed") else .content[0].text | fromjson end'
}
args=$(jq -nc --arg project "$project" --arg identifier "$identifier" --arg label_title "$label" '{project:$project,identifier:$identifier,label:$label_title}')
get_args=$(jq -nc --arg project "$project" --arg identifier "$identifier" '{project:$project,identifier:$identifier}')
all_args=$(jq -nc --arg project "$project" '{project:$project}')
list_args=$(jq -nc --arg project "$project" --arg label_title "$label" '{project:$project,label:$label_title}')
other_args=$(jq -nc --arg project "$other_project" --arg label_title "$label" '{project:$project,label:$label_title}')
node scripts/run-bundled.mjs scripts/integration-issue-workspace-label-fixture.ts "$project" "$identifier" "$label"
contains_label() { jq -e --arg label_title "$label" '.labels | any(.title == $label_title)' >/dev/null; }
wait_for_label() {
  for attempt in 1 2 3 4 5; do
    if call get_issue "$get_args" | contains_label; then return 0; fi
    sleep 1
  done
  return 1
}
wait_for_label
call list_issues "$all_args" | jq -e --arg identifier "$identifier" --arg label_title "$label" 'any(.identifier == $identifier and (.labels | any(.title == $label_title)))' >/dev/null
call list_issues "$list_args" | jq -e --arg identifier "$identifier" 'any(.identifier == $identifier)' >/dev/null
call list_issues "$other_args" | jq -e 'length == 0' >/dev/null
call add_issue_label "$args" | jq -e '.labelAdded == false' >/dev/null
call remove_issue_label "$args" | jq -e '.labelRemoved == true' >/dev/null
for attempt in 1 2 3 4 5; do
  if call get_issue "$get_args" | jq -e --arg label_title "$label" '.labels | all(.title != $label_title)' >/dev/null; then
    echo 'PASS workspace label reads, filter isolation, idempotent addition and removal'
    exit 0
  fi
  sleep 1
done
echo 'FAIL workspace label persisted after removal' >&2
exit 1
