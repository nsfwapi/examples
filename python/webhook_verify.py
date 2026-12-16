"""HMAC-SHA256 webhook verification helper and minimal HTTP receiver for NSFW API.

Contract (https://nsfwapi.io/docs/webhooks):
  - X-Webhook-Timestamp: Unix seconds (digits only), reject if skew > 300 seconds.
  - X-Webhook-Signature: "v1=" + lowercase hex HMAC-SHA256(secret, timestamp + "." + raw_body).
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Mapping

MAX_SKEW_SECONDS = 300
MAX_BODY_BYTES = 1 * 1024 * 1024  # 1 MiB cap to prevent unbounded memory reads
REQUEST_TIMEOUT_SECONDS = 10.0


def verify_webhook_signature(
    raw_body: bytes,
    headers: Mapping[str, str],
    secret: str,
    *,
    now: float | None = None,
) -> bool:
    """Verify NSFW API webhook headers against the raw request body bytes."""
    lowered = {k.lower(): v for k, v in headers.items()}
    ts = lowered.get("x-webhook-timestamp", "")
    sig = lowered.get("x-webhook-signature", "")

    if not (ts.isascii() and ts.isdigit()):
        return False

    current_time = time.time() if now is None else now
    if abs(current_time - int(ts)) > MAX_SKEW_SECONDS:
        return False

    signed = ts.encode("utf-8") + b"." + raw_body
    expected = "v1=" + hmac.new(secret.encode("utf-8"), signed, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected.encode("utf-8"), sig.encode("utf-8"))


def run_self_test() -> None:
    secret = "whsec_test_example_secret"
    now = int(time.time())
    raw_body = json.dumps({"event": "test", "data": {"test": True}}).encode("utf-8")
    valid_sig = (
        "v1="
        + hmac.new(
            secret.encode("utf-8"),
            f"{now}.".encode("utf-8") + raw_body,
            hashlib.sha256,
        ).hexdigest()
    )

    assert verify_webhook_signature(
        raw_body,
        {"X-Webhook-Timestamp": str(now), "X-Webhook-Signature": valid_sig},
        secret,
        now=now,
    ), "Valid signature should pass"

    assert not verify_webhook_signature(
        b'{"tampered":true}',
        {"X-Webhook-Timestamp": str(now), "X-Webhook-Signature": valid_sig},
        secret,
        now=now,
    ), "Tampered body must fail"

    assert not verify_webhook_signature(
        raw_body,
        {"X-Webhook-Timestamp": str(now - 600), "X-Webhook-Signature": valid_sig},
        secret,
        now=now,
    ), "Expired timestamp must fail"

    print("Webhook signature verification self-test passed.")


def start_server(host: str, port: int) -> None:
    secret = os.environ.get("NSFWAPI_WEBHOOK_SECRET", "")
    if not secret:
        raise SystemExit(
            "Set NSFWAPI_WEBHOOK_SECRET (found in Console -> Webhooks)."
        )

    class WebhookHandler(BaseHTTPRequestHandler):
        timeout = REQUEST_TIMEOUT_SECONDS

        def _send_json(self, status: int, body: bytes) -> None:
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self) -> None:  # noqa: N802
            if self.path != "/webhooks/nsfwapi":
                self._send_json(404, b'{"error":"not_found"}')
                return

            content_length = self.headers.get("Content-Length")
            if content_length is None:
                self._send_json(411, b'{"error":"length_required"}')
                return
            try:
                length = int(content_length)
            except ValueError:
                self._send_json(400, b'{"error":"invalid_content_length"}')
                return
            if length < 0:
                self._send_json(400, b'{"error":"invalid_content_length"}')
                return
            if length > MAX_BODY_BYTES:
                self._send_json(413, b'{"error":"payload_too_large"}')
                return

            raw_body = self.rfile.read(length)
            header_map = {k: v for k, v in self.headers.items()}

            if not verify_webhook_signature(raw_body, header_map, secret):
                self._send_json(401, b'{"error":"invalid_signature"}')
                return

            try:
                payload = json.loads(raw_body.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                self._send_json(400, b'{"error":"invalid_json"}')
                return

            event = payload.get("event")
            data = payload.get("data", {})
            print(
                f"Verified webhook: event={event} task_id={data.get('id')} status={data.get('status')}"
            )
            self._send_json(200, b'{"received":true}')

    server = ThreadingHTTPServer((host, port), WebhookHandler)
    print(f"Listening for NSFW API webhooks on http://{host}:{port}/webhooks/nsfwapi")
    server.serve_forever()


def main() -> None:
    parser = argparse.ArgumentParser(description="NSFW API webhook verifier and receiver")
    parser.add_argument("--self-test", action="store_true", help="Run local verification self-test")
    parser.add_argument(
        "--host",
        default="127.0.0.1",
        help="Interface to bind (default: 127.0.0.1; pass 0.0.0.0 explicitly if needed)",
    )
    parser.add_argument("--port", type=int, default=3001, help="HTTP port to bind")
    args = parser.parse_args()

    if args.self_test:
        run_self_test()
    else:
        start_server(args.host, args.port)


if __name__ == "__main__":
    main()
