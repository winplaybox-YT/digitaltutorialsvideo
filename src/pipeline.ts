import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validateProject, type Lesson, type Project } from './domain.js';
import { produceTutorial } from './produce.js';
import { YouTubePublisher } from './publish/youtubePublisher.js';
import { CreatorIntelligencePublisher } from './publish/creatorIntelligencePublisher.js';

export interface PipelineOptions { outputRoot?: string; upload?: boolean; scheduleStart?: string; intervalMinutes?: number; playlistId?: string; playlistTitle?: string }

/** Course/lesson production from a project manifest (local or GitHub Actions). Upload is opt-in. */
export async function produceLesson(project: Project, lesson: Lesson, options: PipelineOptions = {}) {
  const root = resolve(options.outputRoot ?? 'output', project.id, lesson.id);
  const next = project.course?.lessons.filter(l => l.order > lesson.order).sort((a, b) => a.order - b.order)[0];
  const produced = await produceTutorial({
    title: lesson.title,
    transcript: lesson.transcript,
    outDir: root,
    language: project.course?.language ?? 'en',
    ...(options.playlistTitle ? { playlistTitle: options.playlistTitle } : project.course ? { playlistTitle: project.course.title } : {}),
    ...(next ? { nextUp: next.title } : {}),
    onProgress: (phase, pct, detail) => console.log(`[${lesson.id}] ${phase} ${pct}% ${detail ?? ''}`),
  });
  let published;
  if (options.upload) {
    if (produced.narration.engine !== 'kokoro') throw new Error('Refusing to upload a video without real narration (NARRATOR=silent is for tests)');
    const scheduled = lesson.youtube.publishAt ?? scheduledAt(options.scheduleStart, lesson.order, options.intervalMinutes ?? 1440);
    const metadata = produced.metadata;
    if (process.env.PUBLISH_VIA_CREATOR_INTELLIGENCE === 'true') {
      const workspaceId = process.env.CREATOR_INTELLIGENCE_WORKSPACE_ID;
      if (!workspaceId) throw new Error('CREATOR_INTELLIGENCE_WORKSPACE_ID is required when Creator Intelligence publishing is enabled');
      published = await new CreatorIntelligencePublisher().publish({ videoPath: produced.files.video, thumbnailPath: produced.files.thumbnail, workspaceId, channelId: project.channel.id, title: metadata.title, description: metadata.description, tags: metadata.tags, ...(scheduled ? { scheduledAt: scheduled } : {}), privacyStatus: lesson.youtube.privacy, ...(options.playlistId ? { playlistId: options.playlistId } : {}), idempotencyKey: `${project.id}:${lesson.id}` });
    } else {
      published = await new YouTubePublisher().publish({ videoPath: produced.files.video, thumbnailPath: produced.files.thumbnail, metadata, ...(scheduled ? { publishAt: scheduled } : {}), privacy: lesson.youtube.privacy, ...(options.playlistId ? { playlistId: options.playlistId } : {}), idempotencyKey: `${project.id}:${lesson.id}`, legacyTitle: lesson.title });
    }
  }
  const manifest = { projectId: project.id, lessonId: lesson.id, seconds: produced.seconds, chapters: produced.chapters, metadata: produced.metadata, files: produced.files, narration: produced.narration, ...(published ? { published } : {}) };
  await writeFile(resolve(root, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

export async function produceCourse(project: Project, options: PipelineOptions = {}) {
  if (project.mode !== 'course' || !project.course) throw new Error('produceCourse requires a course project');
  const results = [];
  for (const lesson of [...project.course.lessons].sort((a, b) => a.order - b.order)) results.push(await produceLesson(project, lesson, options));
  return results;
}

function scheduledAt(start: string | undefined, order: number, intervalMinutes: number): string | undefined {
  if (!start) return undefined;
  const time = Date.parse(start);
  if (!Number.isFinite(time)) throw new Error(`Invalid schedule start: ${start}`);
  return new Date(time + Math.max(0, order - 1) * intervalMinutes * 60_000).toISOString();
}

export async function loadProject(path: string): Promise<Project> {
  return validateProject(JSON.parse(await readFile(resolve(path), 'utf8')));
}
