# Portable reconciliation baseline

`portable-baseline.json.gz` contains the reference state for upstream reconciliation.
Its evidence references resolve to compressed objects under `evidence/objects/`.
`reference-map.json` maps source evidence paths and hashes to those objects.
`evidence-index.md` provides readable links for the findings register.

To verify the archive and replay `advance`, `check`, and isolated `accept`, run
this command from the repository root:

```bash
node scripts/upstream-reconciliation/portable-check.mjs /path/to/config.json
```

The configured source trees must match the commits and tracked files pinned in the
baseline. Their checkout paths can differ. Use the reference map to verify original
and packaged hashes where an evidence object contains redacted content.
