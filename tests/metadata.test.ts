import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMetadata, deriveTitle, resolveVideoTitle } from '../src/metadata.js';
import { planTutorial } from '../src/planner.js';

const sample = readFileSync('content/samples/express-api.txt', 'utf8');

describe('SEO metadata automation', () => {
  it('derives a searchable title from the transcript without manual input', () => {
    const title = deriveTitle(sample);
    expect(title).toContain('Express API');
    expect(title.length).toBeGreaterThanOrEqual(45);
    expect(title.length).toBeLessThanOrEqual(75);
    expect(title).toMatch(/tutorial/i);
  });

  it('does not read inherited Object properties as technology casing', () => {
    const title = deriveTitle('In this lesson we build a constructor for a small JavaScript class. The constructor stores the initial values and prepares the object for use.');
    expect(title.toLowerCase()).not.toContain('native code');
    expect(title.toLowerCase()).not.toContain('function object');
  });

  it('builds complete metadata with maximum internal SEO and keyword checks', () => {
    const title = deriveTitle(sample);
    const script = planTutorial({ title, transcript: sample });
    const metadata = buildMetadata(script, [{ start: 0, title: 'Introduction' }, { start: 42, title: 'Express setup' }]);
    expect(metadata.seoScore).toBe(100);
    expect(metadata.keywordScore).toBe(100);
    expect(metadata.keywords[0]).toBe('Express API');
    expect(metadata.tags[0]).toBe('Express API');
    expect(metadata.tags.length).toBeGreaterThanOrEqual(10);
    expect(metadata.hashtags).toHaveLength(3);
    expect(metadata.description.slice(0, 160).toLowerCase()).toContain('express api');
    expect(metadata.description).toContain('What you will learn:');
    expect(metadata.description).toContain('Chapters:\n0:00 Introduction');
    expect(metadata.seoChecklist.every(check => check.passed)).toBe(true);
    expect(metadata.keywordChecklist.every(check => check.passed)).toBe(true);
  });

  it('uses a valid model title only when it is at least as strong as the deterministic fallback', async () => {
    await expect(resolveVideoTitle({ transcript: sample, complete: async () => '{"title":"Express API Tutorial: Build and Test with Node.js"}' })).resolves.toContain('Express API');
    await expect(resolveVideoTitle({ transcript: sample, complete: async () => 'not a useful title' })).resolves.toBe(deriveTitle(sample));
    await expect(resolveVideoTitle({ transcript: sample, complete: async () => '{"title":"Express API Tutorial: Build and Deploy to AWS"}' })).resolves.toBe(deriveTitle(sample));
    await expect(resolveVideoTitle({ transcript: sample, complete: async () => '{"title":"Express API Tutorial: Build and Test with NodeJS"}' })).resolves.toContain('Node.js');
  });
});
