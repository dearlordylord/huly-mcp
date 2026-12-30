---
"@firfi/huly-mcp": minor
---

`get_tool_schema` now returns the exact input schema and full tool metadata by default, omitting `outputSchema`. Pass `includeOutputSchema: true` to retrieve the complete registered output schema. Refresh cached tool definitions by starting a new client session. Native tool definitions and `invoke_tool` result contracts are unchanged.
