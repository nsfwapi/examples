# Remote MCP Client Configurations

For public documentation, connect over Streamable HTTP without an Authorization header. No account or balance is required.

```bash
codex mcp add nsfwapi --url https://nsfwapi.io/api/mcp
# Or, in Claude Code:
claude mcp add --scope user --transport http nsfwapi https://nsfwapi.io/api/mcp
```

Refresh the tool list. Use `search_docs` and pass a result ID to `get_docs`. The other public tools are `get_code_example`, `get_openapi` and `explain_error`.

## Account access

The configuration files below enable authenticated model discovery, quotes, generation, task history, files and balance. Replace a previous entry and reconnect after changing modes. An expired or revoked key returns 401. An unrestricted key also exposes three optional [feedback tools](https://nsfwapi.io/docs/mcp#optional-feedback-in-chat).

1. Create a **spend-capped API key** in [nsfwapi.io/dashboard/keys](https://nsfwapi.io/dashboard/keys) (recommended for autonomous agents).
2. Set the variable in the environment your MCP client reads. REST scripts use a separate variable, `NSFWAPI_KEY`:

```bash
export NSFWAPI_API_KEY="sk-..."
```

---

## Plug-and-Play Client Configs

### Claude Code

Option A — CLI (user scope):

```bash
claude mcp add --scope user --transport http nsfwapi https://nsfwapi.io/api/mcp \
  --header 'Authorization: Bearer ${NSFWAPI_API_KEY}'
```

Option B — Project `.mcp.json` (reads `${NSFWAPI_API_KEY}` at start-up without saving the secret to disk): see [`claude-code.mcp.json`](./claude-code.mcp.json).

### Cursor

Merge [`cursor.mcp.json`](./cursor.mcp.json) into `~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project). Cursor expands `${env:NSFWAPI_API_KEY}` automatically.

### Codex (CLI, App & IDE Extension)

Merge [`codex.config.toml`](./codex.config.toml) into `~/.codex/config.toml`. Codex reads the key from `NSFWAPI_API_KEY` via `bearer_token_env_var`.

### Windsurf (Cascade)

In legacy Cascade settings, open the raw MCP configuration and merge [`windsurf.mcp_config.json`](./windsurf.mcp_config.json). It uses `serverUrl` and expands `${env:NSFWAPI_API_KEY}`. For Devin Local, select **Devin Local** in the [client installer](https://nsfwapi.io/mcp?tab=windsurf) for its HTTP transport configuration.

### Claude Desktop

- **Custom connector (cloud):** Settings → Connectors → Add custom connector → `https://nsfwapi.io/api/mcp` with `Authorization: Bearer`.
- **Local `mcp-remote` bridge:** Merge [`claude-desktop.config.json`](./claude-desktop.config.json) into `claude_desktop_config.json` (`~/Library/Application Support/Claude/` on macOS, `%APPDATA%\Claude\` on Windows) and set `NSFWAPI_AUTH` to `Bearer sk-...`.

---

## Account and creation tools

| Tool | Description |
|---|---|
| `list_models` | List live models with ID, modality, starting price, and content rules |
| `get_model` | Fetch a model's full `input_schema`, pricing rule, and price tiers |
| `quote_task` | Validate inputs and check the upfront USD charge without charging anything |
| `create_task` | Submit an asynchronous task (`model`, `input`, optional `idempotency_key`) |
| `get_task` | Poll task status (`wait_seconds` 0–20), result URLs (`cdn.nsfwapi.io`), cost, and error/refund state |
| `list_tasks` | List recent tasks with `limit`, `cursor`, `status`, and `model` filters |
| `get_balance` | Inspect USD account balance and this key's spending limit/usage |
| `list_files` | List your uploaded files still active within the 24-hour TTL |
| `delete_file` | Delete one of your uploaded files by `file_id` |

---

## Reference Image & Video Upload Workflow

Input fields like `image_urls`, `last_image`, `reference_images`, and `reference_videos` require public `https://` URLs.

There is **deliberately no Base64 upload MCP tool** — passing a 1 MB image as Base64 through tool arguments wastes hundreds of thousands of context tokens. Use the following workflow:

1. **Check recent uploads first:** Call `list_files` to reuse a file uploaded in the last 24 hours.
2. **Upload a new local file from the terminal** with streamed `multipart/form-data` using the same API key:

```bash
curl -sS -X POST https://nsfwapi.io/api/v1/files \
  -H "Authorization: Bearer $NSFWAPI_API_KEY" \
  -F "model=seedance-2.0" \
  -F "field=image_urls" \
  -F "file=@/path/to/reference.png"
```

3. **Pass the returned `url`** unchanged to `quote_task`. Confirm the upfront charge before calling `create_task` with a saved idempotency key. Poll the returned task ID with `get_task` for the final cost and outputs. Uploaded files expire automatically after 24 hours (or sooner via `delete_file`).
