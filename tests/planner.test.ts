import { describe, expect, it } from 'vitest';
import { validateProject } from '../src/domain.js';
import { planLesson } from '../src/planner.js';
import example from '../content/projects/example.json' with { type: 'json' };

describe('tutorial project contracts', () => {
  it('requires affirmative transcript rights', () => {
    expect(() => validateProject({ ...example, course: { ...example.course, lessons: [{ ...example.course.lessons[0], rights: { confirmed: false } }] } })).toThrow();
  });

  it('plans stable hook, content, recap and CTA scenes', () => {
    const project = validateProject(example);
    const lesson = project.course!.lessons[0]!;
    const scenes = planLesson(lesson);
    expect(scenes[0]?.kind).toBe('hook');
    expect(scenes.at(-2)?.kind).toBe('recap');
    expect(scenes.at(-1)?.kind).toBe('cta');
    expect(scenes.map(s => s.id)).toEqual(planLesson(lesson).map(s => s.id));
  });
});
