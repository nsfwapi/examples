"""Upload a local reference image via POST /api/v1/files, then run Seedance 2.0 image-to-video."""

from __future__ import annotations

import asyncio
import sys

from client import NsfwApiClient


async def main() -> int:
    if len(sys.argv) < 2:
        print(
            "Usage: python3 upload_and_image_to_video.py <local-image-path> [prompt]",
            file=sys.stderr,
        )
        return 1

    image_path = sys.argv[1]
    prompt = (
        " ".join(sys.argv[2:]).strip()
        or "the camera pushes in slowly with smooth natural motion"
    )

    async with NsfwApiClient() as client:
        print(f"1/3 Uploading {image_path} (validated for seedance-2.0.image_urls)...")
        uploaded = await client.upload_file(
            image_path,
            model="seedance-2.0",
            field="image_urls",
        )
        print(
            f"Uploaded {uploaded['id']} "
            f"({uploaded.get('width')}x{uploaded.get('height')} {uploaded['format']})"
        )
        print(f"  url:        {uploaded['url']}")
        print(f"  expires_at: {uploaded['expires_at']} (24h TTL)")

        print("2/3 Creating seedance-2.0 image-to-video task...")
        created = await client.create_task(
            model="seedance-2.0",
            task_input={
                "prompt": prompt,
                "image_urls": [uploaded["url"]],
                "duration": 5,
                "resolution": "720p",
                "generate_audio": True,
            },
        )
        print(
            f"Task created: {created['id']} "
            f"(charged=${created['cost']} USD)"
        )

        print("3/3 Polling until video finishes (videos typically take 1-4 minutes)...")
        finished = await client.wait_for_task(created["id"], interval_seconds=5.0)
        if finished["status"] == "fail":
            err = finished.get("error") or {}
            print(
                f"Task failed ({err.get('code')}): {err.get('message')} "
                f"(refunded={finished.get('refunded')})",
                file=sys.stderr,
            )
            return 1

        output = finished.get("output") or {}
        print(f"Video ready! Final cost: ${finished['cost']} USD")
        for url in output.get("urls", []):
            print(f"  - {url}")
        if output.get("duration_seconds") is not None:
            print(f"Duration: {output['duration_seconds']}s")
        return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
