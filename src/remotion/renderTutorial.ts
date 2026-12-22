import { mkdir, rename, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition, type ChromiumOptions } from '@remotion/renderer';
import type { TutorialVideoProps } from './TutorialVideo.js';
import { compositionId, durationInFrames, FPS, thumbnailId } from './index.js';

export interface RenderInput { props: TutorialVideoProps; outputPath: string; thumbnailPath?: string; onProgress?: (fraction: number) => void; concurrency?: number }
export interface RenderResult { outputPath: string; thumbnailPath?: string; durationInFrames: number; seconds: number }

function browserExecutable(): string | undefined {
  if (process.env.REMOTION_BROWSER_EXECUTABLE) return process.env.REMOTION_BROWSER_EXECUTABLE;
  return ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].find(p => existsSync(p));
}

export async function renderTutorialVideo(input: RenderInput): Promise<RenderResult> {
  await mkdir(dirname(input.outputPath), { recursive: true });
  const serveUrl = await bundle({ entryPoint: resolve('src/remotion/entry.ts'), onProgress: () => undefined });
  const browser = browserExecutable();
  const common = { serveUrl, ...(browser ? { browserExecutable: browser } : {}), chromiumOptions: { gl: (process.env.RENDER_GL || null) as Exclude<ChromiumOptions['gl'], undefined> } };
  // No WebGL in these scenes: Chrome's own software raster beats forcing SwiftShader (RENDER_GL=swangle to opt back in).
  const concurrency = input.concurrency ?? (Number(process.env.RENDER_CONCURRENCY) || undefined);
  try {
    const composition = await selectComposition({ ...common, id: compositionId, inputProps: input.props });
    const frames = durationInFrames(input.props);
    const temp = `${input.outputPath}.part.mp4`;
    await renderMedia({
      ...common,
      composition: { ...composition, durationInFrames: frames, fps: FPS, width: 1920, height: 1080 },
      inputProps: input.props,
      codec: 'h264',
      muted: true,
      pixelFormat: 'yuv420p',
      crf: 20,
      outputLocation: temp,
      overwrite: true,
      // Remotion's default (half the cores) measured faster than all cores on the 2-core GitHub runner.
      ...(concurrency ? { concurrency } : {}),
      onProgress: ({ progress }) => input.onProgress?.(progress),
    });
    await rename(temp, input.outputPath);
    let thumbnailPath: string | undefined;
    if (input.thumbnailPath) {
      const code = input.props.script.scenes.find(s => s.kind === 'code');
      const thumbProps = { title: input.props.script.title, ...(code && code.kind === 'code' ? { code: code.code, language: code.language } : {}), ...(input.props.brand ? { brand: input.props.brand } : {}) };
      const thumb = await selectComposition({ ...common, id: thumbnailId, inputProps: thumbProps });
      await renderStill({ ...common, composition: thumb, inputProps: thumbProps, output: input.thumbnailPath, imageFormat: 'jpeg', jpegQuality: 90, overwrite: true });
      thumbnailPath = input.thumbnailPath;
    }
    return { outputPath: input.outputPath, ...(thumbnailPath ? { thumbnailPath } : {}), durationInFrames: frames, seconds: frames / FPS };
  } finally {
    await rm(serveUrl, { recursive: true, force: true });
  }
}
