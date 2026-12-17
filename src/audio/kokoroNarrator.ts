import { access, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import type { Lesson } from '../domain.js';

export interface NarrationResult { audioPath: string; engine: 'kokoro'; voice: string; language: string; }
export interface KokoroNarratorOptions {
  python?: string;
  script?: string;
  voice?: string;
  language?: string;
  timeoutMs?: number;
}

export class KokoroNarrator {
  constructor(private readonly options: KokoroNarratorOptions = {}) {}

  async narrate(lesson: Lesson, outputPath: string): Promise<NarrationResult> {
    const python = this.options.python ?? process.env.PYTHON ?? 'python3';
    const script = resolve(this.options.script ?? 'scripts/kokoro_tts.py');
    const voice = this.options.voice ?? process.env.KOKORO_VOICE ?? 'af_heart';
    const language = this.options.language ?? process.env.KOKORO_LANGUAGE ?? 'en-us';
    await mkdir(dirname(outputPath), { recursive: true });
    const textPath = `${outputPath}.txt`;
    await writeFile(textPath, lesson.transcript.trim() + '\n', 'utf8');
    await runProcess(python, [script, '--text-file', textPath, '--output', outputPath, '--voice', voice, '--lang', language], this.options.timeoutMs ?? 30 * 60_000);
    await access(outputPath);
    return { audioPath: outputPath, engine: 'kokoro', voice, language };
  }
}

function runProcess(command: string, args: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error(`Kokoro timed out after ${timeoutMs}ms`)); }, timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolvePromise();
      else reject(new Error(`Kokoro failed with exit code ${code}: ${stderr.slice(-2000)}`));
    });
  });
}
