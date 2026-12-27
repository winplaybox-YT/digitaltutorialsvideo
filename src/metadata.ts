import type { TutorialScript } from './script.js';
import { chapterText } from './captions.js';
import { heading, shorten } from './planner.js';
import { parseTranscript, spokenText } from './transcript.js';

export interface ScoreCheck { id: string; label: string; passed: boolean; points: number; maxPoints: number }
export interface VideoMetadata {
  title: string;
  description: string;
  keywords: string[];
  hashtags: string[];
  tags: string[];
  categoryId: string;
  language: string;
  seoScore: number;
  keywordScore: number;
  seoChecklist: ScoreCheck[];
  keywordChecklist: ScoreCheck[];
}

export interface MetadataOptions {
  playlistTitle?: string;
  extraDescription?: string;
  title?: string;
  primaryKeyword?: string;
}

const GENERIC_TITLE = /^(digital tutorial|tutorial|untitled|video)$/i;
const ACTION = /\b(build|create|make|learn|understand|install|setup|set up|write|deploy|connect|use|implement|master|explained)\b/i;
const FORMAT = /\b(tutorial|guide|explained|course|lesson|walkthrough)\b/i;
const CLICKBAIT = /\b(shocking|insane|crazy|you won'?t believe|secret nobody|guaranteed viral)\b/i;
const MINOR = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'vs', 'with']);
const ACRONYMS = new Set(['ai', 'api', 'ci', 'cd', 'cli', 'css', 'dns', 'dom', 'git', 'html', 'http', 'https', 'jwt', 'json', 'oauth', 'orm', 'rest', 'sdk', 'seo', 'sql', 'ssh', 'svg', 'ui', 'ux', 'vtt', 'xml']);
const TECH_CASE: Record<string, string> = {
  'node.js': 'Node.js', nodejs: 'Node.js', javascript: 'JavaScript', typescript: 'TypeScript', express: 'Express', 'express api': 'Express API', 'rest api': 'REST API', 'express.js': 'Express.js', react: 'React', 'react.js': 'React.js', nextjs: 'Next.js', 'next.js': 'Next.js', vue: 'Vue', 'vue.js': 'Vue.js', python: 'Python', django: 'Django', flask: 'Flask', fastapi: 'FastAPI', mongodb: 'MongoDB', postgresql: 'PostgreSQL', mysql: 'MySQL', docker: 'Docker', kubernetes: 'Kubernetes', github: 'GitHub', firebase: 'Firebase', supabase: 'Supabase', tailwind: 'Tailwind', 'tailwind css': 'Tailwind CSS', vite: 'Vite', redis: 'Redis', flutter: 'Flutter', dart: 'Dart', java: 'Java', kotlin: 'Kotlin', rust: 'Rust', go: 'Go',
};
const STOP = new Set(['about', 'after', 'again', 'all', 'also', 'am', 'an', 'and', 'are', 'as', 'at', 'back', 'be', 'because', 'been', 'before', 'being', 'but', 'by', 'can', 'could', 'do', 'does', 'doing', 'down', 'each', 'every', 'for', 'from', 'get', 'go', 'going', 'had', 'has', 'have', 'he', 'here', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just', 'let', 'lets', 'like', 'me', 'more', 'my', 'now', 'of', 'on', 'one', 'or', 'our', 'out', 'over', 'really', 'right', 'she', 'should', 'so', 'some', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too', 'up', 'us', 'use', 'very', 'was', 'we', 'what', 'when', 'where', 'which', 'while', 'will', 'with', 'you', 'your', 'video', 'lesson', 'tutorial', 'course', 'today', 'welcome', 'hello', 'build', 'create', 'make', 'learn', 'using', 'first', 'small', 'simple', 'little', 'thing', 'things', 'way', 'need', 'want', 'going']);
const TITLE_GENERIC = new Set([...MINOR, 'tutorial', 'tutorials', 'guide', 'guides', 'explained', 'explanation', 'course', 'lesson', 'lessons', 'walkthrough', 'beginner', 'beginners', 'complete', 'full', 'learn', 'learning', 'how', 'step', 'from', 'scratch', 'master', 'mastering', 'masterclass', 'quick', 'easy', 'simple', 'practical', 'introduction', 'intro', 'basics', 'fundamentals', 'digital', 'skills', 'coding', 'programming', 'using']);

/** True when the operator left the title blank or kept the placeholder. */
export function isGenericTitle(title: string | undefined): boolean {
  return !title?.trim() || GENERIC_TITLE.test(title.trim());
}

/** Deterministic topic extraction used before scene planning, so the title card, thumbnail and metadata all agree. */
export function deriveTitle(transcript: string, seedTitle?: string): string {
  const spoken = spokenText(parseTranscript(transcript));
  const seed = cleanTitle(seedTitle ?? '');
  const primary = primaryKeyword(spoken, seed);
  const sentences = spoken.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean).slice(0, 16);
  const actionSentence = sentences.find(s => ACTION.test(s) && !/^(hi|hello|welcome)\b/i.test(s))
    ?? sentences.find(s => heading(s).length >= 12)
    ?? sentences[0]
    ?? primary;
  let core = smartTitleCase(heading(actionSentence) || actionSentence.replace(/[.!?]+$/, ''));
  core = cleanTitle(core).replace(/\s+/g, ' ');
  core = core.replace(/\b(?:a|an)\s+(?:small|simple)\s+([A-Za-z])/i, (_m, next: string) => `${/[aeiou]/i.test(next) ? 'an' : 'a'} ${next}`);
  if (!core || core.length < 8 || /^(welcome|introduction)$/i.test(core)) core = `${primary} Explained`;
  if (primary && !includesPhrase(core, primary)) core = shorten(`${primary}: ${core}`, 82);

  let title = core;
  if (!FORMAT.test(title)) {
    const suffix = primary && !includesPhrase(title, primary) ? `${primary} Tutorial` : 'Beginner Tutorial';
    title = `${title} – ${suffix}`;
  }
  if (title.length < 45 && !/beginner/i.test(title)) title = title.replace(/\s*–\s*Beginner Tutorial$/i, ' for Beginners – Tutorial');
  title = cleanTitle(title).slice(0, 100).replace(/[\s:;,.–—-]+$/, '');
  if (title.length > 88) {
    const compact = cleanTitle(core);
    title = compact.length >= 20 ? compact.slice(0, 88).replace(/[\s:;,.–—-]+$/, '') : title.slice(0, 88);
  }
  return smartTitleCase(title);
}

/** Uses the optional Creator/model completion for a natural title, but never accepts a worse or inaccurate result. */
export async function resolveVideoTitle(input: { transcript: string; title?: string; complete?: (system: string, prompt: string) => Promise<string> }): Promise<string> {
  const fallback = deriveTitle(input.transcript, input.title);
  if (!input.complete) return fallback;
  const primary = primaryKeyword(spokenText(parseTranscript(input.transcript)), input.title ?? '');
  const excerpt = spokenText(parseTranscript(input.transcript)).slice(0, 6000);
  try {
    const raw = await input.complete(
      'Write one accurate YouTube title for a programming/digital-skills tutorial. Return only JSON: {"title":"..."}. The title must be 45-75 characters when possible, put the main keyword near the beginning, be specific and useful, and must not use clickbait, emojis, hashtags, unsupported numbers, or claims not in the transcript.',
      `Main keyword: ${primary}\nExisting title/seed (may be blank): ${input.title ?? ''}\nTranscript excerpt:\n${excerpt}`,
    );
    const candidate = parseAiTitle(raw);
    if (!candidate || candidate.length < 20 || candidate.length > 100 || /[<>]/.test(candidate) || CLICKBAIT.test(candidate)) return fallback;
    if (unsupportedTitleTerms(candidate, `${excerpt}\n${input.title ?? ''}\n${primary}`).length) return fallback;
    const clean = smartTitleCase(candidate);
    return titleQuality(clean, primary) >= titleQuality(fallback, primary) ? clean : fallback;
  } catch {
    return fallback;
  }
}

/** YouTube title/description/keywords/hashtags/tags from the script. Scores are deterministic checks, not a ranking guarantee. */
export function buildMetadata(script: TutorialScript, chapters: { start: number; title: string }[], options: MetadataOptions = {}): VideoMetadata {
  const title = cleanTitle((options.title ?? script.title).trim()).slice(0, 100);
  const corpus = [script.title, script.summary, ...script.scenes.map(s => [s.narration, 'heading' in s ? s.heading : '', 'keyTerms' in s ? s.keyTerms.join(' ') : ''].join(' '))].join(' ');
  const primary = smartTitleCase(options.primaryKeyword ?? primaryKeyword(corpus, title));
  const keywords = seoKeywords(script, title, primary);
  const hashtags = seoHashtags(primary, keywords);
  const learn = [...new Set(script.scenes.flatMap(s => s.kind === 'recap' ? s.points : []))].slice(0, 6);
  const summary = cleanDescription(script.summary || script.scenes.find(s => s.kind !== 'title')?.narration || `Learn ${primary} step by step.`);
  const topicLine = `In this ${primary} tutorial, you will learn the core ideas step by step${learn.length ? `, including: ${humanList(learn.map(l => l.replace(/…$/, '').toLowerCase()))}` : `, with practical ${primary} examples`}.`;
  const relatedTopics = keywords.filter(k => !includesPhrase(k, primary)).slice(0, 8);
  const topicsLine = `Topics covered: ${[...relatedTopics, 'step-by-step examples', 'best practices'].slice(0, 8).join(', ')}.`;
  const parts = [
    `${ensureSentence(summary)}\n\n${topicLine}`,
    learn.length ? `What you will learn:\n${learn.map(l => `• ${l.replace(/…$/, '')}`).join('\n')}` : '',
    topicsLine,
    chapters.length ? `Chapters:\n${chapterText(chapters)}` : '',
    options.playlistTitle ? `This lesson is part of the "${options.playlistTitle}" playlist.` : '',
    options.extraDescription ?? '',
    hashtags.join(' '),
  ].filter(Boolean);
  let description = parts.join('\n\n').replace(/[<>]/g, '');
  if (description.length > 5000) description = description.slice(0, 4990);
  const tags = fitTags(keywords);
  const draft = { title, description, keywords, hashtags, tags, categoryId: '27', language: script.language };
  const scored = scoreMetadata(draft, primary);
  return { ...draft, ...scored };
}

export function scoreMetadata(input: { title: string; description: string; keywords: string[]; hashtags: string[]; tags: string[] }, primaryKeyword: string): Pick<VideoMetadata, 'seoScore' | 'keywordScore' | 'seoChecklist' | 'keywordChecklist'> {
  const primary = primaryKeyword.toLowerCase();
  const title = input.title.toLowerCase();
  const description = input.description.toLowerCase();
  const first160 = description.slice(0, 160);
  const tags = input.tags.map(t => t.toLowerCase());
  const longTail = tags.filter(t => t.split(/\s+/).length >= 3);
  const primaryCount = countOccurrences(description, primary);
  const seoChecklist: ScoreCheck[] = [
    check('title-length', 'Title is 45-75 characters', input.title.length >= 45 && input.title.length <= 75, 10),
    check('title-keyword-early', 'Main keyword appears in the first 40 title characters', title.slice(0, 40).includes(primary), 12),
    check('title-intent', 'Title has a clear learning intent', ACTION.test(input.title), 8),
    check('title-format', 'Title says tutorial, guide or explained', FORMAT.test(input.title), 6),
    check('title-safe', 'Title avoids clickbait and HTML', !CLICKBAIT.test(input.title) && !/[<>]/.test(input.title), 4),
    check('description-keyword-first', 'Main keyword is in the first 160 description characters', first160.includes(primary), 12),
    check('description-length', 'Description has at least 350 characters of useful context', input.description.length >= 350, 8),
    check('description-natural-repetition', 'Main keyword is repeated naturally 2-5 times', primaryCount >= 2 && primaryCount <= 5, 7),
    check('description-learning', 'Description includes concrete learning outcomes', /what you will learn:/i.test(input.description), 7),
    check('description-chapters', 'Description includes timestamped chapters', /chapters:\n\d+:\d{2}/i.test(input.description), 8),
    check('description-topics', 'Description includes related topic keywords', /topics covered:/i.test(input.description) && input.keywords.slice(1, 4).some(k => description.includes(k.toLowerCase())), 7),
    check('hashtags-count', 'Exactly three focused hashtags are present', input.hashtags.length === 3, 6),
    check('hashtag-keyword', 'One hashtag contains the main keyword', input.hashtags.some(h => compact(h) === compact(primary)), 5),
  ];
  const keywordChecklist: ScoreCheck[] = [
    check('primary-tag-first', 'The first tag is the exact main keyword', tags[0] === primary, 20),
    check('keyword-in-title', 'Main keyword is early in the title', title.slice(0, 40).includes(primary), 20),
    check('keyword-in-description', 'Main keyword is in the first description paragraph', first160.includes(primary), 20),
    check('tag-count', '10-15 focused tags are present', input.tags.length >= 10 && input.tags.length <= 15, 12),
    check('long-tail-tags', 'At least four long-tail keyword tags are present', longTail.length >= 4, 12),
    check('tag-coverage', 'Tags cover the main secondary keywords', input.keywords.slice(1, 5).filter(k => tags.includes(k.toLowerCase())).length >= 3, 8),
    check('tag-length', 'Tags stay within YouTube\'s 500 character budget', tagCharacters(input.tags) <= 480, 5),
    check('hashtag-match', 'A hashtag matches the main keyword', input.hashtags.some(h => compact(h) === compact(primary)), 3),
  ];
  return {
    seoScore: seoChecklist.reduce((n, c) => n + c.points, 0),
    keywordScore: keywordChecklist.reduce((n, c) => n + c.points, 0),
    seoChecklist,
    keywordChecklist,
  };
}

function check(id: string, label: string, passed: boolean, maxPoints: number): ScoreCheck {
  return { id, label, passed, points: passed ? maxPoints : 0, maxPoints };
}

function seoKeywords(script: TutorialScript, title: string, primary: string): string[] {
  const corpus = [title, script.summary, ...script.scenes.map(s => s.narration)].join(' ');
  const secondary = rankedTerms(corpus).filter(t => !samePhrase(t, primary) && !includesPhrase(primary, t) && !['open', 'request', 'response', 'server'].includes(t));
  const codeScene = script.scenes.find((s): s is Extract<TutorialScript['scenes'][number], { kind: 'code' }> => s.kind === 'code' && s.language !== 'text');
  const language = codeScene ? languageLabel(codeScene.language) : '';
  const action = actionPhrase(title, primary);
  const candidates = [
    primary,
    `${primary} tutorial`,
    `${primary} for beginners`,
    `learn ${primary}`,
    `${primary} step by step`,
    `${primary} explained for beginners`,
    `${primary} complete guide`,
    action ? `how to ${action}` : '',
    language ? `${language} tutorial` : '',
    language ? `${language} ${primary}` : '',
    ...secondary.slice(0, 6),
    ...secondary.slice(0, 3).map(t => `${t} tutorial`),
    'programming tutorial',
    'coding tutorial',
    'digital tutorials',
  ];
  const out: string[] = [];
  for (const raw of candidates) {
    const clean = smartTitleCase(raw).replace(/[<>,]/g, '').trim().slice(0, 60);
    const key = clean.toLowerCase();
    if (clean.length >= 2 && !out.some(x => x.toLowerCase() === key)) out.push(clean);
  }
  return out.slice(0, 18);
}

export function fitTags(keywords: string[], budget = 470): string[] {
  const tags: string[] = [];
  for (const tag of keywords) {
    if (tags.length >= 15) break;
    const clean = tag.replace(/[<>,]/g, '').trim().slice(0, 60);
    const cost = clean.length + (clean.includes(' ') ? 3 : 1);
    if (!clean || tags.some(t => t.toLowerCase() === clean.toLowerCase()) || cost + 1 > budget) continue;
    tags.push(clean);
    budget -= cost;
  }
  if (tags.length < 10) {
    for (const filler of ['step by step tutorial', 'beginner coding', 'learn programming', 'tech tutorial', 'education']) {
      const cost = filler.length + 3;
      if (tags.length >= 10 || tags.includes(filler) || cost + 1 > budget) continue;
      tags.push(filler);
      budget -= cost;
    }
  }
  return tags;
}

function seoHashtags(primary: string, keywords: string[]): string[] {
  const first = `#${hashtagToken(primary)}`;
  const second = keywords.find(k => !samePhrase(k, primary) && /tutorial|programming|coding/i.test(k)) ?? 'tutorial';
  const tags = [first, `#${hashtagToken(second)}`, '#Programming'];
  return [...new Set(tags.filter(h => h.length > 2))].slice(0, 3);
}

function hashtagToken(text: string): string {
  const clean = text.replace(/[^a-z0-9+#. ]/gi, '').trim();
  if (!clean) return 'Tutorial';
  return clean.split(/\s+/).map(part => {
    const lower = part.toLowerCase();
    if (ACRONYMS.has(lower)) return lower.toUpperCase();
    if (TECH_CASE[lower]) return TECH_CASE[lower]!.replace(/[^a-z0-9+#.]/gi, '');
    return part[0]!.toUpperCase() + part.slice(1).replace(/[^a-z0-9+#.]/gi, '');
  }).join('').slice(0, 40) || 'Tutorial';
}

export function primaryKeyword(text: string, seed = ''): string {
  const combined = `${seed}\n${text}`;
  const phraseScores = new Map<string, number>();
  for (const phrase of Object.keys(TECH_CASE)) {
    if (!phrase.includes(' ') && !['express', 'react', 'python', 'javascript', 'typescript', 'docker', 'flutter', 'firebase', 'supabase', 'django', 'flask', 'fastapi', 'mongodb', 'postgresql', 'mysql', 'kubernetes', 'vite', 'redis', 'java', 'kotlin', 'rust', 'go'].includes(phrase)) continue;
    const count = countOccurrences(combined.toLowerCase(), phrase.toLowerCase());
    if (count) phraseScores.set(TECH_CASE[phrase] ?? smartTitleCase(phrase), count * (phrase.includes(' ') ? 22 : 3) + (combined.toLowerCase().slice(0, 500).includes(phrase) ? 4 : 0));
  }
  const apiPhrase = combined.match(/\b(?:build|create|make|design|implement|use|using|with|for|small|simple|first|your|a|an|the)\s+([A-Za-z][\w.+#-]*\s+API)\b/i)?.[1]
    ?? combined.match(/\b([A-Za-z][\w.+#-]*\s+API)\b/i)?.[1];
  if (apiPhrase) phraseScores.set(smartTitleCase(apiPhrase), (phraseScores.get(smartTitleCase(apiPhrase)) ?? 0) + 24);

  const terms = rankedTerms(combined);
  if (terms.length) {
    const [first, second] = terms;
    if (first && second) {
      const pair1 = `${first} ${second}`.toLowerCase();
      const pair2 = `${second} ${first}`.toLowerCase();
      const lower = combined.toLowerCase();
      const pair = lower.includes(pair1) ? `${first} ${second}` : lower.includes(pair2) ? `${second} ${first}` : '';
      if (pair) phraseScores.set(smartTitleCase(pair), (phraseScores.get(smartTitleCase(pair)) ?? 0) + 7);
    }
    for (const [index, term] of terms.slice(0, 5).entries()) phraseScores.set(smartTitleCase(term), (phraseScores.get(smartTitleCase(term)) ?? 0) + 8 - index);
  }
  const best = [...phraseScores.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return best ?? 'Digital Tutorial';
}

function rankedTerms(text: string): string[] {
  const tokens = text.toLowerCase().match(/[a-z][a-z0-9+#.]{1,}/g) ?? [];
  const counts = new Map<string, number>();
  for (const raw of tokens) {
    const token = raw.replace(/^\.+|\.+$/, '');
    if (token.length < 3 || STOP.has(token) || /^\d+$/.test(token)) continue;
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([term]) => term).slice(0, 12);
}

function languageLabel(language: string): string {
  const lower = language.toLowerCase();
  const labels: Record<string, string> = { js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript', py: 'Python', python: 'Python', sh: 'Shell', bash: 'Bash' };
  return labels[lower] ?? smartTitleCase(language);
}

function actionPhrase(title: string, primary: string): string {
  const lower = title.toLowerCase();
  const action = lower.match(/\b(build|create|install|setup|set up|write|deploy|connect|implement|use)\s+(.+?)(?:\s+[–—-]\s+|$)/);
  if (!action) return '';
  const topic = action[2]!
    .replace(/\b(for beginners|tutorial|guide|explained)\b/gi, '')
    .replace(/^(?:your|my|small|simple|first)\s+/i, '')
    .trim();
  return shorten(`${action[1]} ${topic}`, 55);
}

function titleQuality(title: string, primary: string): number {
  let score = 0;
  if (title.length >= 45 && title.length <= 75) score += 4;
  else if (title.length >= 30 && title.length <= 90) score += 2;
  if (title.toLowerCase().slice(0, 40).includes(primary.toLowerCase())) score += 4;
  if (ACTION.test(title)) score += 2;
  if (FORMAT.test(title)) score += 2;
  if (/[<>]/.test(title) || CLICKBAIT.test(title) || title === title.toUpperCase()) score -= 5;
  return score;
}

function unsupportedTitleTerms(title: string, sourceText: string): string[] {
  const sourceForms = new Set<string>();
  for (const token of titleTokens(sourceText)) {
    for (const form of canonicalTokenForms(token)) {
      sourceForms.add(form);
      sourceForms.add(wordStem(form));
    }
  }
  const unsupported: string[] = [];
  for (const token of titleTokens(title)) {
    if (TITLE_GENERIC.has(token)) continue;
    if (!/^\d+$/.test(token) && token.length <= 2) continue;
    const supported = canonicalTokenForms(token).some(form => sourceForms.has(form) || sourceForms.has(wordStem(form)));
    if (!supported) unsupported.push(token);
  }
  return [...new Set(unsupported)];
}

function canonicalTokenForms(token: string): string[] {
  const canonical = Object.prototype.hasOwnProperty.call(TECH_CASE, token) ? TECH_CASE[token]!.toLowerCase() : token;
  return [...new Set([token, canonical])];
}

function titleTokens(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+(?:[.+#][a-z0-9]+)*|\d+/g) ?? [];
}

function wordStem(token: string): string {
  if (token.includes('.') || token.includes('+') || token.includes('#')) return token;
  if (token.length > 5 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 6 && token.endsWith('ing')) return token.slice(0, -3);
  if (token.length > 5 && token.endsWith('ed')) return token.slice(0, -2);
  if (token.length > 5 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

function parseAiTitle(raw: string): string {
  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  if (json) {
    try {
      const parsed = JSON.parse(json) as { title?: unknown };
      if (typeof parsed.title === 'string') return cleanTitle(parsed.title);
    } catch { /* fall through */ }
  }
  return cleanTitle(raw.split('\n').map(l => l.trim()).find(Boolean) ?? '');
}

function cleanTitle(title: string): string {
  return title.replace(/[<>]/g, '').replace(/[\u0000-\u001f]/g, ' ').replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, ' ').trim();
}

function smartTitleCase(text: string): string {
  const words = cleanTitle(text).split(/\s+/).filter(Boolean);
  return words.map((word, index) => {
    const punctuation = word.match(/^([^A-Za-z0-9+#.]*)(.*?)([^A-Za-z0-9+#.]*)$/);
    const prefix = punctuation?.[1] ?? '';
    const core = punctuation?.[2] ?? word;
    const suffix = punctuation?.[3] ?? '';
    const lower = core.toLowerCase();
    if (!core) return word;
    if (Object.prototype.hasOwnProperty.call(TECH_CASE, lower)) return prefix + TECH_CASE[lower] + suffix;
    if (ACRONYMS.has(lower)) return prefix + lower.toUpperCase() + suffix;
    if (/^[A-Z0-9.+#]+$/.test(core) && core.length <= 8) return prefix + core + suffix;
    if (/[a-z][A-Z]/.test(core) || core.includes('.') || core.includes('#')) return prefix + core + suffix;
    if (MINOR.has(lower) && index > 0 && index < words.length - 1) return prefix + lower + suffix;
    return prefix + lower[0]!.toUpperCase() + lower.slice(1) + suffix;
  }).join(' ');
}

function cleanDescription(text: string): string {
  return ensureSentence(shorten(text.replace(/\s+/g, ' ').trim(), 420));
}

function ensureSentence(text: string): string {
  const clean = text.trim();
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
}

function humanList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

function countOccurrences(text: string, phrase: string): number {
  if (!phrase) return 0;
  const escaped = escapeRegExp(phrase.toLowerCase());
  return (text.toLowerCase().match(new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'g')) ?? []).length;
}

function includesPhrase(text: string, phrase: string): boolean {
  return compact(text).includes(compact(phrase));
}

function samePhrase(a: string, b: string): boolean {
  return compact(a) === compact(b);
}

function compact(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function tagCharacters(tags: string[]): number {
  return tags.reduce((n, tag) => n + tag.length + (tag.includes(' ') ? 3 : 1), 0);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

