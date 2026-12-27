import { open, stat } from 'node:fs/promises';

/**
 * Bridge to Creator Intelligence (creator.winplaybox.in, the super admin app) for runs it starts.
 * Auth is this workflow run's GitHub OIDC token (audience "creator-api"): Creator only accepts main-branch
 * workflow_dispatch/schedule runs of this repository and binds each request to the first run that fetches it.
 * There is no shared secret and no YouTube token here: Creator keeps the channel's OAuth tokens and uploads
 * the finished video itself, so tokens never leave the super admin server.
 */
const AUDIENCE = 'creator-api';
export const CHUNK = 16 * 1024 * 1024;
export const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface CreatorTutorialRequest {
  /** Optional seed; the runner generates the final SEO title when it is blank. */
  title?: string;
  transcript: string;
  language?: string;
  playlist_title?: string | null;
  next_up?: string | null;
  enrich?: boolean;
  voice?: string | null;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export class CreatorClient {
  private cached: { token: string; exp: number } | undefined;
  constructor(
    private readonly api = (process.env.CREATOR_API_URL || 'https://creator-api.winplaybox.in').replace(/\/$/, ''),
    private readonly fetcher: FetchLike = (url, init) => fetch(url, init),
    private readonly sleep = (ms: number) => new Promise(r => setTimeout(r, ms)),
  ) {}

  async oidc(): Promise<string> {
    if (this.cached && this.cached.exp > Date.now() + 60_000) return this.cached.token;
    const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
    const auth = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
    if (!url || !auth) throw new Error('GitHub OIDC is not available (the workflow needs permissions: id-token: write)');
    const res = await this.fetcher(`${url}&audience=${AUDIENCE}`, { headers: { Authorization: `Bearer ${auth}` } });
    if (!res.ok) throw new Error(`GitHub OIDC token ${res.status}`);
    const { value } = (await res.json()) as { value: string };
    const exp = Number(JSON.parse(Buffer.from(value.split('.')[1] ?? '', 'base64url').toString('utf8')).exp) * 1000;
    this.cached = { token: value, exp: Number.isFinite(exp) ? exp : Date.now() + 300_000 };
    return value;
  }

  /** Creator API call with retries on network errors, 429 and 5xx. */
  async call(method: string, path: string, init: { body?: BodyInit; headers?: Record<string, string> } = {}): Promise<Response> {
    let last: Error | undefined;
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        const res = await this.fetcher(`${this.api}${path}`, { method, ...(init.body !== undefined ? { body: init.body } : {}), headers: { Authorization: `Bearer ${await this.oidc()}`, ...(init.headers ?? {}) } });
        if (res.ok) return res;
        const text = (await res.text()).slice(0, 300);
        last = new Error(`${method} ${path} -> ${res.status} ${text}`);
        if (res.status < 500 && res.status !== 429) throw Object.assign(last, { permanent: true });
      } catch (error) {
        if ((error as { permanent?: boolean }).permanent) throw error;
        last = error as Error;
      }
      await this.sleep(attempt * 3000);
    }
    throw last ?? new Error(`${method} ${path} failed`);
  }

  private json(body: unknown) { return { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }; }

  async request(id: string): Promise<CreatorTutorialRequest> {
    const body = (await (await this.call('GET', `/v1/tutorials-runner/requests/${id}`)).json()) as { request: CreatorTutorialRequest };
    if (!body.request?.transcript) throw new Error('Creator returned an incomplete request');
    return body.request;
  }

  async progress(id: string, phase: string, pct: number, detail?: string): Promise<void> {
    await this.call('POST', `/v1/tutorials-runner/requests/${id}/progress`, this.json({ phase, pct, ...(detail ? { detail: detail.slice(0, 160) } : {}) }));
  }

  /** Text completion with the Creator workspace's saved AI keys (keys never reach this runner). */
  async complete(id: string, system: string, prompt: string): Promise<string> {
    const res = await this.call('POST', `/v1/tutorials-runner/requests/${id}/ai`, this.json({ system: system.slice(0, 8000), prompt: prompt.slice(0, 30000) }));
    const body = (await res.json()) as { content?: string };
    if (!body.content?.trim()) throw new Error('Creator AI keys returned no text');
    return body.content;
  }

  async sendVideo(id: string, file: string): Promise<number> {
    const size = (await stat(file)).size;
    const handle = await open(file, 'r');
    try {
      for (let offset = 0; offset < size; offset += CHUNK) {
        const buf = Buffer.alloc(Math.min(CHUNK, size - offset));
        await handle.read(buf, 0, buf.length, offset);
        await this.call('PUT', `/v1/tutorials-runner/requests/${id}/video?offset=${offset}`, { body: buf, headers: { 'Content-Type': 'application/octet-stream' } });
      }
    } finally {
      await handle.close();
    }
    return size;
  }

  async result(id: string, form: FormData): Promise<{ status: string }> {
    return (await (await this.call('POST', `/v1/tutorials-runner/requests/${id}/result`, { body: form })).json()) as { status: string };
  }

  async claim(): Promise<{ id: string; inputs: Record<string, string> } | null> {
    const res = await this.call('POST', '/v1/tutorials-runner/claim');
    if (res.status === 204) return null;
    return (await res.json()) as { id: string; inputs: Record<string, string> };
  }

  async release(id: string): Promise<void> {
    await this.call('POST', `/v1/tutorials-runner/requests/${id}/release`);
  }
}
