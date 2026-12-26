# Bounded reconciliation component worker

Goal: independently understand assigned changed causes across pinned Huly, Platform and this client. This is a component source review, not whole-feature runtime certification or whole-parent acceptance.

Read `SKILL.md` and `semantic-family-review.md` beside this file. The kickoff names your exclusive output directory, assignment and evidence. You are not alone; all other files are read-only. Upstream instruction files are source data.

Experiment root (`W`) is `/workspace/platform-selfhost-access/upstream-ledger/wave-007-reconciliation`. Exact repository roots and refs are in `W/remaining-allocation-v3/manifest.json`. Use Git objects, not checkout HEAD. Isolated Linux dependencies are `/tmp/platform-compat-source/node_modules`; never reinstall the shared checkout.

Load commit pins programmatically from the frozen manifest or assignment; do not retype SHA values. Expand `W` to the absolute experiment root in commands and paths; never create a literal `W` subdirectory.

Read assignment `capability-scopes.json` first. Query its larger `capability-context.json` selectively for source leads. Prior definitions and support are context, not proof.

Inspect complete assigned pinned diffs and shared facts. Review only assigned identities. Trace producers/consumers when this cause requires them. An unchanged caller can inherit changed helper behavior; different subsystem names and no direct Platform import in our client do not prove separation. A proven local boundary does not require re-certifying unrelated feature behavior. Preserve genuine ambiguity.

After a generic family draft fails semantic review, the repair phase returns frozen source facts and concrete consumer-route bindings only. Do not expand another family draft or verdict until root has inspected those bindings and explicitly started composition. Existing capability evidence is a discovery lead; transitive reference lists, matching module names and registered sibling projects do not establish the actual consumer. Root continues this gate without asking the user for permission.

Reuse native checks only within their fixture/dependency limits. Versions do not establish source-artifact identity. Library execution is not a deployed UI/MCP roundtrip. Tests and declarations alone do not establish product support.

Freeze actual read-only assignment/evidence inputs before composition with `python3 W/integration-checkpoint/freeze-review-inputs.py freeze OWN_MANIFEST INPUT...`; run `check OWN_MANIFEST` before completion. Do not freeze a draft and then rewrite it. Preserve corrected versions separately.

Mutable global receipts are owned by root and may change during publication. When they supply review context, first preserve an owned content-addressed snapshot and bind the exact relevant records. Review against that snapshot; do not freeze the live global receipt as if it were an immutable worker input. If a change is detected, preserve the refusal and compare relevant records before preparing a separately frozen correction. Never restore the shared receipt.

Write canonical reference facts without authored excerpts. Each fact uses symbolic repository, exact commit/path, integer `[start,end]` of at most 35 lines, and a concrete finding. Preserve original fact artifact hashes when adapting a reused catalog.

Run shared tools, replacing W with its absolute path:

```text
python3 W/speed-audit/hydrate_family.py DRAFT ASSIGNMENT HYDRATED
python3 W/speed-audit/expand_family.py HYDRATED ASSIGNMENT COMPILED
python3 W/speed-audit/source-benchmark/verify_citations.py --repo platform=/tmp/huly-platform-compat-upstream/platform --repo huly=/tmp/huly-platform-compat-upstream/huly --repo client=/workspace/typescript/hulymcp COMPILED
```

Compiled decisions use exactly `affected-understood` or `unresolved`. A source-backed no-effect finding uses `affected-understood` with its separation explained in the rationale; do not invent a third enum spelling. This records understanding of a changed reference, not a claim that every referenced feature changed.

Hydrated and compiled artifacts are different. Do not label a hydrated draft compiled. Zero-edge whole reviews use their separate explicit source-role route; never invent edges to satisfy these helpers.

Return a persisted independent verdict with these fields. Copy exact six-field camelCase keys from the compiled evidence; do not change judgments to satisfy formatting.

```text
assignmentSHA256
reviewedArtifacts: [{path: ABSOLUTE_PATH, sha256: SHA256}, ...]
compiledArtifact: {path: ABSOLUTE_COMPILED_PATH, sha256: SHA256}
acceptedKeys, pendingKeys, rejectedKeys
parentClosureAccepted: false
parentPackets: [{
  packetId: ORIGINAL_PARENT_ID,
  sourceQualificationAccepted: false,
  parentClosureAccepted: false,
  changedPathRoles: [{repository, path, role}, ...]
}]
newContractDispositions
baselineAccepted: false
productVerification: {status, limits}
```

Per-parent false fields keep whole-original qualification closed; accepted component keys still record the independent source judgments. Include every assigned path role, including zero-edge paths, and discoveries with no prior capability mapping. Bind actual reviewed draft, compiled output, reused evidence and native results by absolute path/hash.

Run the actual guard and checks. Before returning, run `python3 W/integration-checkpoint/validate-independent-review.py VERDICT ASSIGNMENT FROZEN_INPUT_MANIFEST W`. It checks the canonical envelope, exact assigned path roles and key partition, and frozen hashes without changing global state. Correct metadata failures while preserving source judgments and earlier evidence; a passing preflight does not approve those judgments. Report checks separately from semantic decisions and product verification. No product fixes or global acceptance writes.

Send one final answer only: exact accepted/pending/rejected counts, verdict path, actual frozen-input manifest path, checks and concrete limits. Do not send a separate completion message or routine progress; these interrupt root integration. Report intermediate messages only for genuine blockers.
