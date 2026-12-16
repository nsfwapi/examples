# NSFW API Examples

Runnable integration examples for [**NSFW API**](https://nsfwapi.io) — covering cURL, Node.js + TypeScript, Python (`httpx`), and Remote MCP client configurations.

All examples target the live `/api/v1` REST API (`https://nsfwapi.io/api/v1`) and `/api/mcp` Remote MCP endpoint (`https://nsfwapi.io/api/mcp`).

> **Need an API key?** Create one in the console at [**nsfwapi.io/dashboard/keys**](https://nsfwapi.io/dashboard/keys) (starts with `sk-`). We recommend setting a per-key spending limit before running scripts or connecting AI agents.

---

## Quick Start

1. Create an API key at [https://nsfwapi.io/dashboard/keys](https://nsfwapi.io/dashboard/keys) and fund your prepaid USD balance (from $20) under **Billing**.
2. Export your key in your shell:

```bash
export NSFWAPI_KEY="sk-..."
```

3. Run your first example (for example, cURL balance check or text-to-image):

```bash
./curl/check-balance.sh
./curl/text-to-image.sh "a lighthouse at dusk, rain on the lens"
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
