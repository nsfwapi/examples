import { DEFAULT_BASE_URL, NsfwApiClient } from './client.js';

type Mode = 'image' | 'video';

function parseArgs(argv: string[]): { mode: Mode; filePath: string; prompt: string } {
  let mode: Mode = 'video';
  const rest: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--mode' && argv[i + 1]) {
      const val = argv[i + 1];
      if (val !== 'image' && val !== 'video') {
        throw new Error(`Invalid --mode "${val}". Expected "image" or "video".`);
      }
      mode = val;
      i += 1;
    } else if (arg !== undefined) {
      rest.push(arg);
    }
  }

  const filePath = rest[0];
  if (!filePath) {
    throw new Error(
      'Usage: npx tsx src/upload-and-generate.ts [--mode image|video] <local-image-path> [prompt]'
    );
  }

  const defaultPrompt =
    mode === 'video'
      ? 'the camera pushes in slowly with natural motion and soft lighting'
      : 'same subject at golden hour on a seaside terrace, keep identity and composition';
  const prompt = rest.slice(1).join(' ').trim() || defaultPrompt;

  return { mode, filePath, prompt };
}

async function main(): Promise<void> {
  const { mode, filePath, prompt } = parseArgs(process.argv.slice(2));
  const apiKey = process.env.NSFWAPI_KEY ?? '';
  const baseUrl = process.env.NSFWAPI_BASE_URL ?? DEFAULT_BASE_URL;
  const client = new NsfwApiClient(apiKey, baseUrl);

  const model = mode === 'video' ? 'seedance-2.0' : 'seedream-5.5';
  const field = 'image_urls';

  console.log(`1/3 Uploading ${filePath} via POST /api/v1/files (validated for ${model}.${field})...`);
  const uploaded = await client.uploadFile({
    filePath,
    model,
    field,
  });

  console.log(`Uploaded ${uploaded.id} (${uploaded.width ?? '?'}x${uploaded.height ?? '?'} ${uploaded.format})`);
  console.log(`  url:        ${uploaded.url}`);
  console.log(`  expires_at: ${uploaded.expires_at} (24h TTL)`);

  const input: Record<string, unknown> =
    mode === 'video'
      ? {
          prompt,
          image_urls: [uploaded.url],
          duration: 5,
          resolution: '720p',
          generate_audio: true,
        }
      : {
          prompt,
          image_urls: [uploaded.url],
          resolution: '2k',
          output_format: 'png',
        };

  console.log(`2/3 Creating ${model} task...`);
  const created = await client.createTask({ model, input });
  console.log(`Task created: ${created.id} (charged: $${created.cost} USD)`);

  console.log('3/3 Polling until task finishes...');
  const finished = await client.waitForTask(created.id, {
    intervalMs: mode === 'video' ? 5000 : 2500,
  });

  if (finished.status === 'fail') {
    console.error(
      `Task failed (${finished.error?.code}): ${finished.error?.message} (refunded: ${finished.refunded})`
    );
    process.exitCode = 1;
    return;
  }

  console.log(`Done! Final cost: $${finished.cost} USD`);
  for (const url of finished.output?.urls ?? []) {
    console.log(`  - ${url}`);
  }
  if (finished.output?.duration_seconds !== undefined) {
    console.log(`Duration: ${finished.output.duration_seconds}s`);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
