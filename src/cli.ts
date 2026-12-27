import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validateProject } from './domain.js';
import { planLesson, planTutorial } from './planner.js';
import { produceTutorial } from './produce.js';
import { resolveVideoTitle } from './metadata.js';

const [, , command, input = 'content/projects/example.json', ...rest] = process.argv;
const flag = (name: string) => rest.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);

if (command === 'plan') {
  const project = validateProject(JSON.parse(await readFile(resolve(input), 'utf8')));
  const lesson = project.mode === 'course' ? project.course?.lessons.find(l => l.id === project.lessonId) : project.lesson;
  if (!lesson) throw new Error('Project must include a lesson or a course lessonId before planning.');
  const output = { projectId: project.id, lessonId: lesson.id, script: planTutorial({ title: lesson.title, transcript: lesson.transcript }), scenes: planLesson(lesson) };
  await mkdir('artifacts', { recursive: true });
  const out = resolve('artifacts', `${project.id}-${lesson.id}.scenes.json`);
  await writeFile(out, JSON.stringify(output, null, 2) + '\n');
  console.log(`Planned ${output.script.scenes.length} scenes -> ${out}`);
} else if (command === 'ingest') {
  const project = validateProject(JSON.parse(await readFile(resolve(input), 'utf8')));
  console.log(JSON.stringify({ projectId: project.id, mode: project.mode, next: 'confirm-transcript-rights', youtubePlaylistSelection: 'optional' }, null, 2));
} else if (command === 'transcript') {
  // npm run tutorial -- <transcript.txt> [--title="optional seed"] [--out=output/x] [--silent] [--plan-only]
  const transcript = await readFile(resolve(input), 'utf8');
  const seed = flag('title');
  const title = await resolveVideoTitle({ transcript, ...(seed ? { title: seed } : {}) });
  if (rest.includes('--plan-only')) {
    console.log(JSON.stringify(planTutorial({ title, transcript }), null, 2));
  } else {
    const result = await produceTutorial({ ...(seed ? { title: seed } : {}), transcript, outDir: flag('out') ?? `output/${Date.now()}`, ...(rest.includes('--silent') ? { narrator: 'silent' as const } : {}), onProgress: (p, pct, d) => console.log(`${p} ${pct}% ${d ?? ''}`) });
    console.log(JSON.stringify({ title: result.script.title, seconds: result.seconds, chapters: result.chapters, metadata: result.metadata, files: result.files }, null, 2));
  }
} else {
  console.error('Usage: npm run ingest|plan -- <project.json> | npm run tutorial -- <transcript.txt> [--title="optional seed"] [--silent] [--plan-only]');
  process.exitCode = 1;
}
