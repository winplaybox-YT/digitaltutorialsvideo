import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import type { Lesson } from '../domain.js';
import type { NarrationTimings, Scene, TutorialScript } from '../script.js';

export interface NarrationResult { audioPath: string; engine: 'kokoro' | 'silent'; voice: string; language: string; timings: NarrationTimings; timingsPath: string; }
export interface KokoroNarratorOptions { python?: string; script?: string; voice?: string; language?: string; timeoutMs?: number; }

/** Seconds a scene needs on screen even if its narration is short (code is typed, nodes appear one by one). */
export function minSeconds(scene: Scene): number {
  switch (scene.kind) {
    case 'title': return 3;
    case 'code': return scene.continued ? 2.5 : 2 + Math.min(scene.code.split('\n').length, 40) * 0.22;
    case 'terminal': return 1.5 + scene.commands.length * 1.6;
    case 'diagram': return 1.5 + scene.nodes.length * 0.6;
    case 'steps': return 1 + scene.items.length * 0.8;
    case 'cta': return 4;
    default: return 2.5;
  }
}

export class KokoroNarrator {
  constructor(private readonly options: KokoroNarratorOptions = {}) {}

  /** One narration WAV for the whole script plus exact per-scene and per-sentence timings. */
  async narrateScript(script: TutorialScript, outputPath: string): Promise<NarrationResult> {
    const python = this.options.python ?? process.env.PYTHON ?? 'python3';
    const runner = resolve(this.options.script ?? 'scripts/kokoro_tts.py');
    const voice = this.options.voice ?? process.env.KOKORO_VOICE ?? 'af_heart';
    const language = this.options.language ?? process.env.KOKORO_LANGUAGE ?? 'en-us';
    await mkdir(dirname(outputPath), { recursive: true });
    const segmentsPath = `${outputPath}.segments.json`;
    const timingsPath = `${outputPath}.timings.json`;
    await writeFile(segmentsPath, JSON.stringify(script.scenes.map(s => ({ id: s.id, text: s.narration, minSeconds: minSeconds(s) })), null, 2));
    await runProcess(python, [runner, '--segments-json', segmentsPath, '--timings-json', timingsPath, '--output', outputPath, '--voice', voice, '--lang', language], this.options.timeoutMs ?? 60 * 60_000, 'Kokoro');
    await access(outputPath);
    const timings = JSON.parse(await readFile(timingsPath, 'utf8')) as NarrationTimings;
    return { audioPath: outputPath, engine: 'kokoro', voice, language, timings, timingsPath };
  }

  /** Legacy single-text narration. */
  async narrate(lesson: Lesson, outputPath: string): Promise<{ audioPath: string; engine: 'kokoro'; voice: string; language: string }> {
    const python = this.options.python ?? process.env.PYTHON ?? 'python3';
    const runner = resolve(this.options.script ?? 'scripts/kokoro_tts.py');
    const voice = this.options.voice ?? process.env.KOKORO_VOICE ?? 'af_heart';
    const language = this.options.language ?? process.env.KOKORO_LANGUAGE ?? 'en-us';
    await mkdir(dirname(outputPath), { recursive: true });
    const textPath = `${outputPath}.txt`;
    await writeFile(textPath, lesson.transcript.trim() + '\n', 'utf8');
    await runProcess(python, [runner, '--text-file', textPath, '--output', outputPath, '--voice', voice, '--lang', language], this.options.timeoutMs ?? 30 * 60_000, 'Kokoro');
    await access(outputPath);
    return { audioPath: outputPath, engine: 'kokoro', voice, language };
  }
}

/**
 * Development/test narrator: no TTS model, silent audio with timings estimated at ~2.6 words per second.
 * Lets the whole render pipeline run in CI and on machines without Kokoro. Never used for uploads.
 */
export class SilentNarrator {
  constructor(private readonly ffmpeg = process.env.FFMPEG ?? 'ffmpeg') {}
  async narrateScript(script: TutorialScript, outputPath: string): Promise<NarrationResult> {
    await mkdir(dirname(outputPath), { recursive: true });
    let cursor = 0;
    const segments = script.scenes.map((scene, i) => {
      const start = cursor;
      const sentences = scene.narration.split(/(?<=[.!?])\s+/).filter(Boolean).map(text => {
        const s = cursor;
        cursor += Math.max(1, text.split(/\s+/).length / 2.6) + 0.18;
        return { text, start: round(s), end: round(cursor - 0.18) };
      });
      cursor = Math.max(cursor, start + minSeconds(scene));
      if (i < script.scenes.length - 1) cursor += 0.45;
      return { id: scene.id, start: round(start), end: round(cursor), sentences };
    });
    const timings: NarrationTimings = { duration: round(cursor), segments };
    await runProcess(this.ffmpeg, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `anullsrc=r=24000:cl=mono`, '-t', String(Math.max(1, cursor)), outputPath], 120_000, 'FFmpeg');
    const timingsPath = `${outputPath}.timings.json`;
    await writeFile(timingsPath, JSON.stringify(timings, null, 2));
    return { audioPath: outputPath, engine: 'silent', voice: 'none', language: script.language, timings, timingsPath };
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export function runProcess(command: string, args: string[], timeoutMs: number, label: string): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error(`${label} timed out after ${timeoutMs}ms`)); }, timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolvePromise();
      else reject(new Error(`${label} failed with exit code ${code}: ${stderr.slice(-2000)}`));
    });
  });
}
