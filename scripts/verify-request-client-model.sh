#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

model=formal/RequestClientLease.tla
source=$(awk '/^\\\* Models: / { print $3 }' "$model")
expected=$(awk '/^\\\* Model source SHA256: / { print $5 }' "$model")
actual=$(sha256sum "$source" | cut -d ' ' -f 1)
if [[ "$actual" != "$expected" ]]; then
  echo "Review $model against $source and update the source SHA256 after checking the transitions." >&2
  exit 1
fi

jar_dir=${TLC_CACHE_DIR:-"${XDG_CACHE_HOME:-$HOME/.cache}/huly-mcp/tlc"}
mkdir -p "$jar_dir"
jar_dir=$(cd "$jar_dir" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if [[ ! -f "$jar_dir/tla2tools.jar" ]]; then
  curl --fail --silent --show-error --location --retry 2 \
    https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar \
    --output "$work/tla2tools.jar"
  (cd "$work" && sha256sum --check "$OLDPWD/formal/tla2tools.sha256")
  mv "$work/tla2tools.jar" "$jar_dir/tla2tools.jar"
fi
(cd "$jar_dir" && sha256sum --check "$OLDPWD/formal/tla2tools.sha256")

run_tlc() {
  local config=$1 expected_invariant=${2-} log="$work/$1.log" status=0
  java -XX:+UseParallelGC -cp "$jar_dir/tla2tools.jar" tlc2.TLC \
    -workers 1 -metadir "$work/$config" -config "formal/RequestClientLease_$config.cfg" "$model" \
    >"$log" 2>&1 || status=$?
  if [[ -z "$expected_invariant" ]]; then
    if [[ "$status" -ne 0 ]]; then
      cat "$log" >&2
      return 1
    fi
  elif [[ "$status" -ne 12 ]] || ! grep -Fq "Error: Invariant $expected_invariant is violated." "$log"; then
    cat "$log" >&2
    return 1
  fi
  printf '%s\n' "$config"
  grep -E '^Model checking completed|^Error: Invariant|^[0-9]+ states generated' "$log"
}

run_tlc Fixed
run_tlc BuggyAcquire OneOwnerPerAcquiredLease
run_tlc BuggyClose CloseSingleFlight
