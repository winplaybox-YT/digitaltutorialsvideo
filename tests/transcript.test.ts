import { describe, expect, it } from 'vitest';
import { cleanSpoken, formatTimestamp, parseTranscript } from '../src/transcript.js';

describe('parseTranscript', () => {
  it('reads YouTube-style timestamp lines and joins wrapped lines', () => {
    const p = parseTranscript('0:00\nWelcome to the course\n0:05\nwe start with HTML\nand then CSS.\n1:02:03 Last part.');
    expect(p.timestamped).toBe(true);
    expect(p.segments).toEqual([{ start: 0, text: 'Welcome to the course' }, { start: 5, text: 'we start with HTML and then CSS.' }, { start: 3723, text: 'Last part.' }]);
  });
  it('reads [mm:ss] and SRT/VTT cues', () => {
    expect(parseTranscript('[00:12] Hello there.\n(01:30) - Next idea.').segments).toEqual([{ start: 12, text: 'Hello there.' }, { start: 90, text: 'Next idea.' }]);
    const srt = parseTranscript('1\n00:00:01,000 --> 00:00:03,000\nFirst line.\n\n2\n00:00:04,000 --> 00:00:06,000\nSecond line.\n');
    expect(srt.segments).toEqual([{ start: 1, text: 'First line.' }, { start: 4, text: 'Second line.' }]);
    const vtt = parseTranscript('WEBVTT\n\n00:00.000 --> 00:02.000\n<v Speaker>Hi [music] there.</v>\n');
    expect(vtt.segments).toEqual([{ start: 0, text: 'Hi there.' }]);
  });
  it('keeps fenced code blocks as code segments and splits plain paragraphs', () => {
    const p = parseTranscript('Intro paragraph.\n\nWrite this:\n```python\n    def hi():\n        return 1\n```\nDone.');
    expect(p.timestamped).toBe(false);
    expect(p.segments.map(s => s.code ? `code:${s.code.language}` : s.text)).toEqual(['Intro paragraph.', 'Write this:', 'code:python', 'Done.']);
    expect(p.segments[2]?.code?.code).toBe('def hi():\n    return 1');
  });
  it('cleans filler and formats timestamps', () => {
    expect(cleanSpoken('um so we uh add it , right')).toBe('so we add it, right');
    expect(formatTimestamp(65)).toBe('1:05');
    expect(formatTimestamp(3725)).toBe('1:02:05');
  });
});
