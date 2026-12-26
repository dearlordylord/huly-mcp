# Portable accepted reconciliation baseline

This archive contains the accepted 2026-12-26 source reconciliation: 3,846 capability mappings and 304 reviewed packets. The compressed JSON state is `portable-baseline.json.gz`. Its evidence references resolve to the content-addressed compressed objects under `evidence/objects/`.

`reference-map.json` binds each original evidence path and hash to its packaged object. `evidence-index.md` provides readable anchors for the findings register. Nine Gitleaks `generic-api-key` spans were replaced in packaged copies only. The original external evidence was not modified; both original and packaged hashes are recorded. The pre-compression scan covers every original source file included in this package and the accepted baseline. The post-redaction scan records the unpacked archive result.

To verify this archive and replay a no-change `advance`, `check` and isolated `accept` from the repository root, run:

```bash
node scripts/upstream-reconciliation/portable-check.mjs /path/to/config.json
```

The configured source trees must resolve to the pinned commits and tracked files in the baseline. Their checkout paths may differ from the original machine.
