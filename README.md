# NSFW API Examples

Runnable integration examples for [**NSFW API**](https://nsfwapi.io) — covering cURL, Node.js + TypeScript, Python (`httpx`), and Remote MCP client configurations.

All examples target the live `/api/v1` REST API (`https://nsfwapi.io/api/v1`) and `/api/mcp` Remote MCP endpoint (`https://nsfwapi.io/api/mcp`).

> **Need an API key?** Create one in the console at [**nsfwapi.io/dashboard/keys**](https://nsfwapi.io/dashboard/keys) (starts with `sk-`). We recommend setting a per-key spending limit before running scripts or connecting AI agents.

---

## Quick Start

1. Create an API key at [https://nsfwapi.io/dashboard/keys](https://nsfwapi.io/dashboard/keys) and fund your prepaid USD balance (from $20) under **Billing** when you are ready to generate.
2. Export your key in your shell:

```bash
export NSFWAPI_KEY="sk-..."
```

3. Check your balance (read-only):

```bash
./curl/check-balance.sh
```

---

## Examples by Stack

| Directory | Stack | What's Included |
|---|---|---|
| [`curl/`](./curl/) | Bash + `curl` + `jq` | Check balance, text-to-image (`seedream-5.5`), multipart file upload + image-to-video (`seedance-2.0`), and URL file import |
| [`node-typescript/`](./node-typescript/) | Node.js 20+ & TypeScript (zero runtime deps) | Typed `/api/v1` client, text-to-image, multipart upload + image-to-image / image-to-video, and HMAC-SHA256 webhook receiver |
| [`python/`](./python/) | Python 3.10+ & async `httpx` | Async `/api/v1` client, text-to-image, multipart upload + image-to-video, and HMAC-SHA256 webhook verifier + server |
| [`mcp/`](./mcp/) | Remote MCP (`Streamable HTTP`) | Plug-and-play configs for Claude Code, Cursor, Codex, Windsurf, and Claude Desktop + local reference image upload workflow |

---

## Core API Concepts Used Across Examples

- **Asynchronous tasks**: `POST /api/v1/tasks` returns `201 Created` immediately with `status: "waiting"`. Poll `GET /api/v1/tasks/{id}` (or attach `callback_url` for a signed webhook) until `status` is `success` or `fail`.
- **Idempotency**: Always send a fresh `Idempotency-Key` header per new task and reuse it only when retrying that exact request.
- **Temporary file uploads (24h TTL)**: Local reference images, videos, audio, or documents can be uploaded free (requires balance > $0) via `POST /api/v1/files` (`multipart/form-data`, `application/octet-stream`, Base64 JSON, or public HTTPS `url` import). Pass the returned `https://cdn.nsfwapi.io/inputs/...` URL into `POST /api/v1/tasks`.
- **Automatic refunds**: Failed, timed-out, or rejected tasks are automatically refunded 100% to your balance and key quota.

---

## Running and recovering a generation

A generation command submits one paid task. The default 1k Seedream 5.5 image costs USD 0.020. The Node 2k edit with one input costs USD 0.043. The 5-second 720p Seedance 2.0 first-frame example costs USD 0.805. Use the terminal task’s `cost` for the final amount and save the files from `output.urls` before expiry.

When adapting an example, check the [model parameters](https://nsfwapi.io/docs/models). Seedance 2.0 takes one first frame in `image_urls`, separately from reference media. Auto-duration and reference video can settle below the upfront charge. Seedance 2.5 drafts use 480p. For a final render send the completed `draft_task_id` with 1080p or 4k, optionally requesting a format or last frame. Wan can report output duration but does not return a seed or last-frame URL.

For [HappyWan](https://nsfwapi.io/docs/models/happywan) or [HappyWan Prime](https://nsfwapi.io/docs/models/happywan-prime), use this request body with the same task submission and polling flow. Both accept 2–45 seconds or `-1` for automatic length. Omit `seed`.

```json
{
  "model": "happywan-prime",
  "input": {
    "prompt": "A paper crane unfolds in sunlight",
    "duration": 2,
    "resolution": "480p",
    "generate_audio": false,
    "return_last_frame": true
  }
}
```

Switch the model to `happywan` for the standard version. Save the optional `output.last_frame_url` to reuse the final frame. Check `GET /api/v1/models/{id}` before estimating the charge. With Prime video references, `pricing.alt.input_only` means only input seconds use the alternate rate.

Layers settle on images delivered, including the base. Seedream 5.5 Layers accepts `max_images` from 2 to 30 (default 10). Seedream 5.0 Pro Layers holds for 17 and does not accept that field.

Each example prints a private temporary directory before its first create POST. It contains the original endpoint, idempotency key and exact JSON (including uploaded URLs). Keep it private and remove it after recovery. The scripts make one create attempt per invocation.

- **Have a task ID?** Poll it with the same account via `GET /api/v1/tasks/{id}`, including after a polling timeout.
- **No ID after a timeout or connection loss?** Back off. Within 24 hours, use the same account and the saved directory. From the repository root run `bash curl/submit-saved.sh "/path/to/saved-directory"`. This sends one POST and prints the task. A first acceptance returns 201. A replay returns 200 with `Idempotent-Replayed: true` and the original ID.
- **409 `idempotency_conflict`?** Check the original body. Changing a prompt, callback or upload URL changes the request. If the saved request is missing or older than 24 hours, check recent tasks before starting another.
- **Terminal `fail`?** Inspect the error and refund. Starting the generation script again creates a new paid task with a fresh key.

For a local mock, set `NSFWAPI_BASE_URL` to its API base and `NSFWAPI_KEY` to a dummy value. For live use, configure model access, expiration and a spending limit. Expired keys receive 401, and accepted tasks still settle. Public MCP documentation tools work without a key.

## Useful Links

- **API Keys**: [https://nsfwapi.io/dashboard/keys](https://nsfwapi.io/dashboard/keys)
- **Interactive Playground**: [https://nsfwapi.io/dashboard/playground](https://nsfwapi.io/dashboard/playground)
- **Documentation**: [https://nsfwapi.io/docs](https://nsfwapi.io/docs) (mirror: [nsfwapi/docs](https://github.com/nsfwapi/docs))
- **Live Models**: [https://nsfwapi.io/models](https://nsfwapi.io/models)
- **Pricing**: [https://nsfwapi.io/pricing](https://nsfwapi.io/pricing)
- **Remote MCP Setup**: [https://nsfwapi.io/mcp](https://nsfwapi.io/mcp)
- **OpenAPI 3.1 Spec**: [https://nsfwapi.io/openapi.json](https://nsfwapi.io/openapi.json)

## License

Released under the [MIT License](./LICENSE).
