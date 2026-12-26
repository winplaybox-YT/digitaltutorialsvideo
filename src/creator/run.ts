import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { CreatorClient, REQUEST_ID } from './client.js';
import { produceTutorial, type ProduceResult } from '../produce.js';

/**
 *   tsx src/creator/run.ts run <request-id>   fetch the request, render it, send the video back to Creator
 *   tsx src/creator/run.ts dispatch            start queued Creator requests (needs GITHUB_TOKEN with actions: write)
 */
export async function runRequest(id: string, client = new CreatorClient(), outRoot = 'output/creator'): Promise<string> {
  if (!REQUEST_ID.test(id)) throw new Error('bad Creator request id');
  if (process.env.NARRATOR === 'silent') throw new Error('NARRATOR=silent is for tests; Creator runs need real narration');
  const req = await client.request(id);
  let lastPush = 0;
  const push = (phase: string, pct: number, detail?: string) => {
    const now = Date.now();
    if (now - lastPush < 3000 && pct < 100) return;
    lastPush = now;
    void client.progress(id, phase, pct, detail).catch(e => console.warn(`progress push failed: ${(e as Error).message}`));
  };
  let produced: ProduceResult;
  try {
    produced = await produceTutorial({
      ...(req.title?.trim() ? { title: req.title } : {}),
      transcript: req.transcript,
      outDir: resolve(outRoot, id),
      ...(req.language ? { language: req.language } : {}),
      ...(req.playlist_title ? { playlistTitle: req.playlist_title } : {}),
      ...(req.next_up ? { nextUp: req.next_up } : {}),
      ...(req.enrich !== false ? { complete: (system: string, prompt: string) => client.complete(id, system, prompt) } : {}),
      onProgress: (phase, pct, detail) => { console.log(`${phase} ${pct}% ${detail ?? ''}`); push(phase, pct, detail); },
    });
  } catch (error) {
    const form = new FormData();
    form.set('status', 'failed');
    form.set('error', String((error as Error).message ?? error).slice(0, 300));
    await client.result(id, form).catch(e => console.error(`could not report the failure: ${(e as Error).message}`));
    throw error;
  }
  await client.progress(id, 'package', 96, 'Sending the video to Creator').catch(() => undefined);
  const form = new FormData();
  form.set('status', 'done');
  form.set('video_size', String(await client.sendVideo(id, produced.files.video)));
  form.set('metadata', JSON.stringify({ ...produced.metadata, chapters: produced.chapters, seconds: Math.round(produced.seconds), scenes: produced.script.scenes.length, enrichment: produced.enrichment ?? null }));
  form.set('thumbnail', new Blob([await readFile(produced.files.thumbnail)], { type: 'image/jpeg' }), basename(produced.files.thumbnail));
  form.set('captions', new Blob([await readFile(produced.files.captionsSrt)], { type: 'application/x-subrip' }), 'captions.srt');
  form.set('script', new Blob([await readFile(produced.files.script)], { type: 'application/json' }), 'script.json');
  const res = await client.result(id, form);
  console.log(`Creator request ${id}: ${res.status}`);
  return res.status;
}

/** Claims queued requests (one per channel at a time) and starts a studio.yml run for each. */
export async function dispatch(client = new CreatorClient(), repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN): Promise<number> {
  if (!repo || !token) throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN are required');
  let started = 0;
  for (let i = 0; i < 5; i++) {
    const claim = await client.claim();
    if (!claim) break;
    const gh = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/studio.yml/dispatches`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: 'main', inputs: claim.inputs }),
    });
    if (gh.status !== 204) {
      await client.release(claim.id).catch(() => undefined);
      throw new Error(`workflow dispatch ${gh.status}: ${(await gh.text()).slice(0, 200)}`);
    }
    started++;
    console.log(`started Creator request ${claim.id}`);
  }
  return started;
}

if (process.argv[1] && /run\.(ts|js)$/.test(process.argv[1])) {
  const [cmd, id] = process.argv.slice(2);
  const task = cmd === 'dispatch' ? dispatch() : cmd === 'run' && id ? runRequest(id) : Promise.reject(new Error('usage: run.ts run <id> | dispatch'));
  task.catch(error => { console.error(`::error::Creator: ${(error as Error).message}`); process.exit(1); });
}
