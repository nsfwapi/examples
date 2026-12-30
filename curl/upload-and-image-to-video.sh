#!/usr/bin/env bash
set -euo pipefail

# Upload a local reference image via POST /api/v1/files (multipart/form-data),
# then create a Seedance 2.0 image-to-video task and poll until completion.
# Docs:
#   - https://nsfwapi.io/docs/api/upload-file
#   - https://nsfwapi.io/docs/models/seedance-2-0

API_BASE="${NSFWAPI_BASE_URL:-https://nsfwapi.io/api/v1}"
: "${NSFWAPI_KEY:?Set NSFWAPI_KEY (create one at https://nsfwapi.io/dashboard/keys)}"

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <local-image-path> [prompt] [duration-seconds]" >&2
  exit 1
fi

IMAGE_PATH="$1"
PROMPT="${2:-the camera pushes in slowly with natural motion and soft cinema lighting}"
DURATION="${3:-5}"

if [[ ! -f "${IMAGE_PATH}" ]]; then
  echo "File not found: ${IMAGE_PATH}" >&2
  exit 1
fi

echo "1/3 Uploading ${IMAGE_PATH} to /api/v1/files (validated for seedance-2.0 image_urls)..."
# Note: in multipart/form-data, send `model` and `field` BEFORE `file`.
upload_resp=$(curl -q -sS -w "\n%{http_code}" "${API_BASE}/files" \
  -H "Authorization: Bearer ${NSFWAPI_KEY}" \
  -F "model=seedance-2.0" \
  -F "field=image_urls" \
  -F "file=@${IMAGE_PATH}")

upload_code="${upload_resp##*$'\n'}"
upload_body="${upload_resp%$'\n'*}"

if [[ "${upload_code}" -ne 201 ]]; then
  echo "Upload failed (HTTP ${upload_code}):" >&2
  echo "${upload_body}" | jq . >&2 || echo "${upload_body}" >&2
  exit 1
fi

file_id=$(echo "${upload_body}" | jq -er '.id')
file_url=$(echo "${upload_body}" | jq -r '.url')
expires_at=$(echo "${upload_body}" | jq -r '.expires_at')
echo "Uploaded: ${file_id}"
echo "  url:        ${file_url}"
echo "  expires_at: ${expires_at} (24h TTL)"

payload=$(jq -n \
  --arg prompt "${PROMPT}" \
  --arg image_url "${file_url}" \
  --argjson duration "${DURATION}" \
  '{
    model: "seedance-2.0",
    input: {
      prompt: $prompt,
      image_urls: [$image_url],
      duration: $duration,
      resolution: "720p",
      generate_audio: true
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

echo "3/3 Polling task (videos typically take 1-4 minutes; consider webhooks in production)..."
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
    echo "Video ready!"
    echo "${task_json}" | jq '{id, model, status, cost, output}'
    exit 0
  fi

  if [[ "${status}" == "fail" ]]; then
    echo "Task failed (refunded automatically):" >&2
    echo "${task_json}" | jq '{id, status, cost, refunded, error}' >&2
    exit 1
  fi

  sleep 5
done
