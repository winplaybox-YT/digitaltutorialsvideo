import { z } from 'zod';

export const ProjectMode = z.enum(['single-video', 'course']);
export const TranscriptRights = z.object({
  confirmed: z.literal(true),
  basis: z.enum(['original', 'licensed', 'public-domain', 'permission-granted']),
  note: z.string().min(10)
});

export const Lesson = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().min(3),
  order: z.number().int().positive(),
  transcript: z.string().min(80),
  rights: TranscriptRights,
  status: z.enum(['draft', 'planned', 'rendered', 'published']).default('draft'),
  youtube: z.object({
    privacy: z.enum(['private', 'unlisted', 'public']).default('private'),
    publishAt: z.string().datetime().optional()
  }).default({ privacy: 'private' })
});

export const Course = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().min(3),
  description: z.string().min(20),
  language: z.string().default('en'),
  lessons: z.array(Lesson).default([])
});

export const Project = z.object({
  schemaVersion: z.literal(1),
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  mode: ProjectMode,
  channel: z.object({
    id: z.string().regex(/^UC[\w-]{20,}$/),
    name: z.string().min(2)
  }),
  courseId: z.string().optional(),
  lessonId: z.string().optional(),
  course: Course.optional(),
  lesson: Lesson.optional(),
  production: z.object({
    voice: z.literal('kokoro'),
    alignment: z.enum(['whisper', 'whisperx']).default('whisperx'),
    renderer: z.literal('remotion'),
    muxer: z.literal('ffmpeg')
  })
});

export type Lesson = z.infer<typeof Lesson>;
export type Course = z.infer<typeof Course>;
export type Project = z.infer<typeof Project>;

export type LegacySceneKind = 'hook' | 'concept' | 'code' | 'diagram' | 'recap' | 'cta';
export interface ScenePlan { id: string; kind: LegacySceneKind; title: string; sourceText: string; durationHintSeconds: number; }

export function validateProject(input: unknown): Project {
  return Project.parse(input);
}
