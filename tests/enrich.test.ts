import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { acceptWindow, enrichTutorial, extractJson, tokenCoverage, windowsOf } from '../src/enrich.js';

const sample = readFileSync('content/samples/express-api.txt', 'utf8');
const narr = (t: string) => t;

describe('AI enrichment guard rails', () => {
  const windowText = 'Express is a minimal web framework for Node.js. It makes routing simple. Create app.js and add a hello route.';
  const good = JSON.stringify({ scenes: [
    { kind: 'definition', term: 'Express', meaning: 'A minimal web framework for Node.js', narration: narr('Express is a minimal web framework for Node.js. It makes routing simple.') },
    { kind: 'code', heading: 'A hello route', language: 'js', filename: 'app.js', code: "const app = require('express')();\napp.get('/', (req, res) => res.send('hello'));", focus: [{ lines: [2, 2], note: 'The hello route' }, { lines: [5, 9], note: 'out of range' }], narration: 'Create app.js and add a hello route.' },
  ] });

  it('accepts valid scenes, re-ids them and drops impossible focus ranges', () => {
    const scenes = acceptWindow('```json\n' + good + '\n```', windowText, 'w1-');
    expect(scenes.map(s => s.id)).toEqual(['w1-definition-1', 'w1-code-2']);
    expect(scenes[1]?.kind === 'code' && scenes[1].focus).toEqual([{ lines: [2, 2], note: 'The hello route' }]);
  });

  it('rejects output that skips or invents narration', () => {
    const skipped = JSON.stringify({ scenes: [{ kind: 'concept', heading: 'Express', bullets: ['x'], narration: 'Express is great.' }] });
    expect(() => acceptWindow(skipped, windowText, 'w1-')).toThrow(/covers only/);
    const invented = JSON.stringify({ scenes: [{ kind: 'concept', heading: 'Express', bullets: ['x'], narration: `${windowText} Also Express was created in 2010 by a famous engineer who loved coffee and long walks on beaches every single day.` }] });
    expect(() => acceptWindow(invented, windowText, 'w1-')).toThrow(/adds too much/);
    expect(() => acceptWindow('sorry, I cannot', windowText, 'w1-')).toThrow(/not JSON/);
  });

  it('falls back to the planner per window and still returns a valid script', async () => {
    let calls = 0;
    const { script, report } = await enrichTutorial({ title: 'Express API', transcript: sample }, async () => { calls++; return 'not json'; });
    expect(calls).toBe(windowsOf(sample).length);
    expect(report.enriched).toBe(0);
    expect(report.fallbacks.length).toBe(calls);
    expect(script.scenes[0]?.kind).toBe('title');
    expect(script.scenes.at(-1)?.kind).toBe('cta');
  });

  it('uses model scenes when they pass the checks', async () => {
    const window = windowsOf(sample)[0]!;
    const spoken = window.replace(/\[[\d:]+\]\s*/g, '').replace(/```[\s\S]*?```/g, ' ');
    const reply = JSON.stringify({ scenes: [{ kind: 'concept', heading: 'Whole lesson', bullets: ['Everything'], narration: spoken.replace(/\s+/g, ' ').trim() }] });
    const { script, report } = await enrichTutorial({ title: 'Express API', transcript: sample }, async () => reply);
    expect(report.enriched).toBe(1);
    expect(script.scenes[0]?.kind).toBe('title');
    expect(script.scenes.find(s => s.id.startsWith('w1-'))).toBeUndefined(); // first window's scene became the title narration
  });

  it('parses JSON wrapped in prose and measures coverage', () => {
    expect(extractJson('Here you go: {"scenes": []} thanks')).toEqual({ scenes: [] });
    expect(tokenCoverage('a b c d', 'a b c d')).toEqual({ recall: 1, precision: 1 });
    expect(tokenCoverage('a b c d', 'a b').recall).toBe(0.5);
  });
});
