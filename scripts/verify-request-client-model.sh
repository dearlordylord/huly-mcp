#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

model=quint-specs/request-client-lease.qnt
source=$(awk '/^\/\/ Models: / { print $3 }' "$model")
expected=$(awk '/^\/\/ Model source SHA256: / { print $5 }' "$model")
actual=$(sha256sum "$source" | cut -d ' ' -f 1)
if [[ "$actual" != "$expected" ]]; then
  echo "Review $model against $source and update the source SHA256 after checking the transitions." >&2
  exit 1
fi

exec pnpm exec quint test quint-specs/request-client-lease_test.qnt --backend=typescript
