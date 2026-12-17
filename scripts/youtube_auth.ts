#!/usr/bin/env node
import { createServer } from 'node:http';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { google } from 'googleapis';

const exec = promisify(execFile);
const CHANNEL_ID = process.env.YOUTUBE_CHANNEL_ID ?? 'UCkhxw_w_p82dtyc-1alyWMQ';
const PORT = Number(process.env.YOUTUBE_OAUTH_PORT ?? '53682');
const CLIENT_FILE = process.env.YT_CLIENT_SECRET_FILE ?? 'client_secret.json';
const TOKEN_FILE = process.env.YT_TOKEN_FILE ?? '.secrets/yt-token-digital-tutorials.json';
const SET_GITHUB_SECRET = process.argv.includes('--set-github-secret');
const PRINT_TOKEN = process.argv.includes('--print-token');
const SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/youtube.force-ssl'];

const raw = JSON.parse(await readFile(CLIENT_FILE, 'utf8')) as Record<string, any>;
const client = raw.installed ?? raw.web ?? raw;
if (!client.client_id || !client.client_secret) throw new Error(`OAuth client JSON missing client_id/client_secret: ${CLIENT_FILE}`);
const redirect = `http://127.0.0.1:${PORT}/oauth2callback`;
const auth = new google.auth.OAuth2(client.client_id, client.client_secret, redirect);
const state = cryptoRandomState();
const url = auth.generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: SCOPES, state });
console.log(`Open this URL in your browser:\n\n${url}\n`);
try { await exec('xdg-open', [url]); } catch { /* Headless/Windows fallback: URL is already printed. */ }
console.log(`Waiting for Google callback on ${redirect} ...`);

const code = await new Promise<string>((resolve, reject) => {
  const server = createServer((req, res) => {
    const requestUrl = new URL(req.url ?? '/', redirect);
    if (requestUrl.pathname !== '/oauth2callback') { res.statusCode = 404; res.end('Not found'); return; }
    if (requestUrl.searchParams.get('state') !== state) { res.statusCode = 400; res.end('Invalid OAuth state'); server.close(); reject(new Error('OAuth state mismatch')); return; }
    const error = requestUrl.searchParams.get('error');
    const received = requestUrl.searchParams.get('code');
    res.end(received ? 'Authorized. You can close this browser tab.' : `Authorization failed: ${error ?? 'no code'}`);
    server.close();
    received ? resolve(received) : reject(new Error(error ?? 'Google returned no authorization code'));
  });
  server.on('error', reject);
  server.listen(PORT, '127.0.0.1');
});

const { tokens } = await auth.getToken(code);
if (!tokens.refresh_token) throw new Error('Google returned no refresh token. Revoke this app in Google Account permissions and run again with prompt=consent.');
auth.setCredentials(tokens);
const youtube = google.youtube({ version: 'v3', auth });
const channel = (await youtube.channels.list({ part: ['id', 'snippet'], mine: true })).data.items?.[0];
if (!channel?.id) throw new Error('OAuth succeeded but no YouTube channel was returned.');
if (channel.id !== CHANNEL_ID) throw new Error(`Wrong YouTube channel: authorized ${channel.id}, expected ${CHANNEL_ID} (${channel.snippet?.title ?? 'unknown'})`);

const tokenJson = JSON.stringify({ refresh_token: tokens.refresh_token, client_id: client.client_id, client_secret: client.client_secret, token_type: 'Bearer' }, null, 2) + '\n';
await writeFile(TOKEN_FILE, tokenJson, { encoding: 'utf8', mode: 0o600 });
await chmod(TOKEN_FILE, 0o600);
console.log(`Authorized channel: ${channel.snippet?.title ?? channel.id}`);
console.log(`Saved token securely to ${TOKEN_FILE}`);
if (PRINT_TOKEN) console.log(`\nWARNING: sensitive token JSON follows:\n${tokenJson}`);
if (SET_GITHUB_SECRET) {
  await exec('gh', ['secret', 'set', 'YT_TOKEN_DIGITAL_TUTORIALS', '--repo', 'winplaybox-YT/digitaltutorialsvideo', '--body-file', TOKEN_FILE]);
  console.log('Updated GitHub secret: YT_TOKEN_DIGITAL_TUTORIALS');
  console.log('Set YT_CLIENT_SECRET_JSON separately with: gh secret set YT_CLIENT_SECRET_JSON --repo winplaybox-YT/digitaltutorialsvideo < client_secret.json');
}

function cryptoRandomState(): string { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`; }
