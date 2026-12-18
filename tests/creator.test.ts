import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CHUNK, CreatorClient } from '../src/creator/client.js';
import { highlightLine } from '../src/remotion/highlight.js';

const jwt = `x.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url')}.y`;

describe('Creator runner client', () => {
  afterEach(() => { delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL; delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN; });

  it('logs in with the run OIDC token, retries 5xx and sends the video in 16 MB chunks', async () => {
    process.env.ACTIONS_ID_TOKEN_REQUEST_URL = 'https://oidc.example/token?x=1';
    process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = 'runner-secret';
    const calls: { url: string; method: string; auth: string; size?: number }[] = [];
    let failOnce = true;
    const fetcher = async (url: string, init: RequestInit = {}) => {
      const auth = String((init.headers as Record<string, string>)?.Authorization ?? '');
      calls.push({ url, method: init.method ?? 'GET', auth, ...(init.body instanceof Buffer ? { size: init.body.length } : {}) });
      if (url.startsWith('https://oidc.example')) return new Response(JSON.stringify({ value: jwt }));
      if (url.endsWith('/requests/r1') && failOnce) { failOnce = false; return new Response('busy', { status: 502 }); }
      if (url.endsWith('/requests/r1')) return new Response(JSON.stringify({ request: { title: 'T', transcript: 'x'.repeat(100) } }));
      return new Response('{}');
    };
    const client = new CreatorClient('https://api.example', fetcher, async () => undefined);
    expect((await client.request('r1')).title).toBe('T');
    expect(calls.find(c => c.url.startsWith('https://oidc.example'))?.url).toBe('https://oidc.example/token?x=1&audience=creator-api');
    expect(calls.filter(c => c.url === 'https://api.example/v1/tutorials-runner/requests/r1').every(c => c.auth === `Bearer ${jwt}`)).toBe(true);
    expect(calls.filter(c => c.url.startsWith('https://oidc.example')).length).toBe(1); // token cached

    const dir = mkdtempSync(join(tmpdir(), 'dt-'));
    const file = join(dir, 'v.mp4');
    writeFileSync(file, Buffer.alloc(CHUNK + 10));
    expect(await client.sendVideo('r1', file)).toBe(CHUNK + 10);
    const puts = calls.filter(c => c.method === 'PUT');
    expect(puts.map(c => c.url.split('?')[1])).toEqual(['offset=0', `offset=${CHUNK}`]);
    expect(puts.map(c => c.size)).toEqual([CHUNK, 10]);
  });

  it('does not retry client errors', async () => {
    process.env.ACTIONS_ID_TOKEN_REQUEST_URL = 'https://oidc.example/token?x=1';
    process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = 't';
    let n = 0;
    const client = new CreatorClient('https://api.example', async (url) => { if (url.startsWith('https://oidc')) return new Response(JSON.stringify({ value: jwt })); n++; return new Response('nope', { status: 409 }); }, async () => undefined);
    await expect(client.progress('r1', 'render', 10)).rejects.toThrow(/409/);
    expect(n).toBe(1);
  });
});

describe('syntax highlighting', () => {
  it('tokenizes keywords, strings, functions and comments', () => {
    const toks = highlightLine("const app = express(); // start", 'js');
    expect(toks.find(t => t.text === 'const')?.kind).toBe('keyword');
    expect(toks.find(t => t.text === 'express')?.kind).toBe('function');
    expect(toks.find(t => t.text.startsWith('//'))?.kind).toBe('comment');
    expect(highlightLine('<div class="a">', 'html').find(t => t.text === 'div')?.kind).toBe('tag');
    expect(highlightLine('SELECT * FROM users', 'sql')[0]?.kind).toBe('keyword');
  });
});
