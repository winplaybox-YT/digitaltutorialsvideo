import { loadProject, produceCourse, produceLesson } from './pipeline.js';
const [, , command, input = 'content/projects/example.json', ...args] = process.argv;
const project = await loadProject(input);
const upload = args.includes('--upload');
const scheduleArg = args.find(arg => arg.startsWith('--schedule='))?.slice('--schedule='.length);
const options = { upload, ...(scheduleArg ? { scheduleStart: scheduleArg } : {}) };
if (command === 'lesson') {
  const lessonId = args.find(arg => arg.startsWith('--lesson='))?.slice('--lesson='.length) ?? project.lessonId;
  const lesson = project.mode === 'course' ? project.course?.lessons.find(item => item.id === lessonId) : project.lesson;
  if (!lesson) throw new Error(`Lesson not found: ${lessonId ?? '(missing)'}`);
  console.log(JSON.stringify(await produceLesson(project, lesson, options), null, 2));
} else if (command === 'course') {
  console.log(JSON.stringify(await produceCourse(project, options), null, 2));
} else {
  throw new Error('Usage: npm run produce -- lesson|course <project.json> [--lesson=id] [--upload] [--schedule=ISO]');
}
