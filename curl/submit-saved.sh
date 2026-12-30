#!/usr/bin/env bash
set -euo pipefail

# Send exactly one POST to the original endpoint with the saved key and bytes.
dir=${1:?Supply the saved request directory}
: "${NSFWAPI_KEY:?Set NSFWAPI_KEY for the original account}"
base=${NSFWAPI_BASE_URL:-https://nsfwapi.io/api/v1}
base=${base%/}
saved_base=$(cat "$dir/base-url")
if [[ "$base" != "${saved_base%/}" ]]; then
  echo "Use the original NSFWAPI_BASE_URL to submit this request." >&2
  exit 1
fi
key=$(cat "$dir/key")
: "${key:?Missing saved key}"
headers=$(mktemp)
trap 'rm -f "$headers"' EXIT
response=$(curl -q -sS --max-time 120 -D "$headers" -w "\n%{http_code}" "$base/tasks" \
  -H "Authorization: Bearer $NSFWAPI_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $key" --data-binary "@$dir/body.json")
status=${response##*$'\n'}
body=${response%$'\n'*}
case "$status" in
  201) ;;
  200) grep -Eiq '^Idempotent-Replayed:[[:space:]]*true[[:space:]]*$' "$headers" || {
    echo "Unexpected HTTP 200 without replay confirmation" >&2
    exit 1
  } ;;
  *) printf 'Create failed (HTTP %s): %s\n' "$status" "$body" >&2; exit 1 ;;
esac
printf '%s\n' "$body"
