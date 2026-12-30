#!/usr/bin/env bash
set -euo pipefail

# Text-to-image generation with Seedream 5.5 + polling until completion.
# Docs: https://nsfwapi.io/docs/models/seedream-5-5

API_BASE="${NSFWAPI_BASE_URL:-https://nsfwapi.io/api/v1}"
: "${NSFWAPI_KEY:?Set NSFWAPI_KEY (create one at https://nsfwapi.io/dashboard/keys)}"

PROMPT="${1:-a lighthouse at dusk, rain on the lens, cinematic 35mm photography}"
RESOLUTION="${2:-1k}"
ASPECT_RATIO="${3:-3:4}"

payload=$(jq -n \
  --arg prompt "${PROMPT}" \
  --arg resolution "${RESOLUTION}" \
  --arg aspect_ratio "${ASPECT_RATIO}" \
  '{
    model: "seedream-5.5",
    input: {
      prompt: $prompt,
      resolution: $resolution,
      aspect_ratio: $aspect_ratio,
      output_format: "png"
    }
  }')

# Keep the exact uploaded URL and request key for manual recovery.
request_dir=$(mktemp -d "${TMPDIR:-/tmp}/nsfwapi-request.XXXXXXXX")
uuidgen > "$request_dir/key" || python3 -c 'import uuid; print(uuid.uuid4())' > "$request_dir/key"
printf '%s' "$payload" > "$request_dir/body.json"
printf '%s' "$API_BASE" > "$request_dir/base-url"
echo "Saved create request: $request_dir" >&2
body=$(bash "$(dirname "$0")/submit-saved.sh" "$request_dir")

task_id=$(echo "${body}" | jq -er '.id')
cost=$(echo "${body}" | jq -r '.cost')
echo "Task accepted: ${task_id} (charged: \$${cost} USD)"

while true; do
  poll_resp=$(curl -q -sS -w "\n%{http_code}" "${API_BASE}/tasks/${task_id}" \
    -H "Authorization: Bearer ${NSFWAPI_KEY}")
  poll_code="${poll_resp##*$'\n'}"
  task_json="${poll_resp%$'\n'*}"

  if [[ "${poll_code}" -lt 200 || "${poll_code}" -ge 300 ]]; then
    echo "Polling failed (HTTP ${poll_code}):" >&2
    echo "${task_json}" | jq . >&2 || echo "${task_json}" >&2
    exit 1
  fi

  status=$(echo "${task_json}" | jq -r '.status')
  echo "  status: ${status}"

  if [[ "${status}" == "success" ]]; then
    echo "Finished! Result URLs (kept for at least 14 days):"
    echo "${task_json}" | jq '{id, model, status, cost, output}'
    exit 0
  fi

  if [[ "${status}" == "fail" ]]; then
    echo "Task failed (refunded automatically):" >&2
    echo "${task_json}" | jq '{id, status, cost, refunded, error}' >&2
    exit 1
  fi

  sleep 3
done
