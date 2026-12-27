import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { planTutorial } from './planner.js';
import { enrichTutorial, type Complete, type EnrichReport } from './enrich.js';
import { KokoroNarrator, SilentNarrator, type NarrationResult } from './audio/kokoroNarrator.js';
import { captionsFromTimings, chapters as buildChapters, toSrt, toVtt } from './captions.js';
import { renderTutorialVideo } from './remotion/renderTutorial.js';
import { FfmpegPackager } from './media/ffmpegPackager.js';
import { buildMetadata, isGenericTitle, resolveVideoTitle, type VideoMetadata } from './metadata.js';
import type { TutorialScript } from './script.js';

export type Phase = 'plan' | 'audio' | 'captions' | 'render' | 'package' | 'done';
export interface ProduceInput {
  /** Optional seed; blank/generic means the title is derived from the transcript automatically. */
  title?: string;
  transcript: string;
  outDir: string;
  language?: string;
  playlistTitle?: string;
  nextUp?: string;
  /** Text model for AI enrichment; omitted = deterministic planner only. */
  complete?: Complete;
  /** A ready script (e.g. edited by hand) skips planning. */
  script?: TutorialScript;
  narrator?: 'kokoro' | 'silent';
  onProgress?: (phase: Phase, pct: number, detail?: string) => void;
}
export interface ProduceResult {
  script: TutorialScript;
  enrichment?: EnrichReport;
  narration: Omit<NarrationResult, 'timings'>;
  chapters: { start: number; title: string }[];
  metadata: VideoMetadata;
  files: { video: string; thumbnail: string; captionsVtt: string; captionsSrt: string; script: string; metadata: string };
  seconds: number;
}

/** Transcript -> script -> narration -> captions -> Remotion render -> MP4 + thumbnail + captions + metadata. */
export async function produceTutorial(input: ProduceInput): Promise<ProduceResult> {
  const out = resolve(input.outDir);
  await mkdir(out, { recursive: true });
  const report = (phase: Phase, pct: number, detail?: string) => input.onProgress?.(phase, Math.round(pct), detail);

  report('plan', 2, 'Creating the SEO title');
  const title = await resolveVideoTitle({ transcript: input.transcript, ...(input.title ? { title: input.title } : {}), ...(input.complete ? { complete: input.complete } : {}) });
  let script = input.script;
  let enrichment: EnrichReport | undefined;
  const planInput = { title, transcript: input.transcript, ...(input.language ? { language: input.language } : {}), outro: input.nextUp ? { nextUp: input.nextUp } : {} };
  if (!script && input.complete) {
    const enriched = await enrichTutorial(planInput, input.complete, (done, total) => report('plan', 2 + (done / total) * 13, `AI scene plan ${done}/${total}`));
    script = enriched.script;
    enrichment = enriched.report;
  }
  script ??= planTutorial(planInput);
  if (!input.script || isGenericTitle(script.title) || input.title) {
    script = { ...script, title, scenes: script.scenes.map(scene => scene.kind === 'title' ? { ...scene, title } : scene) };
  }
  const scriptPath = resolve(out, 'script.json');
  await writeFile(scriptPath, JSON.stringify(script, null, 2) + '\n');

  report('audio', 16, 'Generating narration');
  const narrator = (input.narrator ?? process.env.NARRATOR ?? 'kokoro') === 'silent' ? new SilentNarrator() : new KokoroNarrator();
  const narration = await narrator.narrateScript(script, resolve(out, 'narration.wav'));

  report('captions', 35, 'Captions and chapters');
  const captions = captionsFromTimings(narration.timings);
  const captionsVtt = resolve(out, 'captions.vtt');
  const captionsSrt = resolve(out, 'captions.srt');
  await writeFile(captionsVtt, toVtt(captions));
  await writeFile(captionsSrt, toSrt(captions));
  const chapters = buildChapters(script.scenes, narration.timings);

  report('render', 38, 'Rendering scenes');
  const rendered = await renderTutorialVideo({
    props: { script, timings: narration.timings, captions, chapters },
    outputPath: resolve(out, 'rendered.mp4'),
    thumbnailPath: resolve(out, 'thumbnail.jpg'),
    onProgress: f => report('render', 38 + f * 52, `Rendering ${Math.round(f * 100)}%`),
  });

  report('package', 92, 'Mixing audio');
  const video = resolve(out, 'final.mp4');
  await new FfmpegPackager().package({ renderedVideo: rendered.outputPath, narrationAudio: narration.audioPath, captionsVtt, outputMp4: video });
  const thumbnail = resolve(out, 'thumbnail.jpg');
  if (!rendered.thumbnailPath) await copyFile(rendered.outputPath, thumbnail);

  const metadata = buildMetadata(script, chapters, input.playlistTitle ? { playlistTitle: input.playlistTitle } : {});
  const metadataPath = resolve(out, 'metadata.json');
  await writeFile(metadataPath, JSON.stringify({ ...metadata, chapters, enrichment, narration: { engine: narration.engine, voice: narration.voice } }, null, 2) + '\n');
  report('done', 100, 'Video ready');
  const { timings: _t, ...narrationInfo } = narration;
  return { script, ...(enrichment ? { enrichment } : {}), narration: narrationInfo, chapters, metadata, files: { video, thumbnail, captionsVtt, captionsSrt, script: scriptPath, metadata: metadataPath }, seconds: narration.timings.duration };
}
