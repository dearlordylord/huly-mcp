# Feature support matrix

[Download the CSV](feature-matrix.csv). It contains 3,846 capability mappings from the accepted reconciliation receipt in the [portable baseline archive](baseline-v4/portable-baseline.json.gz). Its source receipt SHA-256 is `85fe762a87f4a60c5ca9a2e0ee5af5b81614f5a3060ea0cfb70aeaf97a9795bd`, recorded in the [portable manifest](baseline-v4/manifest.json). Each row is one recorded behavior mapping, not one distinct product feature.

The Huly, Platform, and client columns repeat the receipt’s source-support statuses. They do not certify deployed behavior. `excluded` marks an exact behavior as outside that product’s scope; `absent` means no implementation for that exact behavior was found. `partial` means only the part or condition described by the behavior and rationale is present. The CSV does not reinterpret individual rows. Use the behavior column for scope; the full portable baseline also includes each mapping’s rationale and source references.

Verification is recorded separately from source support. `pending` means the behavior has not been fully qualified at its recorded scope; positive checks of individual paths may still exist. `passed`, `failed`, and `not-applicable` retain the receipt's recorded result or applicability. Multiple rows can describe the same underlying defect, so failed rows are not a count of distinct bugs.

See the [findings register](findings.md) for reproduced failures and source-only suspicions, and the [functional checkpoint](functional-checkpoint.md) for what the live checks did and did not verify.

See the [persistence verification](persistence-verification.json) for public source URLs, pinned commits, the isolated replay, final executable hashes and worktree cleanup evidence.
