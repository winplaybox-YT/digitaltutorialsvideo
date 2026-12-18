import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validateProject, type Lesson, type Project } from './domain.js';
import { planLesson } from './planner.js';
import { KokoroNarrator } from './audio/kokoroNarrator.js';
import { WhisperXAligner } from './audio/whisperxAligner.js';
import { renderTutorial } from './remotion/renderTutorial.js';
import { FfmpegPackager } from './media/ffmpegPackager.js';
import { YouTubePublisher } from './publish/youtubePublisher.js';
import { CreatorIntelligencePublisher } from './publish/creatorIntelligencePublisher.js';

export interface PipelineOptions { outputRoot?: string; upload?: boolean; scheduleStart?: string; intervalMinutes?: number; playlistId?: string; }
export async function produceLesson(project: Project, lesson: Lesson, options: PipelineOptions = {}) {
  const root = resolve(options.outputRoot ?? 'output', project.id, lesson.id); await mkdir(root, { recursive: true });
  const scenes = planLesson(lesson);
  const narration = await new KokoroNarrator().narrate(lesson, resolve(root, 'narration.wav'));
  const alignment = await new WhisperXAligner().align(narration.audioPath, root);
  const rendered = await renderTutorial({ scenes, captions: alignment.segments, title: lesson.title, outputPath: resolve(root, 'rendered.mp4') });
  const packaged = await new FfmpegPackager().package({ renderedVideo: rendered.outputPath, narrationAudio: narration.audioPath, captionsVtt: alignment.vttPath, outputMp4: resolve(root, 'final.mp4'), posterJpg: resolve(root, 'poster.jpg') });
  let published;
  if (options.upload) {
    const scheduled = lesson.youtube.publishAt ?? scheduledAt(options.scheduleStart, lesson.order, options.intervalMinutes ?? 1440);
    const metadata = { title: lesson.title, description: `${lesson.title}\n\n${project.course?.description ?? ''}`, tags: ['tutorial', 'programming', 'digital tutorials'], language: project.course?.language ?? 'en' };
    if (process.env.PUBLISH_VIA_CREATOR_INTELLIGENCE === 'true') {
      const workspaceId = process.env.CREATOR_INTELLIGENCE_WORKSPACE_ID;
      if (!workspaceId) throw new Error('CREATOR_INTELLIGENCE_WORKSPACE_ID is required when Creator Intelligence publishing is enabled');
      published = await new CreatorIntelligencePublisher().publish({ videoPath: packaged.outputMp4, ...(packaged.posterJpg ? { thumbnailPath: packaged.posterJpg } : {}), workspaceId, channelId: project.channel.id, title: metadata.title, description: metadata.description, tags: metadata.tags, ...(scheduled ? { scheduledAt: scheduled } : {}), privacyStatus: lesson.youtube.privacy, ...(options.playlistId ? { playlistId: options.playlistId } : {}), idempotencyKey: `${project.id}:${lesson.id}` });
    } else {
      published = await new YouTubePublisher().publish({ videoPath: packaged.outputMp4, ...(packaged.posterJpg ? { thumbnailPath: packaged.posterJpg } : {}), metadata, ...(scheduled ? { publishAt: scheduled } : {}), privacy: lesson.youtube.privacy, ...(options.playlistId ? { playlistId: options.playlistId } : {}) });
    }
  }
  const manifest = { projectId: project.id, lessonId: lesson.id, scenes, narration, alignment: { engine: alignment.engine, vttPath: alignment.vttPath }, rendered, packaged, ...(published ? { published } : {}) };
  await writeFile(resolve(root, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n'); return manifest;
}
export async function produceCourse(project: Project, options: PipelineOptions = {}) { if (project.mode !== 'course' || !project.course) throw new Error('produceCourse requires a course project'); const results = []; for (const lesson of [...project.course.lessons].sort((a, b) => a.order - b.order)) results.push(await produceLesson(project, lesson, options)); return results; }
function scheduledAt(start: string | undefined, order: number, intervalMinutes: number): string | undefined { if (!start) return undefined; const time = Date.parse(start); if (!Number.isFinite(time)) throw new Error(`Invalid schedule start: ${start}`); return new Date(time + Math.max(0, order - 1) * intervalMinutes * 60_000).toISOString(); }
export async function loadProject(path: string): Promise<Project> { return validateProject(JSON.parse(await readFile(resolve(path), 'utf8'))); }
