#!/usr/bin/env bash
set -euo pipefail

# Text-to-image generation with Seedream 5.5 + polling until completion.
# Docs: https://nsfwapi.io/docs/models/seedream-5-5

API_BASE="${NSFWAPI_BASE_URL:-https://nsfwapi.io/api/v1}"
: "${NSFWAPI_KEY:?Set NSFWAPI_KEY (create one at https://nsfwapi.io/dashboard/keys)}"

PROMPT="${1:-a lighthouse at dusk, rain on the lens, cinematic 35mm photography}"
RESOLUTION="${2:-1k}"
ASPECT_RATIO="${3:-3:4}"

generate_uuid() {
  if command -v uuidgen >/dev/null 2>&1; then
    uuidgen
  else
    python3 -c 'import uuid; print(uuid.uuid4())'
  fi
}

IDEMPOTENCY_KEY="$(generate_uuid)"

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

echo "Creating seedream-5.5 task (Idempotency-Key: ${IDEMPOTENCY_KEY})..."
create_resp=$(curl -sS -w "\n%{http_code}" "${API_BASE}/tasks" \
  -H "Authorization: Bearer ${NSFWAPI_KEY}" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: ${IDEMPOTENCY_KEY}" \
  -d "${payload}")

http_code="${create_resp##*$'\n'}"
body="${create_resp%$'\n'*}"

if [[ "${http_code}" -ne 201 && "${http_code}" -ne 200 ]]; then
  echo "Task creation failed (HTTP ${http_code}):" >&2
  echo "${body}" | jq . >&2 || echo "${body}" >&2
  exit 1
fi

task_id=$(echo "${body}" | jq -r '.id')
cost=$(echo "${body}" | jq -r '.cost')
echo "Task accepted: ${task_id} (charged: \$${cost} USD)"

while true; do
  poll_resp=$(curl -sS -w "\n%{http_code}" "${API_BASE}/tasks/${task_id}" \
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
