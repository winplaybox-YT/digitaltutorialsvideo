import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateProject } from '../src/domain.js';
import { extractCommands, heading, planLesson, planTutorial } from '../src/planner.js';
import { tokenCoverage } from '../src/enrich.js';
import { parseTranscript, spokenText } from '../src/transcript.js';
import example from '../content/projects/example.json' with { type: 'json' };

const sample = readFileSync('content/samples/express-api.txt', 'utf8');

describe('tutorial project contracts', () => {
  it('requires affirmative transcript rights', () => {
    expect(() => validateProject({ ...example, course: { ...example.course, lessons: [{ ...example.course.lessons[0], rights: { confirmed: false } }] } })).toThrow();
  });

  it('keeps the legacy flat plan stable for the course CLI', () => {
    const lesson = validateProject(example).course!.lessons[0]!;
    const scenes = planLesson(lesson);
    expect(scenes[0]?.kind).toBe('hook');
    expect(scenes.at(-1)?.kind).toBe('cta');
    expect(scenes.map(s => s.id)).toEqual(planLesson(lesson).map(s => s.id));
  });
});

describe('planTutorial', () => {
  const script = planTutorial({ title: 'Build your first Express API', transcript: sample });

  it('picks a visual that matches what is being explained', () => {
    const kinds = script.scenes.map(s => s.kind);
    expect(kinds[0]).toBe('title');
    expect(kinds).toEqual(expect.arrayContaining(['terminal', 'definition', 'code', 'diagram', 'comparison', 'recap', 'cta']));
    const terminal = script.scenes.find(s => s.kind === 'terminal');
    expect(terminal?.kind === 'terminal' && terminal.commands.map(c => c.cmd)).toEqual(['npm init -y', 'npm install express']);
    const diagram = script.scenes.find(s => s.kind === 'diagram');
    expect(diagram?.kind === 'diagram' && diagram.nodes.map(n => n.label)).toEqual(['Browser', 'Express Router', 'Route Handler', 'JSON Response']);
  });

  it('keeps the explanation after a code block on the code, moving the focus to the discussed lines', () => {
    const code = script.scenes.filter(s => s.kind === 'code');
    expect(code.length).toBe(2);
    const continued = code[1]!;
    expect(continued.kind === 'code' && continued.continued).toBe(true);
    expect(continued.kind === 'code' && continued.focus.length).toBeGreaterThanOrEqual(2);
    expect(continued.kind === 'code' && continued.filename).toBe('server.js');
  });

  it('narrates every transcript sentence once and in order', () => {
    const narrated = script.scenes.filter(s => s.kind !== 'recap' && s.kind !== 'cta').map(s => s.narration).join(' ');
    const coverage = tokenCoverage(spokenText(parseTranscript(sample)), narrated);
    expect(coverage.recall).toBe(1);
    expect(coverage.precision).toBe(1);
  });

  it('is deterministic and marks chapters', () => {
    expect(planTutorial({ title: 'Build your first Express API', transcript: sample })).toEqual(script);
    expect(script.scenes[0]?.chapter).toBe('Introduction');
    expect(script.scenes.filter(s => s.chapter).length).toBeGreaterThanOrEqual(3);
  });

  it('works on a plain untimed paragraph without code', () => {
    const plain = planTutorial({ title: 'Variables in Python', transcript: 'A variable is a name that points to a value in memory. You create one with the equals sign. Python figures out the type for you. First, open the Python shell. Then type x equals five. Finally, print x to see the value.' });
    expect(plain.scenes.map(s => s.kind)).toEqual(expect.arrayContaining(['title', 'steps']));
  });
});

describe('helpers', () => {
  it('only treats real commands as terminal commands', () => {
    expect(extractCommands('Run npm install express, then git commit -m "first".')).toEqual(['npm install express', 'git commit -m']);
    expect(extractCommands('Node is great and git is a version control system.')).toEqual([]);
  });
  it('builds short headings', () => {
    expect(heading('So in this video we will build a small Express API with Node.js.')).toBe('Build a small Express API with Node.js');
    expect(heading('For example, a list.')).toBe('');
  });
});
