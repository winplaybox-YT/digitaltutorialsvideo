import { access, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { spawn } from 'node:child_process';

export interface FfmpegPackageInput { renderedVideo: string; narrationAudio: string; captionsVtt?: string; outputMp4: string; posterJpg?: string; }
export interface FfmpegPackageResult { outputMp4: string; posterJpg?: string; captionsVtt?: string; }

export class FfmpegPackager {
  constructor(private readonly ffmpeg = process.env.FFMPEG ?? 'ffmpeg') {}
  async package(input: FfmpegPackageInput): Promise<FfmpegPackageResult> {
    await mkdir(dirname(input.outputMp4), { recursive: true });
    const temp = `${input.outputMp4}.part.mp4`;
    await run(this.ffmpeg, ['-y', '-v', 'error', '-i', input.renderedVideo, '-i', input.narrationAudio, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', temp]);
    const { rename } = await import('node:fs/promises'); await rename(temp, input.outputMp4); await access(input.outputMp4);
    if (input.posterJpg) await run(this.ffmpeg, ['-y', '-v', 'error', '-ss', '00:00:02', '-i', input.outputMp4, '-frames:v', '1', '-q:v', '2', input.posterJpg]);
    return { outputMp4: input.outputMp4, ...(input.posterJpg ? { posterJpg: input.posterJpg } : {}), ...(input.captionsVtt ? { captionsVtt: input.captionsVtt } : {}) };
  }
}
function run(command: string, args: string[]): Promise<void> { return new Promise((resolve, reject) => { const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] }); let stderr = ''; child.stderr.on('data', b => { stderr += b.toString(); }); child.on('error', reject); child.on('close', code => code === 0 ? resolve() : reject(new Error(`FFmpeg failed (${code}): ${stderr.slice(-3000)}`))); }); }
