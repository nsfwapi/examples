# Node.js + TypeScript Examples

Zero-runtime-dependency TypeScript examples for `https://nsfwapi.io/api/v1` using Node.js 20+ native `fetch`, `FormData`, `node:http`, and `node:crypto`.

Generation commands start paid tasks. See [example prices and lost-response recovery](../README.md#running-and-recovering-a-generation) before running one.

## Setup

```bash
npm install
export NSFWAPI_KEY="sk-..."   # Create a key at https://nsfwapi.io/dashboard/keys
```

Type-check all examples:

```bash
npm run typecheck
```

## Examples

### 1. Text-to-image (`seedream-5.5`)

```bash
npm run text-to-image -- "portrait of a woman in a rain-soaked neon alley, 35mm film"
```

### 2. Upload local reference image + Image-to-image or Image-to-video

Uploads a local image with `POST /api/v1/files` (`multipart/form-data`, validated against `model` + `field` before storage, 24-hour TTL), then submits a task and polls for the result.

```bash
# Image-to-image edit with Seedream 5.5
npm run upload-and-generate -- --mode image ./portrait.png "same person on a rooftop at sunset, golden hour"

# Image-to-video (first frame) with Seedance 2.0
npm run upload-and-generate -- --mode video ./portrait.png "she turns toward the camera and smiles, slow push-in"
```

### 3. Signed webhook receiver (HMAC-SHA256)

Receives `POST /webhooks/nsfwapi`, verifies `X-Webhook-Timestamp` (5-minute replay window) and `X-Webhook-Signature` (`v1=` + hex HMAC-SHA256 over `${timestamp}.${rawBody}`) using constant-time byte comparison, and logs `task.succeeded`, `task.failed`, and `test` events.

```bash
# Run local signature self-test without starting a server
npx tsx src/webhook-server.ts --self-test

# Start webhook receiver (get your signing secret from Console -> Webhooks)
export NSFWAPI_WEBHOOK_SECRET="whsec_..."
export PORT=3001
npm run webhook-server
```
