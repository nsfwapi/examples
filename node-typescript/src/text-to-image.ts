import { DEFAULT_BASE_URL, NsfwApiClient } from './client.js';

async function main(): Promise<void> {
  const apiKey = process.env.NSFWAPI_KEY ?? '';
  const baseUrl = process.env.NSFWAPI_BASE_URL ?? DEFAULT_BASE_URL;
  const prompt =
    process.argv.slice(2).join(' ').trim() ||
    'a lighthouse at dusk, rain on the lens, 35mm cinema still';

  const client = new NsfwApiClient(apiKey, baseUrl);

  const created = await client.createTask({
    model: 'seedream-5.5',
    input: {
      prompt,
      aspect_ratio: '3:4',
      resolution: '1k',
      output_format: 'png',
    },
  });

  console.log(`Task created: ${created.id} (status: ${created.status}, cost: $${created.cost} USD)`);

  const finished = await client.waitForTask(created.id, { intervalMs: 2500 });

  if (finished.status === 'fail') {
    console.error(
      `Task failed (${finished.error?.code}): ${finished.error?.message} (refunded: ${finished.refunded})`
    );
    process.exitCode = 1;
    return;
  }

  console.log(`Done! Final cost: $${finished.cost} USD`);
  console.log('Result URLs (kept for at least 14 days):');
  for (const url of finished.output?.urls ?? []) {
    console.log(`  - ${url}`);
  }
  if (finished.output?.expires_at) {
    console.log(`Expires at: ${finished.output.expires_at}`);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
