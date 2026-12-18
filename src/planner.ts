import type { Lesson, ScenePlan } from './domain.js';
import { parseTranscript, type ParsedTranscript, type TranscriptSegment } from './transcript.js';
import { TutorialScript, type Scene } from './script.js';

/**
 * Deterministic planner: transcript -> TutorialScript. Every spoken word of the transcript is narrated
 * once, in order; each beat (2-4 sentences) gets the visual that best explains it:
 * real code blocks -> typed code with line focus, spoken commands -> terminal, "first/then/finally" -> steps,
 * "X is ..." -> definition, "X vs Y" -> comparison, "A -> B -> C" -> diagram, otherwise concept bullets.
 */
export interface PlanInput { title: string; transcript: string; language?: string; outro?: { nextUp?: string; cta?: string } }

/** Body scenes only (no title card, recap or CTA): used for one window of a long transcript. */
export function planBody(transcript: string, idPrefix: string): Scene[] {
  const beats = toBeats(parseTranscript(transcript), false);
  const used = new Set<string>();
  const id = (base: string) => { let n = 1; let v = `${idPrefix}${base}-${n}`; while (used.has(v)) v = `${idPrefix}${base}-${++n}`; used.add(v); return v; };
  return beats.map(beat => sceneFor(beat, beat.sentences.join(' ').trim(), id));
}

const GREETING = /^(hi|hello|hey|welcome|namaste|what's up|good (morning|evening|afternoon))\b/i;
const SENTENCE = /(?<=[.!?])\s+(?=[A-Z0-9"'`(]|[a-z_$][\w$]*[.(][\w$])/;
const TARGET_WORDS = 32;
const MAX_WORDS = 60;
const FILLER = /^(so|okay|ok|alright|all right|now|well|right|and|basically|actually|great|cool|anyway)[,!.]?\s+/i;
const LEAD = /^(in this (lesson|video|tutorial|section|part|chapter)[,]?\s*|today[,]?\s*|here[,]?\s*|next[,]?\s*|let's\s+|let us\s+|we('re| are) going to\s+|we will\s+|we'll\s+|i('m| am) going to\s+|i will\s+|i'll\s+|you('re| are) going to\s+|you will\s+|you can\s+|we can\s+|we need to\s+|you need to\s+|go ahead and\s+|start by\s+)+/i;
const COMMAND = /(?:^|[\s"'`(])((?:sudo\s+)?(?:npm|npx|pnpm|yarn|bun|pip3?|python3?|node|deno|git|cd|mkdir|touch|ls|cat|docker(?:\s+compose)?|kubectl|brew|apt(?:-get)?|cargo|go|dotnet|flutter|dart|java|javac|gradle|mvn|composer|php|ruby|gem|rails|curl|wget|chmod|ssh|tsc|vite|next|expo)\s+[^\s,;.!?"'`)][^,;!?"'`)]*?)(?=(?:,|;|!|\?|\.(?:\s|$)|\s+(?:and then|then|and|to|which|so that|in order)\s|["'`)]|$))/g;
const STEP_LEAD = /^(first(ly)?|second(ly)?|third(ly)?|fourth|fifth|next|then|after that|afterwards|finally|lastly|step (one|two|three|four|five|\d+))\b[,:]?\s*/i;
const DEFINITION = /^(?:an?\s+|the\s+)?([`"']?[A-Za-z][\w.+#-]*(?:\s+[A-Za-z][\w.+#-]*){0,3}[`"']?)\s+(?:is|are|means|refers to|stands for)\s+(.{12,})$/i;
const COMPARE = /\b(?:([\w.+#-]+(?:\s[\w.+#-]+)?)\s+(?:vs\.?|versus)\s+([\w.+#-]+(?:\s[\w.+#-]+)?)|difference between\s+([\w.+#-]+(?:\s[\w.+#-]+)?)\s+and\s+([\w.+#-]+(?:\s[\w.+#-]+)?))/i;

export function planTutorial(input: PlanInput): TutorialScript {
  const parsed = parseTranscript(input.transcript);
  const beats = toBeats(parsed);
  const scenes: Scene[] = [];
  const used = new Set<string>();
  const id = (base: string) => { let n = 1; let v = `${base}-${n}`; while (used.has(v)) v = `${base}-${++n}`; used.add(v); return v; };

  let lastCode: Extract<Scene, { kind: 'code' }> | undefined;
  beats.forEach((beat, index) => {
    const narration = beat.sentences.join(' ').trim();
    if (index === 0 && !beat.code) {
      const subtitle = shorten(stripLead(beat.sentences.find(x => !GREETING.test(x)) ?? ''), 140);
      scenes.push({ id: id('title'), kind: 'title', title: input.title.slice(0, 120), ...(subtitle ? { subtitle } : {}), narration, chapter: 'Introduction' });
      return;
    }
    const scene = sceneFor(beat, narration, id);
    // Explanation right after a code block stays on the code, with the focus moving to the lines discussed.
    if (scene.kind === 'concept' && lastCode && scenes.at(-1)?.kind === 'code') {
      const focus = codeFocus(lastCode.code, beat.sentences, 2);
      if (focus.length) {
        scenes.push({ ...lastCode, id: id('code'), heading: beat.sentences.map(heading).find(Boolean) || lastCode.heading, focus, narration, continued: true, chapter: undefined } as Scene);
        delete (scenes.at(-1) as { chapter?: string }).chapter;
        return;
      }
    }
    lastCode = scene.kind === 'code' ? scene : undefined;
    scenes.push(scene);
  });

  assignChapters(scenes, beats);
  const points = recapPoints(scenes);
  if (points.length) scenes.push({ id: id('recap'), kind: 'recap', heading: 'Key takeaways', points, narration: `Let's recap. ${points.map(p => sentence(p)).join(' ')}`, chapter: 'Recap' });
  scenes.push({ id: id('cta'), kind: 'cta', heading: 'Keep building', ...(input.outro?.nextUp ? { nextUp: input.outro.nextUp } : {}), narration: input.outro?.cta ?? 'If this helped, subscribe and continue with the next lesson in this playlist.', ...(points.length ? {} : { chapter: 'Wrap up' }) });
  if (scenes.length < 2) scenes.unshift({ id: id('title'), kind: 'title', title: input.title.slice(0, 120), narration: input.title });
  if (!scenes[0]!.chapter) scenes[0]!.chapter = 'Introduction';

  return TutorialScript.parse({ title: input.title.slice(0, 100), summary: summarize(parsed), language: input.language ?? 'en', tags: tagsFrom(input.title, scenes), scenes });
}

interface Beat { sentences: string[]; code?: { language: string; code: string }; start?: number }

function toBeats(parsed: ParsedTranscript, splitHook = true): Beat[] {
  const beats: Beat[] = [];
  let current: Beat = { sentences: [] };
  let words = 0;
  const flush = () => { if (current.sentences.length || current.code) beats.push(current); current = { sentences: [] }; words = 0; };
  parsed.segments.forEach((seg: TranscriptSegment) => {
    if (seg.code) {
      // A code block belongs to what was said just before it ("open server.js and write ...").
      if (!current.sentences.length && beats.length > 1 && !beats.at(-1)!.code) current = beats.pop()!;
      current.code = seg.code;
      flush();
      return;
    }
    // A new timestamp usually means a new thought: start a new beat once the current one has some substance.
    if (seg.start !== undefined && words >= 12) flush();
    seg.text.split(SENTENCE).map(t => t.trim()).filter(Boolean).forEach((s, k) => {
      const n = s.split(/\s+/).length;
      const isStep = STEP_LEAD.test(s) && current.sentences.some(x => STEP_LEAD.test(x));
      if (current.sentences.length && (words + n > MAX_WORDS || (words >= TARGET_WORDS && !isStep))) flush();
      if (!current.sentences.length && seg.start !== undefined && k === 0) current.start = seg.start;
      current.sentences.push(s);
      words += n;
    });
  });
  flush();
  // The opening beat is the hook over the title card: keep it short.
  const first = beats[0];
  if (splitHook && first && !first.code && first.sentences.length > 2) beats.splice(0, 1, { ...first, sentences: first.sentences.slice(0, 2) }, { sentences: first.sentences.slice(2) });
  return beats;
}

function sceneFor(beat: Beat, narration: string, id: (b: string) => string): Scene {
  const first = beat.sentences[0] ?? narration;
  if (beat.code) {
    const code = beat.code.code.split('\n').slice(0, 60).join('\n');
    const filename = guessFilename(narration, beat.code.language);
    const codeHeading = beat.sentences.map(heading).find(Boolean);
    return { id: id('code'), kind: 'code', heading: codeHeading || 'Writing the code', language: beat.code.language, ...(filename ? { filename } : {}), code, focus: codeFocus(code, beat.sentences), narration: narration || 'Here is the code for this step.' };
  }
  const commands = extractCommands(narration);
  if (commands.length) return { id: id('terminal'), kind: 'terminal', heading: heading(first) || 'In the terminal', commands: commands.slice(0, 6).map(cmd => ({ cmd })), narration };
  const steps = beat.sentences.filter(s => STEP_LEAD.test(s));
  if (steps.length >= 2) {
    const items = beat.sentences.map(s => shorten(stripLead(s.replace(STEP_LEAD, '')), 120)).filter(i => i.length > 2).slice(0, 8);
    if (items.length >= 2) return { id: id('steps'), kind: 'steps', heading: heading(beat.sentences.find(s => !STEP_LEAD.test(s)) ?? first) || 'Step by step', items, narration };
  }
  const cmp = narration.match(COMPARE);
  if (cmp) {
    const a = (cmp[1] ?? cmp[3] ?? '').trim();
    const b = (cmp[2] ?? cmp[4] ?? '').trim();
    const left = beat.sentences.filter(s => s.toLowerCase().includes(a.toLowerCase()) && !s.toLowerCase().includes(b.toLowerCase()));
    const right = beat.sentences.filter(s => s.toLowerCase().includes(b.toLowerCase()) && !s.toLowerCase().includes(a.toLowerCase()));
    if (a && b && left.length && right.length) return { id: id('compare'), kind: 'comparison', heading: shorten(`${titleCase(a)} vs ${titleCase(b)}`, 90), left: { title: shorten(titleCase(a), 40), points: left.slice(0, 4).map(s => shorten(stripLead(s), 110)) }, right: { title: shorten(titleCase(b), 40), points: right.slice(0, 4).map(s => shorten(stripLead(s), 110)) }, narration };
  }
  const flow = arrowFlow(narration);
  if (flow.length >= 2) return { id: id('diagram'), kind: 'diagram', heading: heading(first) || 'How it flows', nodes: flow.map((label, i) => ({ id: `n${i + 1}`, label })), edges: flow.slice(1).map((_, i) => ({ from: `n${i + 1}`, to: `n${i + 2}` })), narration };
  const def = stripFiller(first).match(DEFINITION);
  if (def && def[1]!.split(/\s+/).length <= 4 && !/^(this|that|it|there|here|which|what|we|you|i|they|he|she|these|those)\b/i.test(def[1]!)) {
    const example = beat.sentences.find(s => /\b(for example|for instance|e\.g\.)\b/i.test(s));
    return { id: id('definition'), kind: 'definition', term: shorten(def[1]!.replace(/[`"']/g, ''), 60), meaning: shorten(def[2]!.replace(/[.!?]$/, ''), 220), ...(example ? { example: shorten(example, 190) } : {}), narration };
  }
  const bullets = beat.sentences.map(s => shorten(stripLead(s), 150)).filter(b => b.length > 3).slice(0, 6);
  return { id: id('concept'), kind: 'concept', heading: heading(first) || 'Key idea', bullets: bullets.length ? bullets : [shorten(narration, 150)], keyTerms: keyTerms(narration), narration };
}

export function assignChapters(scenes: Scene[], beats: Beat[]) {
  // Timestamped transcripts: a new chapter when at least 45 s passed since the last one; otherwise every ~5 scenes.
  let lastStart = beats[0]?.start ?? 0;
  let sinceLast = 0;
  scenes.forEach((scene, i) => {
    if (scene.chapter) { sinceLast = 0; return; }
    const start = beats[i]?.start;
    const startsNew = start !== undefined ? start - lastStart >= 45 : sinceLast >= 4;
    const title = 'heading' in scene ? scene.heading : scene.kind === 'definition' ? `What is ${scene.term}?` : '';
    if (startsNew && title) { scene.chapter = shorten(title, 60); if (start !== undefined) lastStart = start; sinceLast = 0; }
    else sinceLast++;
  });
}

export function recapPoints(scenes: Scene[]): string[] {
  const out: string[] = [];
  for (const s of scenes) {
    const p = s.kind === 'definition' ? `${s.term}: ${shorten(s.meaning, 80)}` : 'heading' in s && s.kind !== 'recap' && s.kind !== 'cta' ? s.heading : '';
    if (p && p !== 'Key idea' && !out.some(o => o.toLowerCase() === p.toLowerCase())) out.push(shorten(p, 120));
  }
  if (out.length <= 5) return out;
  const step = out.length / 5;
  return [0, 1, 2, 3, 4].map(k => out[Math.floor(k * step)]!);
}

export function extractCommands(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(COMMAND)) {
    const cmd = m[1]!.trim().replace(/\s+/g, ' ');
    const words = cmd.split(' ');
    // Spoken prose like "node is great" is not a command: require a flag, a path/package-like token or a known verb.
    if (words.length < 2 || words.length > 12) continue;
    if (!/(\s-{1,2}\w|[./@:=]|\b(install|i|add|init|run|start|build|dev|test|clone|commit|push|pull|checkout|status|compose|up|create|serve|exec)\b)/.test(cmd)) continue;
    if (/\b(is|are|was|will|can|should|would|the|a|an)\b/i.test(words[1] ?? '') && !/\s-/.test(cmd)) continue;
    if (!out.includes(cmd)) out.push(cmd);
  }
  return out;
}

const COMMON = new Set(['the', 'and', 'for', 'this', 'that', 'with', 'you', 'are', 'can', 'will', 'from', 'here', 'have', 'then', 'into', 'what', 'when', 'our', 'your', 'now', 'just', 'use', 'new', 'get', 'set', 'all', 'not', 'let', 'var', 'one', 'two', 'out', 'see', 'how', 'const', 'return', 'function', 'def', 'import', 'export', 'class', 'public', 'private', 'string', 'number']);

const TITLE_STOP = new Set(['build', 'first', 'your', 'make', 'create', 'learn', 'guide', 'easy', 'simple', 'beginners', 'beginner', 'complete', 'full', 'course', 'lesson', 'part', 'with', 'using', 'about', 'minutes']);

export function codeFocus(code: string, sentences: string[], minShared = 1): { lines: [number, number]; note: string }[] {
  const lines = code.split('\n');
  const tokens = lines.map(l => new Set((l.match(/[A-Za-z_$][\w$]{2,}/g) ?? []).map(t => t.toLowerCase())));
  const focus: { lines: [number, number]; note: string }[] = [];
  for (const s of sentences) {
    const words = new Set((s.match(/[A-Za-z_$][\w$]{2,}/g) ?? []).map(t => t.toLowerCase()).filter(t => !COMMON.has(t)));
    const shared = new Set(tokens.flatMap(t => [...t].filter(x => words.has(x))));
    if (shared.size < minShared) continue;
    const hits = tokens.map((t, i) => ([...t].some(x => words.has(x)) ? i + 1 : 0)).filter(Boolean);
    if (!hits.length) continue;
    const startLine = hits[0]!;
    const endLine = Math.max(startLine, Math.min(hits.at(-1)!, startLine + 6));
    const prev = focus.at(-1);
    if (prev && prev.lines[0] === startLine && prev.lines[1] === endLine) continue;
    focus.push({ lines: [startLine, endLine], note: shorten(stripLead(s), 130) || 'This part' });
    if (focus.length >= 8) break;
  }
  return focus;
}

export function keyTerms(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/`([^`]{2,40})`/g)) found.add(m[1]!);
  for (const m of text.matchAll(/\b([a-z]+[A-Z]\w*|[A-Z][a-z]+[A-Z]\w*|[a-z]+_[a-z_]+|[\w.]+\(\)|[A-Z]{2,6}s?)(?=[\s,.;:!?)]|$)/g)) {
    const t = m[1]!;
    if (!/^(I|OK|AM|PM|US|UK|TV)$/.test(t)) found.add(t);
  }
  for (const m of text.matchAll(/\b([a-z]\w*\.[a-z]\w+(?:\(\))?)(?=[\s,;:!?)]|\.\s|$)/g)) if (!/\.(com|org|net|in|io)$/.test(m[1]!)) found.add(m[1]!);
  for (const m of text.matchAll(/["“]([^"”]{2,30})["”]/g)) found.add(m[1]!);
  return [...found].map(t => t.slice(0, 40)).slice(0, 6);
}

function arrowFlow(text: string): string[] {
  if (!/(->|→|=>)/.test(text)) {
    const m = text.match(/\bfrom (?:the )?([\w ]{2,25}?) to (?:the )?([\w ]{2,25}?),? (?:and then|then) to (?:the )?([\w ]{2,25}?)(?=[,.!?]|$)/i);
    return m ? [m[1]!, m[2]!, m[3]!].map(p => shorten(titleCase(p), 36)) : [];
  }
  const segment = text.split(/[.!?]\s/).find(s => /(->|→|=>)/.test(s)) ?? '';
  const parts = segment.split(/\s*(?:->|→|=>)\s*/).map(p => p.replace(/^.*\b(?:is|goes|flows|like)\s+/i, '').replace(/^.*:\s*/, '').replace(/[.!?,;]+$/, '').trim()).filter(Boolean);
  return parts.length >= 2 && parts.length <= 7 ? parts.map(p => shorten(titleCase(p), 36)) : [];
}

function guessFilename(text: string, language: string): string | undefined {
  const m = text.match(/\b([\w-]+\.(?:ts|tsx|js|jsx|mjs|py|java|kt|go|rs|rb|php|cs|cpp|c|h|html|css|scss|json|yml|yaml|sql|sh|md|dart|swift|vue|svelte))\b/i);
  if (m) return m[1];
  const ext: Record<string, string> = { typescript: 'ts', ts: 'ts', javascript: 'js', js: 'js', python: 'py', py: 'py', html: 'html', css: 'css', json: 'json', bash: 'sh', sh: 'sh', shell: 'sh', sql: 'sql', java: 'java', go: 'go', rust: 'rs', tsx: 'tsx', jsx: 'jsx' };
  return ext[language] ? `example.${ext[language]}` : undefined;
}

export function summarize(parsed: ParsedTranscript): string {
  const text = parsed.segments.filter(s => !s.code).map(s => s.text).join(' ');
  return shorten(text.split(SENTENCE).slice(0, 2).join(' '), 300);
}

export function tagsFrom(title: string, scenes: Scene[]): string[] {
  const terms = new Set<string>(['tutorial', 'programming', 'coding']);
  for (const s of scenes) {
    if (s.kind === 'concept') s.keyTerms.forEach(t => terms.add(t.toLowerCase()));
    if (s.kind === 'code' && s.language !== 'text') terms.add(s.language.toLowerCase());
    if (s.kind === 'definition') terms.add(s.term.toLowerCase());
  }
  title.toLowerCase().split(/[^a-z0-9+#.]+/).filter(w => w.length > 3 && !COMMON.has(w) && !TITLE_STOP.has(w)).forEach(w => terms.add(w));
  return [...terms].map(t => t.slice(0, 60)).slice(0, 20);
}

function stripFiller(s: string): string { let out = s.trim(); for (let i = 0; i < 3; i++) out = out.replace(FILLER, ''); return out; }
function stripLead(s: string): string { return capitalize(stripFiller(s).replace(LEAD, '').trim()); }

export function heading(s: string): string {
  if (/^(for example|for instance|e\.g\.)/i.test(s.trim())) return '';
  const core = stripLead(s.replace(STEP_LEAD, '')).split(/[,:;!?]|\.(?=\s|$)|\s(?:and then|so that|because|which|where|but|to see|in order to)\s/)[0]!.trim();
  const words = core.split(/\s+/).filter(Boolean);
  if (words.length < 2) return '';
  return capitalize(words.slice(0, 7).join(' ')).replace(/[\s,]+$/, '').slice(0, 90);
}

export function shorten(s: string, max: number): string {
  const clean = s.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), Math.floor(max * 0.6))).replace(/[,;:\s]+$/, '')}…`;
}

const CODE_WORD = /^[a-z_$][\w$]*([.(_]|[A-Z])/;
function capitalize(s: string): string { return s && !CODE_WORD.test(s) ? s[0]!.toUpperCase() + s.slice(1) : s; }
function titleCase(s: string): string { return s.trim().split(/\s+/).map(w => (/^[a-z]/.test(w) && w.length > 2 && !CODE_WORD.test(w) ? capitalize(w) : w)).join(' '); }
function sentence(s: string): string { const t = s.replace(/…$/, '').trim(); return /[.!?]$/.test(t) ? t : `${t}.`; }

/** Legacy flat plan kept for the course CLI's `plan` command. */
export function planLesson(lesson: Lesson): ScenePlan[] {
  const script = planTutorial({ title: lesson.title, transcript: lesson.transcript });
  return script.scenes.map(scene => ({ id: `${lesson.id}-${scene.id}`, kind: legacyKind(scene.kind), title: 'heading' in scene ? scene.heading : scene.kind === 'title' ? scene.title : scene.kind === 'definition' ? scene.term : 'Scene', sourceText: scene.narration, durationHintSeconds: Math.max(4, Math.ceil(scene.narration.split(/\s+/).length / 2.5)) }));
}

function legacyKind(kind: Scene['kind']): ScenePlan['kind'] {
  return kind === 'title' ? 'hook' : kind === 'code' || kind === 'terminal' ? 'code' : kind === 'diagram' ? 'diagram' : kind === 'recap' ? 'recap' : kind === 'cta' ? 'cta' : 'concept';
}
