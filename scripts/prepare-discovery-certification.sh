#!/usr/bin/env bash
set -euo pipefail
node scripts/movement-quality-receipt.mjs --preflight
while IFS= read -r discovery_config_key; do
  unset "$discovery_config_key"
done < <(compgen -A variable HULY_)
if [[ -n "${MOVEMENT_VERIFIED_QUALITY_RECEIPT:-}" ]]; then
  node scripts/movement-quality-receipt.mjs --verify "$MOVEMENT_VERIFIED_QUALITY_RECEIPT" "$MOVEMENT_QUALITY_CHECK_TIME"
else
  pnpm check-all
fi
