#!/usr/bin/env bash
set -euo pipefail

# Check account USD balance and this API key's spending limit/usage.
# Docs: https://nsfwapi.io/docs/api/get-balance

API_BASE="${NSFWAPI_BASE_URL:-https://nsfwapi.io/api/v1}"
: "${NSFWAPI_KEY:?Set NSFWAPI_KEY (create one at https://nsfwapi.io/dashboard/keys)}"

response=$(curl -q -sS -w "\n%{http_code}" "${API_BASE}/balance" \
  -H "Authorization: Bearer ${NSFWAPI_KEY}")

http_code="${response##*$'\n'}"
body="${response%$'\n'*}"

if [[ "${http_code}" -lt 200 || "${http_code}" -ge 300 ]]; then
  echo "Request failed (HTTP ${http_code}):" >&2
  echo "${body}" | jq . >&2 || echo "${body}" >&2
  exit 1
fi

echo "${body}" | jq .
