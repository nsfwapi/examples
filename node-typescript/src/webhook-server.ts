import { createHmac, timingSafeEqual } from 'node:crypto';
import http, { type IncomingHttpHeaders } from 'node:http';
import { DEFAULT_BASE_URL, NsfwApiClient, type Task } from './client.js';

const MAX_TIMESTAMP_SKEW_SECONDS = 300; // 5 minutes

export interface WebhookPayload {
  event: 'task.succeeded' | 'task.failed' | 'test';
  data: Task | { test: true; [key: string]: unknown };
}

/**
 * Verify NSFW API webhook signature using raw request bytes.
 * Header contract (https://nsfwapi.io/docs/webhooks):
 *   - X-Webhook-Timestamp: Unix seconds (digits only)
 *   - X-Webhook-Signature: "v1=" + lowercase hex HMAC-SHA256(secret, `${timestamp}.${rawBody}`)
 */
export function verifyWebhookSignature(
  rawBody: Buffer,
  headers: IncomingHttpHeaders,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): boolean {
  const tsHeader = headers['x-webhook-timestamp'];
  const sigHeader = headers['x-webhook-signature'];
  const ts = Array.isArray(tsHeader) ? tsHeader[0] : tsHeader;
  const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;

  if (!ts || !/^\d+$/.test(ts)) {
    return false;
  }
  if (Math.abs(nowSeconds - Number(ts)) > MAX_TIMESTAMP_SKEW_SECONDS) {
    return false;
  }

  const signedPayload = Buffer.concat([Buffer.from(`${ts}.`, 'utf8'), rawBody]);
  const expectedHex = createHmac('sha256', secret).update(signedPayload).digest('hex');
  const expected = Buffer.from(`v1=${expectedHex}`, 'utf8');
  const received = Buffer.from(sig ?? '', 'utf8');

  return received.length === expected.length && timingSafeEqual(received, expected);
}

function readRawBody(req: http.IncomingMessage, maxBytes = 256 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error('Payload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function runSelfTest(): void {
  const secret = 'whsec_test_example_secret';
  const now = Math.floor(Date.now() / 1000);
  const rawBody = Buffer.from(
    JSON.stringify({ event: 'test', data: { test: true } }),
    'utf8'
  );
  const validSig =
    'v1=' +
    createHmac('sha256', secret)
      .update(Buffer.concat([Buffer.from(`${now}.`, 'utf8'), rawBody]))
      .digest('hex');

  const ok = verifyWebhookSignature(
    rawBody,
    { 'x-webhook-timestamp': String(now), 'x-webhook-signature': validSig },
    secret,
    now
  );
  const badTampered = verifyWebhookSignature(
    Buffer.from('{"tampered":true}', 'utf8'),
    { 'x-webhook-timestamp': String(now), 'x-webhook-signature': validSig },
    secret,
    now
  );
  const badExpired = verifyWebhookSignature(
    rawBody,
    { 'x-webhook-timestamp': String(now - 600), 'x-webhook-signature': validSig },
    secret,
    now
  );

  if (!ok || badTampered || badExpired) {
    throw new Error(`Self-test failed: ok=${ok}, tampered=${badTampered}, expired=${badExpired}`);
  }
  console.log('Webhook signature verification self-test passed.');
}

function startServer(): void {
  const secret = process.env.NSFWAPI_WEBHOOK_SECRET ?? '';
  if (!secret) {
    throw new Error('Set NSFWAPI_WEBHOOK_SECRET (found in Console -> Webhooks).');
  }
  const port = Number(process.env.PORT ?? 3001);
  const apiKey = process.env.NSFWAPI_KEY;
  const client = apiKey
    ? new NsfwApiClient(apiKey, process.env.NSFWAPI_BASE_URL ?? DEFAULT_BASE_URL)
    : null;

  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/webhooks/nsfwapi') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'not_found' }));
      return;
    }

    try {
      const rawBody = await readRawBody(req);
      if (!verifyWebhookSignature(rawBody, req.headers, secret)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'invalid_signature' }));
        return;
      }

      const payload = JSON.parse(rawBody.toString('utf8')) as WebhookPayload;
      console.log(`Received verified webhook: event=${payload.event}`);

      if (payload.event === 'test') {
        console.log('  Test event acknowledged.');
      } else {
        const task = payload.data as Task;
        console.log(`  task_id=${task.id} model=${task.model} status=${task.status} cost=$${task.cost}`);

        // Optional best practice: confirm task state via GET /api/v1/tasks/{id}
        if (client && task.id) {
          const confirmed = await client.getTask(task.id);
          console.log(`  Confirmed via API: status=${confirmed.status}`);
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ received: true }));
    } catch (err) {
      console.error('Webhook handler error:', err);
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'bad_request' }));
    }
  });

  server.listen(port, () => {
    console.log(`Listening for NSFW API webhooks at http://localhost:${port}/webhooks/nsfwapi`);
  });
}

if (process.argv.includes('--self-test')) {
  runSelfTest();
} else {
  startServer();
}
