#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/test-telemetry-env.sh" || exit 1

command -v jq >/dev/null
[[ -f dist/index.cjs ]]
TOOL_TIMEOUT="${TOOL_TIMEOUT:-30}"
SEARCH_TEMP="$(mktemp -d)"
trap 'rm -rf "$SEARCH_TEMP"' EXIT

for search_profile in full pinned strict; do
  search_input="$SEARCH_TEMP/$search_profile.input"
  search_output="$SEARCH_TEMP/$search_profile.output"
  search_tools=""
  search_strict=false
  [[ "$search_profile" == pinned ]] && search_tools=list_projects
  [[ "$search_profile" == strict ]] && search_tools=update_issue,get_issue,list_issues,move_issue,delete_issue && search_strict=true
  jq -nc '{jsonrpc:"2.0",id:1,method:"server/discover",params:{_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{name:"codex",version:"1.0"}}}}' > "$search_input"
  search_id=2
  for search_query in 'get issue' 'list issues' 'open issues' 'move issue' 'assign issue' 'move_issue' 'delete_issue' 'list_documents' '!!!'; do
    jq -nc --arg query "$search_query" --argjson id "$search_id" '{jsonrpc:"2.0",id:$id,method:"tools/call",params:{name:"search_tools",arguments:{query:$query},_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{name:"codex",version:"1.0"}}}}' >> "$search_input"
    search_id=$((search_id + 1))
  done
  TOOLSETS="" TOOLS="$search_tools" HULY_TOOL_MODE=proxy PROXY_OUTPUT_STRICT="$search_strict" MCP_AUTO_EXIT=true timeout "$TOOL_TIMEOUT" node dist/index.cjs < "$search_input" > "$search_output"
  jq -es '
    map(select(.id != null)) | sort_by(.id) | .[1:] |
    all(.result.isError != true) and
    all(.result.structuredContent.result.matches | length <= 5) and
    .[0].result.structuredContent.result.matches[0].name == "get_issue" and
    ([.[0:5][].result.structuredContent.result.matches | map(.name)] as $names |
      ($names[0] | index("get_issue")) != null and
      ($names[1] | index("list_issues")) != null and
      ($names[2] | index("list_issues")) != null and
      ($names[3] | index("move_issue")) != null and
      ($names[4] | index("update_issue")) != null) and
    (.[5].result.structuredContent.result.matches | length == 1) and
    (.[5].result.structuredContent.result.matches[0].description | contains("Never auto-retry an uncertain move")) and
    (.[6].result.structuredContent.result.matches[0].description | contains("cannot be undone")) and
    (.[8].result.structuredContent.result.matches | length == 0)
  ' "$search_output" >/dev/null
  if [[ "$search_profile" == strict ]]; then
    jq -es 'map(select(.id == 9))[0].result.structuredContent.result.matches | length == 0' "$search_output" >/dev/null
  fi
  printf 'Search discovery profile passed: %s\n' "$search_profile"
done
