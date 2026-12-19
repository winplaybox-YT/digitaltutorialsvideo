import type { TutorialScript } from './script.js';
import { chapterText } from './captions.js';

export interface VideoMetadata { title: string; description: string; tags: string[]; categoryId: string; language: string }

/** YouTube title/description/tags from the script: summary, chapters, what you will learn, playlist and hashtags. */
export function buildMetadata(script: TutorialScript, chapters: { start: number; title: string }[], options: { playlistTitle?: string; extraDescription?: string; title?: string } = {}): VideoMetadata {
  const title = (options.title ?? script.title).trim().slice(0, 100);
  const learn = [...new Set(script.scenes.flatMap(s => s.kind === 'recap' ? s.points : []))].slice(0, 6);
  const hashtags = [...new Set(script.tags.filter(t => /^[a-z0-9+#.]{2,20}$/i.test(t) && !['tutorial', 'programming', 'coding'].includes(t.toLowerCase())).map(t => `#${t.replace(/[^a-z0-9]/gi, '')}`))].filter(h => h.length > 2).slice(0, 2);
  const parts = [
    script.summary,
    learn.length ? `What you will learn:\n${learn.map(l => `• ${l.replace(/…$/, '')}`).join('\n')}` : '',
    chapters.length ? `Chapters:\n${chapterText(chapters)}` : '',
    options.playlistTitle ? `This lesson is part of the "${options.playlistTitle}" playlist.` : '',
    options.extraDescription ?? '',
    ['#tutorial', '#programming', ...hashtags].join(' '),
  ].filter(Boolean);
  let description = parts.join('\n\n').replace(/[<>]/g, '');
  if (description.length > 5000) description = description.slice(0, 4990);
  const tags: string[] = [];
  let budget = 480;
  for (const tag of [...script.tags, 'tutorial', 'digital tutorials']) {
    const clean = tag.replace(/[<>,]/g, '').trim().slice(0, 60);
    if (!clean || tags.includes(clean) || clean.length + 1 > budget) continue;
    tags.push(clean);
    budget -= clean.length + (clean.includes(' ') ? 3 : 1);
  }
  return { title, description, tags, categoryId: '27', language: script.language };
}
