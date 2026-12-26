# Open finding: Platform Pending meeting minutes break client reads

The client cannot read a Pending meeting created by Platform's Office interface. Both the CLI and MCP reject the resulting output. No product fix is included in this investigation.

On Platform 0.7.445, workspace `mcpcompatibility`, the visible `Meeting Room 1 → Start meeting` control created meeting minutes `6b29a17429d89a0c2a4ecb21`. A fresh browser page reopened the saved document and displayed `Status: Pending`; an independent SDK read returned numeric `status: 2`. Recording and transcription remained `Not started` in the interface; successful media connection was not tested.

Before creation, the public CLI list returned `[]`. After creation:

| Public entrypoint | Result |
| --- | --- |
| `office meeting-minutes list --json` | Exit 70, `INTERNAL_ERROR`, invalid tool output |
| `office meeting-minutes get 6b29a17429d89a0c2a4ecb21 --json` | Exit 70, `INTERNAL_ERROR`, invalid tool output |
| `list_meeting_minutes` | `isError: true`, `Tool list_meeting_minutes produced invalid output` |
| `get_meeting_minutes` | `isError: true`, `Tool get_meeting_minutes produced invalid output` |

Client source is pinned at `affd8ff2bfe6330badc1e5d3a4f78e76dba285ae`. Its status map contains only Active/Finished, and its required output field accepts only `active`/`finished`. The actual complete summary mapper applied to the SDK-read record produces `status: undefined`; the actual output schema rejects that field. Changing only status on in-memory copies to Active or Finished makes the complete summary pass. The saved Pending record was not modified.

The generic enum scan discovered this mismatch without a supplied feature name. Platform also declares Scheduled=7, which the isolated client normalizer does not map; a real Scheduled document was not created. Both additional enum values already exist at the historical Platform pin, so this is an existing compatibility gap rather than a newly introduced advance change.

Pinned Huly source declares Active/Finished and creates ordinary meeting minutes with Active. This investigation does not certify a latest Huly deployment. The practical demonstrated failure is that a Pending record created normally in Platform makes its get operation and a list containing it fail.

Evidence and executable checks are in `/workspace/platform-selfhost-access/upstream-ledger/wave-007-reconciliation/pending-minutes-live/`: `native-ui.json`, `raw-minutes.json`, `public-result.json`, `diagnosis.json`, and `verified-result.json`. `verify.cjs` checks these results and their relationships. `public-reads.cjs` repeats the public reads after sourcing the separate Platform environment and unsetting `HULY_TOKEN`/`HULY_PROFILE`. `diagnose.mjs` runs under the isolated checkout's `tsx` and uses the same ESM Effect runtime as its schema modules; mixing CJS and ESM Effect instances caused earlier harness-only errors.

This case is complete as a reproduced finding. Full reconciliation, the Scheduled live case, and product remediation remain separate work.
