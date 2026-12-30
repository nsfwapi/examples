# cURL Examples

Shell scripts calling `https://nsfwapi.io/api/v1` directly with `curl` and `jq`.

Generation commands start paid tasks. See [example prices and lost-response recovery](../README.md#running-and-recovering-a-generation) before running one.

## Prerequisites

- `curl` and `jq`
- `NSFWAPI_KEY` set in your environment ([create a key](https://nsfwapi.io/dashboard/keys)):

```bash
export NSFWAPI_KEY="sk-..."
```

## Scripts

| Script | Description |
|---|---|
| [`check-balance.sh`](./check-balance.sh) | Check account USD balance and API key quota via `GET /api/v1/balance` |
| [`text-to-image.sh`](./text-to-image.sh) | Generate an image with `seedream-5.5` (`POST /api/v1/tasks`) and poll `GET /api/v1/tasks/{id}` |
| [`upload-and-image-to-video.sh`](./upload-and-image-to-video.sh) | Upload a local image via `POST /api/v1/files` (`multipart/form-data`), animate it with `seedance-2.0`, and poll until completion |
| [`upload-from-url.sh`](./upload-from-url.sh) | Import a public `https://` file into your 24-hour input storage via `POST /api/v1/files` (`application/json` with `url`) |

Use `bash submit-saved.sh "/path/to/saved-directory"` for a lost create response. Use only a directory written by your own example for this account.

## Usage

```bash
# 1. Check balance
./check-balance.sh

# 2. Generate an image (Seedream 5.5)
./text-to-image.sh "portrait of a woman in a rain-soaked neon alley, 35mm film"

# 3. Upload a local reference image and generate a 5s 720p video (Seedance 2.0)
./upload-and-image-to-video.sh ./first-frame.png "camera slowly pushes in as neon lights shimmer"

# 4. Import a remote image URL and validate it against a model field
./upload-from-url.sh "https://example.com/photo.jpg" seedance-2.0 image_urls
```
