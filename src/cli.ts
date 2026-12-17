import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validateProject } from './domain.js';
import { planLesson } from './planner.js';

const [, , command, input = 'content/projects/example.json'] = process.argv;
const file = resolve(input);

if (command === 'plan') {
  const project = validateProject(JSON.parse(await readFile(file, 'utf8')));
  const lesson = project.mode === 'course' ? project.course?.lessons.find(l => l.id === project.lessonId) : project.lesson;
  if (!lesson) throw new Error('Project must include a lesson or a course lessonId before planning.');
  const output = { projectId: project.id, lessonId: lesson.id, scenes: planLesson(lesson) };
  const out = resolve('artifacts', `${project.id}-${lesson.id}.scenes.json`);
  await writeFile(out, JSON.stringify(output, null, 2) + '\n');
  console.log(`Planned ${output.scenes.length} scenes -> ${out}`);
} else if (command === 'ingest') {
  const project = validateProject(JSON.parse(await readFile(file, 'utf8')));
  console.log(JSON.stringify({ projectId: project.id, mode: project.mode, next: project.mode === 'course' ? 'select-or-create-course' : 'paste-single-video-transcript' }, null, 2));
} else {
  console.error('Usage: npm run ingest -- <project.json> | npm run plan -- <project.json>');
  process.exitCode = 1;
}
