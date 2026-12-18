import { describe, expect, it } from 'vitest';
import { captionsFromTimings, chapterText, chapters, toSrt, toVtt } from '../src/captions.js';
import { buildMetadata } from '../src/metadata.js';
import { planTutorial } from '../src/planner.js';
import type { NarrationTimings } from '../src/script.js';

const timings: NarrationTimings = { duration: 40, segments: [
  { id: 'a', start: 0, end: 12, sentences: [{ text: 'One two three four five six seven eight nine ten eleven twelve.', start: 0, end: 6 }] },
  { id: 'b', start: 12, end: 25, sentences: [{ text: 'Short one.', start: 12, end: 13 }] },
  { id: 'c', start: 25, end: 40, sentences: [{ text: 'Last.', start: 25, end: 26 }] },
] };

describe('captions and chapters', () => {
  it('splits long sentences into timed lines with word timings inside the sentence', () => {
    const lines = captionsFromTimings(timings);
    expect(lines.length).toBe(4);
    expect(lines[0]!.words[0]!.start).toBe(0);
    expect(lines[1]!.end).toBeCloseTo(6, 2);
    expect(toVtt(lines)).toMatch(/^WEBVTT\n\n1\n00:00:00.000 --> /);
    expect(toSrt(lines)).toMatch(/^1\n00:00:00,000 --> /);
  });
  it('needs three chapters at least 10 s apart starting at 0:00', () => {
    expect(chapters([{ id: 'a', chapter: 'Intro' }, { id: 'b', chapter: 'Middle' }, { id: 'c', chapter: 'End' }], timings)).toEqual([{ start: 0, title: 'Intro' }, { start: 12, title: 'Middle' }, { start: 25, title: 'End' }]);
    expect(chapters([{ id: 'a', chapter: 'Intro' }, { id: 'b', chapter: 'Middle' }], timings)).toEqual([]);
    expect(chapterText([{ start: 0, title: 'Intro' }, { start: 75, title: 'Next' }])).toBe('0:00 Intro\n1:15 Next');
  });
  it('writes YouTube metadata with chapters, playlist and bounded tags', () => {
    const script = planTutorial({ title: 'Build your first Express API', transcript: 'Express is a minimal web framework for Node.js and it is great. Run npm install express to add it. Then write the server code and start it.' });
    const meta = buildMetadata(script, [{ start: 0, title: 'Intro' }, { start: 20, title: 'Install' }, { start: 40, title: 'Server' }], { playlistTitle: 'Node basics' });
    expect(meta.title).toBe('Build your first Express API');
    expect(meta.description).toContain('Chapters:\n0:00 Intro\n0:20 Install\n0:40 Server');
    expect(meta.description).toContain('"Node basics" playlist');
    expect(meta.tags.join(',').length).toBeLessThanOrEqual(500);
    expect(meta.categoryId).toBe('27');
  });
});
