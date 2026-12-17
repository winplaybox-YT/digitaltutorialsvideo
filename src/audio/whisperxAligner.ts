import { access, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { spawn } from 'node:child_process';

export interface CaptionWord { word: string; start: number; end: number; score?: number; }
export interface CaptionSegment { start: number; end: number; text: string; words: CaptionWord[]; }
export interface AlignmentResult { audioPath: string; jsonPath: string; vttPath: string; engine: 'whisperx' | 'whisper'; segments: CaptionSegment[]; }
export interface WhisperXAlignerOptions { python?: string; script?: string; model?: string; language?: string; device?: string; computeType?: string; timeoutMs?: number; }

export class WhisperXAligner {
  constructor(private readonly options: WhisperXAlignerOptions = {}) {}

  async align(audioPath: string, outputDir: string): Promise<AlignmentResult> {
    const python = this.options.python ?? process.env.PYTHON ?? 'python3';
    const script = resolve(this.options.script ?? 'scripts/whisperx_align.py');
    const model = this.options.model ?? process.env.WHISPERX_MODEL ?? 'small';
    const language = this.options.language ?? process.env.WHISPERX_LANGUAGE ?? 'en';
    const device = this.options.device ?? process.env.WHISPERX_DEVICE ?? 'cpu';
    const computeType = this.options.computeType ?? process.env.WHISPERX_COMPUTE_TYPE ?? 'int8';
    await mkdir(outputDir, { recursive: true });
    const jsonPath = resolve(outputDir, 'captions.json');
    await runProcess(python, [script, '--audio', resolve(audioPath), '--json', jsonPath, '--model', model, '--language', language, '--device', device, '--compute-type', computeType], this.options.timeoutMs ?? 60 * 60_000);
    await access(jsonPath);
    const raw = JSON.parse(await readFile(jsonPath, 'utf8')) as { engine?: 'whisperx' | 'whisper'; segments?: CaptionSegment[] };
    const segments = (raw.segments ?? []).filter(s => s.words?.length && s.end > s.start);
    const vttPath = resolve(outputDir, 'captions.vtt');
    await writeVtt(vttPath, segments);
    return { audioPath, jsonPath, vttPath, engine: raw.engine ?? 'whisperx', segments };
  }
}

async function writeVtt(path: string, segments: CaptionSegment[]): Promise<void> {
  const lines = ['WEBVTT', ''];
  segments.forEach((segment, index) => {
    lines.push(String(index + 1), `${timestamp(segment.start)} --> ${timestamp(segment.end)}`, segment.text.trim(), '');
  });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(path, lines.join('\n'), 'utf8');
}
function timestamp(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000); const m = Math.floor((ms % 3_600_000) / 60_000); const s = Math.floor((ms % 60_000) / 1000); const milli = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(milli).padStart(3, '0')}`;
}
function runProcess(command: string, args: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] }); let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error(`WhisperX timed out after ${timeoutMs}ms`)); }, timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => { clearTimeout(timer); code === 0 ? resolvePromise() : reject(new Error(`WhisperX failed with exit code ${code}: ${stderr.slice(-3000)}`)); });
  });
}
