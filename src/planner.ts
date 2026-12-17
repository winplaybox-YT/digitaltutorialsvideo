import type { Lesson, ScenePlan } from './domain.js';

const SENTENCE = /(?<=[.!?])\s+/;

export function planLesson(lesson: Lesson): ScenePlan[] {
  const sentences = lesson.transcript.trim().split(SENTENCE).map(s => s.trim()).filter(Boolean);
  if (sentences.length === 0) return [];
  const chunks: string[] = [];
  for (let i = 0; i < sentences.length; i += 3) chunks.push(sentences.slice(i, i + 3).join(' '));
  const scenes: ScenePlan[] = [];
  scenes.push({ id: `${lesson.id}-hook`, kind: 'hook', title: lesson.title, sourceText: chunks[0]!, durationHintSeconds: 6 });
  chunks.slice(1).forEach((text, index) => {
    const isCode = /```|npm |pip |import |const |function |SELECT |<\w+/.test(text);
    scenes.push({ id: `${lesson.id}-scene-${String(index + 1).padStart(3, '0')}`, kind: isCode ? 'code' : 'concept', title: isCode ? 'Implementation' : `Concept ${index + 1}`, sourceText: text, durationHintSeconds: Math.max(5, Math.ceil(text.split(/\s+/).length / 2.4)) });
  });
  scenes.push({ id: `${lesson.id}-recap`, kind: 'recap', title: 'Key takeaways', sourceText: 'Review the key ideas and apply them in your own project.', durationHintSeconds: 8 });
  scenes.push({ id: `${lesson.id}-cta`, kind: 'cta', title: 'Build the next step', sourceText: 'Subscribe for the next tutorial and continue the course.', durationHintSeconds: 5 });
  return scenes;
}
