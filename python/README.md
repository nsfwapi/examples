# Python Examples (`httpx` Async)

Async Python 3.10+ examples for `https://nsfwapi.io/api/v1` using [`httpx`](https://www.python-httpx.org/).

Generation commands start paid tasks. See [example prices and lost-response recovery](../README.md#running-and-recovering-a-generation) before running one.

## Setup

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

export NSFWAPI_KEY="sk-..."   # Create a key at https://nsfwapi.io/dashboard/keys
```

## Examples

### 1. Text-to-image (`seedream-5.5`)

```bash
python3 text_to_image.py "a lighthouse at dusk, rain on the lens, 35mm film"
```

### 2. Upload a local image + Image-to-video (`seedance-2.0`)

Uploads a local reference image via `POST /api/v1/files` (`multipart/form-data`, sending `model` and `field` before `file`), creates a `seedance-2.0` task, and polls asynchronously until completion.

```bash
python3 upload_and_image_to_video.py ./first-frame.png "camera slowly pushes in with soft cinema lighting"
```

### 3. Signed webhook verifier & receiver (HMAC-SHA256)

Verifies `X-Webhook-Timestamp` (5-minute replay window) and `X-Webhook-Signature` (`v1=` + lowercase hex HMAC-SHA256 over the timestamp, a dot and the raw body bytes) using `hmac.compare_digest`.

```bash
# Run local self-test (no external dependencies required)
python3 webhook_verify.py --self-test

# Start local webhook receiver (get your secret from Console -> Webhooks)
export NSFWAPI_WEBHOOK_SECRET="whsec_..."
python3 webhook_verify.py --port 3001
```
