"""Async text-to-image example using Seedream 5.5."""

from __future__ import annotations

import asyncio
import sys

from client import NsfwApiClient


async def main() -> int:
    prompt = (
        " ".join(sys.argv[1:]).strip()
        or "a lighthouse at dusk, rain on the lens, cinematic 35mm photography"
    )

    async with NsfwApiClient() as client:
        created = await client.create_task(
            model="seedream-5.5",
            task_input={
                "prompt": prompt,
                "aspect_ratio": "3:4",
                "resolution": "1k",
                "output_format": "png",
            },
        )
        print(
            f"Task created: {created['id']} "
            f"(status={created['status']}, cost=${created['cost']} USD)"
        )

        finished = await client.wait_for_task(created["id"], interval_seconds=2.5)
        if finished["status"] == "fail":
            err = finished.get("error") or {}
            print(
                f"Task failed ({err.get('code')}): {err.get('message')} "
                f"(refunded={finished.get('refunded')})",
                file=sys.stderr,
            )
            return 1

        print(f"Finished! Final cost: ${finished['cost']} USD")
        output = finished.get("output") or {}
        for url in output.get("urls", []):
            print(f"  - {url}")
        if output.get("expires_at"):
            print(f"Expires at: {output['expires_at']}")
        return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
