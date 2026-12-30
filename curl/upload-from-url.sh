#!/usr/bin/env bash
set -euo pipefail

# Import a public https:// file into NSFW API's 24-hour input storage.
# Useful when you want the file downloaded, validated against a model field,
# and pinned on cdn.nsfwapi.io/inputs/... before creating a task.
# Docs: https://nsfwapi.io/docs/api/upload-file#from-a-url

API_BASE="${NSFWAPI_BASE_URL:-https://nsfwapi.io/api/v1}"
: "${NSFWAPI_KEY:?Set NSFWAPI_KEY (create one at https://nsfwapi.io/dashboard/keys)}"

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <public-https-url> [model] [field]" >&2
  echo "Example: $0 https://example.com/portrait.png seedance-2.0 reference_images" >&2
  exit 1
fi

SOURCE_URL="$1"
MODEL="${2:-}"
FIELD="${3:-}"

if [[ -n "${MODEL}" && -n "${FIELD}" ]]; then
  payload=$(jq -n --arg url "${SOURCE_URL}" --arg model "${MODEL}" --arg field "${FIELD}" \
    '{ url: $url, model: $model, field: $field }')
elif [[ -n "${MODEL}" || -n "${FIELD}" ]]; then
  echo "Error: model and field must be passed together, or both omitted." >&2
  exit 1
else
  payload=$(jq -n --arg url "${SOURCE_URL}" '{ url: $url }')
fi

response=$(curl -q -sS -w "\n%{http_code}" "${API_BASE}/files" \
  -H "Authorization: Bearer ${NSFWAPI_KEY}" \
  -H "Content-Type: application/json" \
  -d "${payload}")

http_code="${response##*$'\n'}"
body="${response%$'\n'*}"

if [[ "${http_code}" -ne 201 ]]; then
  echo "URL import failed (HTTP ${http_code}):" >&2
  echo "${body}" | jq . >&2 || echo "${body}" >&2
  exit 1
fi

echo "File imported (kept for 24 hours):"
echo "${body}" | jq .
