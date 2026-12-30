import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_BASE_URL = 'https://nsfwapi.io/api/v1';

export type TaskStatus = 'waiting' | 'queuing' | 'generating' | 'success' | 'fail';

export interface TaskLayer {
  url: string;
  z_index: number;
  name?: string;
  description?: string;
  size?: string;
  bounding_box?: {
    absolute?: number[];
    normalized?: number[];
  };
  text_recognition?: Record<string, unknown>;
}

export interface TaskOutput {
  urls: string[];
  expires_at: string | null;
  duration_seconds?: number;
  seed?: number;
  last_frame_url?: string;
  layers?: TaskLayer[];
}

export interface TaskError {
  code: 'upstream_rejected' | 'upstream_failed' | 'timeout' | 'internal_error';
  message: string;
}

export interface Task {
  id: string;
  model: string;
  status: TaskStatus;
  input: Record<string, unknown>;
  output: TaskOutput | null;
  error: TaskError | null;
  cost: string;
  refunded: boolean;
  created_at: string;
  completed_at: string | null;
}

export interface FileObject {
  id: string;
  url: string;
  name: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  format: string;
  mime: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  has_alpha: boolean | null;
  created_at: string;
  expires_at: string;
}

export interface Balance {
  balance: string;
  currency: 'USD';
  key: {
    quota: string | null;
    used: string;
  };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: Array<{ field?: string; message?: string }>;
  };
}

export class NsfwApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Array<{ field?: string; message?: string }>;
  readonly retryAfter?: number;

  constructor(
    status: number,
    body: ApiErrorBody | null,
    retryAfterHeader: string | null
  ) {
    const code = body?.error?.code ?? 'unknown_error';
    const message = body?.error?.message ?? `HTTP ${status}`;
    super(`[${status} ${code}] ${message}`);
    this.name = 'NsfwApiError';
    this.status = status;
    this.code = code;
    this.details = body?.error?.details;
    this.retryAfter = retryAfterHeader ? Number(retryAfterHeader) : undefined;
  }
}

export interface CreateTaskOptions {
  model: string;
  input: Record<string, unknown>;
  callbackUrl?: string;
  idempotencyKey?: string;
}

export interface UploadFileOptions {
  filePath: string;
  /** Optional. Must be passed together with `field` to validate against that model field. */
  model?: string;
  field?: string;
}

export interface UploadFromUrlOptions {
  url: string;
  name?: string;
  model?: string;
  field?: string;
}

export class NsfwApiClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, baseUrl: string = DEFAULT_BASE_URL) {
    if (!apiKey) {
      throw new Error('NSFWAPI_KEY is required. Create one at https://nsfwapi.io/dashboard/keys');
    }
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async request<T>(endpoint: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.apiKey}`);

    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      ...init,
      headers,
    });

    if (res.ok && endpoint === '/tasks' && init.method === 'POST') {
      const replayed = res.status === 200 && res.headers.get('Idempotent-Replayed') === 'true';
      if (res.status !== 201 && !replayed) {
        throw new Error(`Unexpected create response (HTTP ${res.status}, no confirmed replay)`);
      }
    }

    if (res.status === 204) {
      return undefined as T;
    }

    const text = await res.text();
    const parsed = text ? (JSON.parse(text) as unknown) : null;

    if (!res.ok) {
      throw new NsfwApiError(
        res.status,
        parsed as ApiErrorBody | null,
        res.headers.get('Retry-After')
      );
    }

    return parsed as T;
  }

  async getBalance(): Promise<Balance> {
    return this.request<Balance>('/balance');
  }

  async createTask(options: CreateTaskOptions): Promise<Task> {
    const idempotencyKey = options.idempotencyKey ?? randomUUID();
    const payload: Record<string, unknown> = {
      model: options.model,
      input: options.input,
    };
    if (options.callbackUrl) {
      payload.callback_url = options.callbackUrl;
    }

    const body = JSON.stringify(payload);
    const dir = await mkdtemp(path.join(tmpdir(), 'nsfwapi-request-'));
    await writeFile(path.join(dir, 'key'), idempotencyKey);
    await writeFile(path.join(dir, 'base-url'), this.baseUrl);
    await writeFile(path.join(dir, 'body.json'), body);
    console.error(`Saved create request: ${dir}`);

    return this.request<Task>('/tasks', {
      signal: AbortSignal.timeout(120_000),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body,
    });
  }

  async getTask(taskId: string): Promise<Task> {
    return this.request<Task>(`/tasks/${encodeURIComponent(taskId)}`);
  }

  async waitForTask(
    taskId: string,
    { intervalMs = 3000, timeoutMs = 10 * 60 * 1000 }: { intervalMs?: number; timeoutMs?: number } = {}
  ): Promise<Task> {
    const deadline = Date.now() + timeoutMs;
    while (true) {
      const task = await this.getTask(taskId);
      if (task.status === 'success' || task.status === 'fail') {
        return task;
      }
      if (Date.now() >= deadline) {
        throw new Error(`Timed out waiting for task ${taskId} (last status: ${task.status})`);
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  /**
   * Upload a local file as multipart/form-data (up to 90 MB, 24-hour TTL).
   * Note: `model` and `field` MUST be appended before `file`.
   */
  async uploadFile(options: UploadFileOptions): Promise<FileObject> {
    if (Boolean(options.model) !== Boolean(options.field)) {
      throw new Error('`model` and `field` must be provided together.');
    }

    const bytes = await readFile(options.filePath);
    const fileName = path.basename(options.filePath);
    const form = new FormData();

    if (options.model && options.field) {
      form.append('model', options.model);
      form.append('field', options.field);
    }
    form.append('file', new Blob([new Uint8Array(bytes)]), fileName);

    return this.request<FileObject>('/files', {
      method: 'POST',
      body: form,
    });
  }

  async uploadFileFromUrl(options: UploadFromUrlOptions): Promise<FileObject> {
    if (Boolean(options.model) !== Boolean(options.field)) {
      throw new Error('`model` and `field` must be provided together.');
    }

    return this.request<FileObject>('/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options),
    });
  }

  async deleteFile(fileId: string): Promise<void> {
    await this.request<void>(`/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
    });
  }
}
