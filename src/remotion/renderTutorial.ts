import { mkdir, rename, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import type { CaptionSegment } from '../audio/whisperxAligner.js';
import type { ScenePlan } from '../domain.js';
import { calculateDurationInFrames, compositionId, FPS } from './index.js';

export interface RenderTutorialInput { scenes: ScenePlan[]; captions: CaptionSegment[]; title: string; outputPath: string; width?: number; height?: number; fps?: number; }
export async function renderTutorial(input: RenderTutorialInput): Promise<{ outputPath: string; durationInFrames: number; seconds: number }> {
  await mkdir(dirname(input.outputPath), { recursive: true });
  const entry = resolve('src/remotion/entry.ts');
  const serveUrl = await bundle({ entryPoint: entry, onProgress: () => undefined });
  const props = { scenes: input.scenes, captions: input.captions, title: input.title };
  const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  const composition = await selectComposition({ serveUrl, id: compositionId, inputProps: props, ...(browserExecutable ? { browserExecutable } : {}) });
  const durationInFrames = calculateDurationInFrames(props);
  const temp = `${input.outputPath}.part.mp4`;
  await renderMedia({ serveUrl, composition: { ...composition, durationInFrames, fps: input.fps ?? FPS, width: input.width ?? 1920, height: input.height ?? 1080 }, inputProps: props, ...(browserExecutable ? { browserExecutable } : {}), codec: 'h264', audioCodec: 'aac', audioBitrate: '192k', pixelFormat: 'yuv420p', outputLocation: temp, overwrite: true });
  await rename(temp, input.outputPath);
  await rm(serveUrl, { recursive: true, force: true });
  return { outputPath: input.outputPath, durationInFrames, seconds: durationInFrames / (input.fps ?? FPS) };
}
