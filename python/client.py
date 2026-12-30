"""Minimal async httpx client for NSFW API (/api/v1)."""

from __future__ import annotations

import asyncio
import json
import mimetypes
import os
import time
import sys
import tempfile
import uuid
from pathlib import Path
from typing import Any

import httpx

DEFAULT_BASE_URL = "https://nsfwapi.io/api/v1"


class NsfwApiError(RuntimeError):
    """Raised when the NSFW API returns a non-2xx JSON error response."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: list[dict[str, Any]] | None = None,
        retry_after: int | None = None,
    ) -> None:
        super().__init__(f"[{status_code} {code}] {message}")
        self.status_code = status_code
        self.code = code
        self.details = details
        self.retry_after = retry_after


class NsfwApiClient:
    """Async REST client for https://nsfwapi.io/api/v1."""

    def __init__(
        self,
        api_key: str | None = None,
        base_url: str | None = None,
        timeout: float = 120.0,
    ) -> None:
        self.api_key = api_key or os.environ.get("NSFWAPI_KEY", "")
        if not self.api_key:
            raise ValueError(
                "NSFWAPI_KEY is required. Create one at https://nsfwapi.io/dashboard/keys"
            )
        self.base_url = (
            base_url or os.environ.get("NSFWAPI_BASE_URL") or DEFAULT_BASE_URL
        ).rstrip("/")
        self._client = httpx.AsyncClient(
            base_url=self.base_url,
            headers={"Authorization": f"Bearer {self.api_key}"},
            timeout=timeout,
        )

    async def __aenter__(self) -> NsfwApiClient:
        return self

    async def __aexit__(self, *_: object) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        await self._client.aclose()

    @staticmethod
    def _handle_response(response: httpx.Response) -> Any:
        if response.status_code == 204:
            return None
        payload = response.json() if response.content else None
        if not response.is_success:
            err = (payload or {}).get("error", {}) if isinstance(payload, dict) else {}
            retry_header = response.headers.get("Retry-After")
            retry_after = int(retry_header) if retry_header and retry_header.isdigit() else None
            raise NsfwApiError(
                status_code=response.status_code,
                code=err.get("code", "unknown_error"),
                message=err.get("message", response.text or f"HTTP {response.status_code}"),
                details=err.get("details"),
                retry_after=retry_after,
            )
        return payload

    async def get_balance(self) -> dict[str, Any]:
        resp = await self._client.get("/balance")
        return self._handle_response(resp)

    async def upload_file(
        self,
        file_path: str | Path,
        *,
        model: str | None = None,
        field: str | None = None,
    ) -> dict[str, Any]:
        """Upload a local file via multipart/form-data (up to 90 MB, 24-hour TTL).

        Note: In multipart requests, `model` and `field` MUST be sent before `file`.
        """
        if bool(model) != bool(field):
            raise ValueError("`model` and `field` must be provided together.")

        path = Path(file_path)
        mime_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        data = path.read_bytes()

        # Pass an ordered list of tuples so `model` and `field` precede `file`.
        parts: list[tuple[str, Any]] = []
        if model and field:
            parts.append(("model", (None, model)))
            parts.append(("field", (None, field)))
        parts.append(("file", (path.name, data, mime_type)))

        resp = await self._client.post("/files", files=parts)
        return self._handle_response(resp)

    async def upload_file_from_url(
        self,
        url: str,
        *,
        name: str | None = None,
        model: str | None = None,
        field: str | None = None,
    ) -> dict[str, Any]:
        if bool(model) != bool(field):
            raise ValueError("`model` and `field` must be provided together.")

        body: dict[str, Any] = {"url": url}
        if name:
            body["name"] = name
        if model and field:
            body["model"] = model
            body["field"] = field

        resp = await self._client.post("/files", json=body)
        return self._handle_response(resp)

    async def delete_file(self, file_id: str) -> None:
        resp = await self._client.delete(f"/files/{file_id}")
        self._handle_response(resp)

    async def create_task(
        self,
        *,
        model: str,
        task_input: dict[str, Any],
        callback_url: str | None = None,
        idempotency_key: str | None = None,
    ) -> dict[str, Any]:
        key = idempotency_key or str(uuid.uuid4())
        body: dict[str, Any] = {"model": model, "input": task_input}
        if callback_url:
            body["callback_url"] = callback_url

        encoded = json.dumps(body, ensure_ascii=False).encode("utf-8")
        directory = Path(tempfile.mkdtemp(prefix="nsfwapi-request-"))
        (directory / "key").write_text(key, encoding="utf-8")
        (directory / "base-url").write_text(self.base_url, encoding="utf-8")
        (directory / "body.json").write_bytes(encoded)
        print(f"Saved create request: {directory}", file=sys.stderr, flush=True)
        resp = await self._client.post(
            "/tasks",
            headers={"Idempotency-Key": key, "Content-Type": "application/json"},
            content=encoded,
        )
        task = self._handle_response(resp)
        if resp.status_code != 201 and not (
            resp.status_code == 200 and resp.headers.get("Idempotent-Replayed") == "true"
        ):
            raise RuntimeError(f"Unexpected create response (HTTP {resp.status_code}, no confirmed replay)")
        return task

    async def get_task(self, task_id: str) -> dict[str, Any]:
        resp = await self._client.get(f"/tasks/{task_id}")
        return self._handle_response(resp)

    async def wait_for_task(
        self,
        task_id: str,
        *,
        interval_seconds: float = 3.0,
        timeout_seconds: float = 600.0,
    ) -> dict[str, Any]:
        deadline = time.monotonic() + timeout_seconds
        while True:
            task = await self.get_task(task_id)
            if task["status"] in ("success", "fail"):
                return task
            if time.monotonic() >= deadline:
                raise TimeoutError(
                    f"Timed out waiting for task {task_id} (last status: {task['status']})"
                )
            await asyncio.sleep(interval_seconds)
