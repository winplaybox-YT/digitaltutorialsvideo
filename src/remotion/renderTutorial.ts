import { mkdir, rename, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { cpus } from 'node:os';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import type { TutorialVideoProps } from './TutorialVideo.js';
import { compositionId, durationInFrames, FPS, thumbnailId } from './index.js';

export interface RenderInput { props: TutorialVideoProps; outputPath: string; thumbnailPath?: string; onProgress?: (fraction: number) => void; concurrency?: number; scale?: number; fps?: number }
export interface RenderResult { outputPath: string; thumbnailPath?: string; durationInFrames: number; seconds: number }

function browserExecutable(): string | undefined {
  if (process.env.REMOTION_BROWSER_EXECUTABLE) return process.env.REMOTION_BROWSER_EXECUTABLE;
  return ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].find(p => existsSync(p));
}

export async function renderTutorialVideo(input: RenderInput): Promise<RenderResult> {
  await mkdir(dirname(input.outputPath), { recursive: true });
  const browser = browserExecutable();
  const scale = input.scale ?? Number(process.env.RENDER_SCALE || 1);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error(`RENDER_SCALE must be a positive number, got ${process.env.RENDER_SCALE ?? scale}`);
  const fps = input.fps ?? Number(process.env.RENDER_FPS || FPS);
  if (!Number.isInteger(fps) || fps <= 0) throw new Error(`RENDER_FPS must be a positive integer, got ${process.env.RENDER_FPS ?? fps}`);
  const serveUrl = await bundle({ entryPoint: resolve('src/remotion/entry.ts'), onProgress: () => undefined });
  const common = { serveUrl, ...(browser ? { browserExecutable: browser } : {}), chromiumOptions: { gl: 'swangle' as const } };
  try {
    const composition = await selectComposition({ ...common, id: compositionId, inputProps: input.props });
    const frames = durationInFrames(input.props, fps);
    const temp = `${input.outputPath}.part.mp4`;
    await renderMedia({
      ...common,
      composition: { ...composition, durationInFrames: frames, fps, width: 1920, height: 1080 },
      inputProps: input.props,
      codec: 'h264',
      muted: true,
      scale,
      pixelFormat: 'yuv420p',
      crf: 20,
      outputLocation: temp,
      overwrite: true,
      // Remotion defaults to half the cores; the GitHub runner renders ~1.5-2x faster using all of them.
      concurrency: input.concurrency ?? (Number(process.env.RENDER_CONCURRENCY) || Math.max(1, cpus().length)),
      onProgress: ({ progress }) => input.onProgress?.(progress),
    });
    await rename(temp, input.outputPath);
    let thumbnailPath: string | undefined;
    if (input.thumbnailPath) {
      const code = input.props.script.scenes.find(s => s.kind === 'code');
      const thumbProps = { title: input.props.script.title, ...(code && code.kind === 'code' ? { code: code.code, language: code.language } : {}), ...(input.props.brand ? { brand: input.props.brand } : {}) };
      const thumb = await selectComposition({ ...common, id: thumbnailId, inputProps: thumbProps });
      await renderStill({ ...common, composition: thumb, inputProps: thumbProps, output: input.thumbnailPath, imageFormat: 'jpeg', jpegQuality: 90, scale, overwrite: true });
      thumbnailPath = input.thumbnailPath;
    }
    return { outputPath: input.outputPath, ...(thumbnailPath ? { thumbnailPath } : {}), durationInFrames: frames, seconds: frames / fps };
  } finally {
    await rm(serveUrl, { recursive: true, force: true });
  }
}
