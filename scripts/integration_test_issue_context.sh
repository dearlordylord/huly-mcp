#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/test-telemetry-env.sh" || exit 1
source "$(dirname "${BASH_SOURCE[0]}")/packed-cli-test-helpers.sh"
CONTEXT_TMP=$(mktemp -d)
chmod 700 "$CONTEXT_TMP"
prepare_packed_cli "$CONTEXT_TMP"
printf -v SOURCE 'C%04X' "$RANDOM"
printf -v TARGET 'D%04X' "$RANDOM"
ISSUES='[]'; PROJECT_IDS='[]'; RECORD_IDS='[]'; RECORDS='[]'; TEAMSPACE=''; DOCUMENT=''; UNRESOLVED=false
ledger() {
  local snapshot
  snapshot=$(jq -nc --arg directory "$CONTEXT_TMP" --arg stage "$1" --arg tool "$2" --argjson issues "$ISSUES" --argjson projects "$PROJECT_IDS" --argjson records "$RECORD_IDS" --argjson owned "$RECORDS" --arg teamspace "$TEAMSPACE" --arg document "$DOCUMENT" --argjson unresolved "$UNRESOLVED" '{directory:$directory,snapshot:{stage:$stage,tool:$tool,unresolvedCreation:$unresolved,issueIds:$issues,projectIds:$projects,componentIds:[],milestoneIds:[],documentIds:([$document]|map(select(length>0))),teamspaceIds:([$teamspace]|map(select(length>0))),referenceIds:$records,records:$owned,tagIdsUnreturned:false,referencePartialIdsUnobservable:false}}')
  node scripts/run-bundled.mjs scripts/integration-issue-tree-ledger.ts "$snapshot"
}
cleanup() {
  local status=$? cleanup_status=0
  ledger cleanup context_cleanup || cleanup_status=1
  timeout --signal=KILL 120 node scripts/run-bundled.mjs scripts/integration-issue-tree-cleanup.ts "$(jq -nc --argjson issues "$ISSUES" --argjson projects "$PROJECT_IDS" --arg document "$DOCUMENT" --arg teamspace "$TEAMSPACE" --argjson records "$RECORD_IDS" --argjson unresolved "$UNRESOLVED" '{mode:"cleanup",input:{issueIds:$issues,projectIds:$projects,unresolvedCreation:$unresolved,documentIds:([$document]|map(select(length>0))),teamspaceIds:([$teamspace]|map(select(length>0))),recordIds:$records}}')" || cleanup_status=1
  trap - EXIT
  if (( status != 0 )); then exit "$status"; fi
  exit "$cleanup_status"
}
trap cleanup EXIT
mcp() {
  local reply
  reply=$(timeout 80 node scripts/run-bundled.mjs scripts/integration-mcp-call-main.ts "$1" "$2")
  jq -er 'select(.result.isError!=true and .error==null) | .result.content[0].text' <<<"$reply"
}
for project in "$SOURCE" "$TARGET"; do
  UNRESOLVED=true; ledger intent create_project
  mcp create_project "$(jq -nc --arg identifier "$project" '{identifier:$identifier,name:("Complete tree " + $identifier)}')" >/dev/null
  id=$(node scripts/run-bundled.mjs scripts/integration-issue-tree-cleanup.ts "$(jq -nc --arg project "$project" '{mode:"capture-project",identifier:$project,name:("Complete tree " + $project)}')" | jq -er .projectId)
  PROJECT_IDS=$(jq -nc --argjson ids "$PROJECT_IDS" --arg id "$id" '$ids+[$id]'); UNRESOLVED=false; ledger acknowledged create_project
done
create() {
  UNRESOLVED=true; ledger intent create_issue
  CREATED=$(mcp create_issue "$(jq -nc --arg project "$SOURCE" --arg parent "$1" --arg title "$2" '{project:$project,title:$title,description:"Full issue context description"} + (if $parent=="" then {} else {parentIssue:$parent} end)')" | jq -er .issueId)
  ISSUES=$(jq -nc --argjson ids "$ISSUES" --arg id "$CREATED" '$ids+[$id]'); UNRESOLVED=false; ledger acknowledged create_issue
}
create '' 'Context root'; ROOT="$CREATED"
create "$ROOT" 'Context child A'; CHILD_A="$CREATED"
create "$ROOT" 'Context child B'; CHILD_B="$CREATED"
create '' 'Context blocker'; BLOCKER="$CREATED"
create '' 'Context blocked'; BLOCKED="$CREATED"
for relation in 'is-blocked-by' 'blocks' 'relates-to'; do
  target="$BLOCKER"; [[ "$relation" != blocks ]] || target="$BLOCKED"
  mcp add_issue_relation "$(jq -nc --arg project "$SOURCE" --arg issue "$ROOT" --arg target "$target" --arg type "$relation" '{project:$project,issueIdentifier:$issue,targetIssue:$target,relationType:$type}')" >/dev/null
done
mcp add_issue_relation "$(jq -nc --arg project "$SOURCE" --arg issue "$ROOT" --arg target "$CHILD_B" '{project:$project,issueIdentifier:$issue,targetIssue:$target,relationType:"blocks"}')" >/dev/null
UNRESOLVED=true; ledger intent create_teamspace
TEAMSPACE=$(mcp create_teamspace '{"name":"Context certification documents"}' | jq -er .id); UNRESOLVED=false; ledger acknowledged create_teamspace
UNRESOLVED=true; ledger intent create_document
DOCUMENT=$(mcp create_document "$(jq -nc --arg teamspace "$TEAMSPACE" '{teamspace:$teamspace,title:"Context specification",content:"Full supporting document"}')" | jq -er .id); UNRESOLVED=false; ledger acknowledged create_document
mcp link_document_to_issue "$(jq -nc --arg project "$SOURCE" --arg issue "$ROOT" --arg teamspace "$TEAMSPACE" --arg document "$DOCUMENT" '{project:$project,issueIdentifier:$issue,teamspace:$teamspace,document:$document}')" >/dev/null
for index in 1 2 3; do
  UNRESOLVED=true; ledger intent add_comment
  COMMENT=$(mcp add_comment "$(jq -nc --arg project "$SOURCE" --arg issue "$ROOT" --arg body "Context discussion $index" '{project:$project,issueIdentifier:$issue,body:$body}')" | jq -er .commentId)
  RECORDS=$(jq -nc --argjson records "$RECORDS" --arg id "$COMMENT" --arg owner "$ROOT" '$records+[{kind:"comment",id:$id,ownerId:$owner}]')
  UNRESOLVED=false; ledger acknowledged add_comment
done
read_context() {
  timeout 80 node scripts/run-bundled.mjs scripts/integration-issue-context-read.ts "$(jq -nc --arg mode "$1" --arg project "$2" --arg issue "$ROOT" --argjson limit "$3" '{mode:$mode,parameters:{project:$project,identifier:$issue,commentLimit:$limit,childLimit:$limit,relationLimit:$limit}}')"
}
timeout 80 node scripts/run-bundled.mjs scripts/integration-issue-context-order.ts "$ROOT"
for mode in native proxy; do
  result=$(read_context "$mode" "$SOURCE" 20)
  jq -e --arg root "$ROOT" --arg blocked "$BLOCKED" --arg blocker "$BLOCKER" --arg document "$DOCUMENT" '.result | .issue.issueId==$root and (.comments.items|length)==3 and (.children.items|length)==2 and any(.relations.blocks.items[];._id==$blocked) and any(.relations.blockedBy.items[];._id==$blocker) and any(.relations.documents.items[];._id==$document)' >/dev/null <<<"$result"
  truncated=$(read_context "$mode" "$SOURCE" 1)
  jq -e '.result | .comments.hasMore and .children.hasMore and .comments.limit==1 and .children.limit==1 and (.comments.items|length)==1 and (.comments.items[0].body|contains("Context discussion 3"))' >/dev/null <<<"$truncated"
done
timeout 80 "$HULY_PREPARED_CLI" issues context "$SOURCE" "$ROOT" --comment-limit 1 --child-limit 1 --json | jq -e '.comments.hasMore and .children.hasMore' >/dev/null
human=$(timeout 80 "$HULY_PREPARED_CLI" issues context "$SOURCE" "$ROOT" --comment-limit 1 --child-limit 1)
[[ "$human" == *'Comments (1 shown, limit 1, more available)'* && "$human" == *'Context discussion 3'* ]]
moved=$(mcp move_issue "$(jq -nc --arg issue "$ROOT" --arg target "$TARGET" '{issue:$issue,destination:{project:$target}}')")
jq -e '.outcome=="completed"' >/dev/null <<<"$moved"
for mode in native proxy; do
  read_context "$mode" "$SOURCE" 20 | jq -e --arg project "$TARGET" '.result | .issue.project==$project and (.children.items|length)==2 and (.comments.items|length)==3' >/dev/null
done
timeout 80 "$HULY_PREPARED_CLI" issues context "$SOURCE" "$ROOT" --json | jq -e --arg target "$TARGET" '.issue.project==$target and (.children.items|length)==2' >/dev/null
printf 'PASS: populated, truncated and moved issue context; native/proxy structured results, inverse blocks, CLI JSON/human\n'
