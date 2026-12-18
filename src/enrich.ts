import { parseTranscript, formatTimestamp, type TranscriptSegment } from './transcript.js';
import { planBody, planTutorial, recapPoints, tagsFrom, shorten, type PlanInput } from './planner.js';
import { Scene, TutorialScript } from './script.js';

/**
 * Optional AI enrichment: the transcript is sent window by window to a text model (in production through
 * the Creator Intelligence runner bridge, so API keys never reach this repo) which turns each window into
 * scenes with real visuals — the code the speaker describes, terminal commands, diagrams, comparisons.
 * Every window is validated; a window that fails (bad JSON, wrong schema, narration that drifts from the
 * transcript) falls back to the deterministic planner, so a run never fails because of the model.
 */
export type Complete = (system: string, prompt: string) => Promise<string>;
export interface EnrichReport { windows: number; enriched: number; fallbacks: { window: number; reason: string }[] }

const WINDOW_WORDS = 700;
export const MAX_WINDOWS = 10;

export const SYSTEM_PROMPT = `You turn a programming / digital-skills tutorial transcript into the shot list of an explainer video.
Return ONLY JSON: {"scenes": [ ... ]}. No prose, no markdown fences.

Rules:
1. NARRATION: every scene has "narration" = 1-4 consecutive sentences of the transcript, in order, nearly verbatim
   (fix grammar, drop filler like "um", "you know"). Together the narrations must cover the WHOLE window. Never add facts.
2. VISUAL: pick the scene kind that best SHOWS what the narration says, so a viewer sees every detail being explained:
   - "code": the speaker writes, reads or changes code. Write the actual code they describe: complete, correct, minimal,
     in the right language. Fields: heading, language, filename (if known), code, focus: [{"lines":[start,end],"note":"..."}]
     (1-based, the lines being talked about, in the order they are discussed), optional output (what running it prints).
     If the following narration still explains the same code, repeat the same code with "continued": true and new focus.
   - "terminal": commands are run. commands: [{"cmd": "...", "output": "short realistic output"}].
   - "steps": an ordered procedure. items: ["...", "..."] (2-8 short imperative items).
   - "diagram": data/control flow or architecture. nodes [{"id":"a","label":"Browser"}], edges [{"from":"a","to":"b","label":"GET /"}].
   - "comparison": two things contrasted. left/right: {"title", "points": [...]}.
   - "definition": a term is explained. term, meaning, optional example.
   - "concept": anything else. heading, bullets (2-5 short key points, not the narration copied), keyTerms (identifiers, tools).
3. Keep text on screen short: headings <= 8 words, bullets <= 14 words. Code at most 40 lines per scene.
4. Set "chapter": "<short topic title>" on the first scene of each new topic (roughly every 1-2 minutes of speech).
5. Do not invent APIs, versions, commands or steps the speaker did not say or clearly imply.`;

export async function enrichTutorial(input: PlanInput, complete: Complete, onProgress?: (done: number, total: number) => void): Promise<{ script: TutorialScript; report: EnrichReport }> {
  const base = planTutorial(input);
  const windows = windowsOf(input.transcript);
  const report: EnrichReport = { windows: windows.length, enriched: 0, fallbacks: [] };
  if (windows.length > MAX_WINDOWS) {
    report.fallbacks.push({ window: -1, reason: `transcript has ${windows.length} windows; AI is used for the first ${MAX_WINDOWS}` });
  }
  const body: Scene[] = [];
  for (let w = 0; w < windows.length; w++) {
    const windowText = windows[w]!;
    const prefix = `w${w + 1}-`;
    let scenes: Scene[] | null = null;
    if (w < MAX_WINDOWS) {
      try {
        const raw = await complete(SYSTEM_PROMPT, promptFor(input.title, windowText, w, windows.length));
        scenes = acceptWindow(raw, windowText, prefix, w === 0);
        report.enriched++;
      } catch (error) {
        report.fallbacks.push({ window: w, reason: error instanceof Error ? error.message.slice(0, 200) : String(error) });
      }
    }
    body.push(...(scenes ?? planBody(windowText, prefix)));
    onProgress?.(w + 1, windows.length);
  }

  // The first narration goes over the title card, as in the deterministic plan.
  const title = base.scenes.find(s => s.kind === 'title');
  const first = body[0];
  const intro: Scene[] = title && first && first.kind !== 'code'
    ? [{ ...title, narration: first.narration, chapter: 'Introduction' }, ...body.slice(1)]
    : [{ id: 'title-1', kind: 'title', title: input.title.slice(0, 120), narration: input.title, chapter: 'Introduction' }, ...body];
  const points = recapPoints(intro);
  const outro = base.scenes.filter(s => s.kind === 'cta');
  const recap: Scene[] = points.length ? [{ id: 'recap-1', kind: 'recap', heading: 'Key takeaways', points, narration: `Let's recap. ${points.map(p => (/[.!?]$/.test(p) ? p : `${p}.`)).join(' ')}`, chapter: 'Recap' }] : [];
  const script = TutorialScript.parse({ ...base, tags: tagsFrom(input.title, intro), scenes: [...intro, ...recap, ...outro] });
  return { script, report };
}

/** Splits a transcript into windows of ~700 spoken words, never inside a code block, keeping timestamps. */
export function windowsOf(transcript: string): string[] {
  const parsed = parseTranscript(transcript);
  const out: string[] = [];
  let current: string[] = [];
  let words = 0;
  const flush = () => { if (current.length) out.push(current.join('\n')); current = []; words = 0; };
  parsed.segments.forEach((seg: TranscriptSegment) => {
    if (seg.code) { current.push('```' + seg.code.language + '\n' + seg.code.code + '\n```'); return; }
    const n = seg.text.split(/\s+/).length;
    if (words && words + n > WINDOW_WORDS) flush();
    current.push(seg.start !== undefined ? `[${formatTimestamp(seg.start)}] ${seg.text}` : seg.text);
    words += n;
  });
  flush();
  return out;
}

function promptFor(title: string, windowText: string, index: number, total: number): string {
  return `Video title: ${title}\nThis is part ${index + 1} of ${total} of the transcript${index ? ' (continue from the previous part; do not re-introduce the topic)' : ''}.\n\nTRANSCRIPT PART:\n${windowText}`;
}

/** Parses and validates one window's model output. Throws with a reason when it cannot be trusted. */
export function acceptWindow(raw: string, windowText: string, prefix: string, isFirst = false): Scene[] {
  const json = extractJson(raw);
  const list = Array.isArray(json) ? json : (json as { scenes?: unknown })?.scenes;
  if (!Array.isArray(list) || !list.length) throw new Error('model returned no scenes');
  const scenes: Scene[] = [];
  list.forEach((item, i) => {
    const candidate = { ...(item as Record<string, unknown>), id: `${prefix}${String((item as { kind?: string })?.kind ?? 'scene').replace(/[^a-z]/g, '') || 'scene'}-${i + 1}` };
    const parsed = Scene.safeParse(candidate);
    if (!parsed.success) throw new Error(`scene ${i + 1} invalid: ${parsed.error.issues[0]?.path.join('.')} ${parsed.error.issues[0]?.message}`);
    if (parsed.data.kind === 'title' || parsed.data.kind === 'recap' || parsed.data.kind === 'cta') return;
    if (parsed.data.kind === 'code') {
      const lines = parsed.data.code.split('\n').length;
      parsed.data.focus = parsed.data.focus.filter(f => f.lines[0] <= f.lines[1] && f.lines[1] <= lines);
    }
    if (parsed.data.kind === 'diagram') {
      const ids = new Set(parsed.data.nodes.map(n => n.id));
      parsed.data.edges = parsed.data.edges.filter(e => ids.has(e.from) && ids.has(e.to));
    }
    scenes.push(parsed.data);
  });
  if (!scenes.length) throw new Error('model returned only framing scenes');
  const spoken = parseTranscript(windowText).segments.filter(s => !s.code).map(s => s.text).join(' ');
  const coverage = tokenCoverage(spoken, scenes.map(s => s.narration).join(' '));
  if (coverage.recall < 0.8) throw new Error(`narration covers only ${Math.round(coverage.recall * 100)}% of the transcript`);
  if (coverage.precision < 0.75) throw new Error(`narration adds too much text not in the transcript (${Math.round(coverage.precision * 100)}% matches)`);
  if (isFirst && scenes[0]) scenes[0].narration = shorten(scenes[0].narration, 4000);
  return scenes;
}

export function extractJson(raw: string): unknown {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(text); } catch { /* fall through */ }
  const start = text.search(/[[{]/);
  const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (start >= 0 && end > start) {
    try { return JSON.parse(text.slice(start, end + 1)); } catch { /* fall through */ }
  }
  throw new Error('model output is not JSON');
}

/** Word-bag overlap between the transcript and the generated narration. */
export function tokenCoverage(source: string, generated: string): { recall: number; precision: number } {
  const bag = (t: string) => {
    const m = new Map<string, number>();
    for (const w of t.toLowerCase().match(/[a-z0-9]+/g) ?? []) m.set(w, (m.get(w) ?? 0) + 1);
    return m;
  };
  const a = bag(source);
  const b = bag(generated);
  let shared = 0;
  for (const [w, n] of a) shared += Math.min(n, b.get(w) ?? 0);
  const total = (m: Map<string, number>) => [...m.values()].reduce((x, y) => x + y, 0) || 1;
  return { recall: shared / total(a), precision: shared / total(b) };
}
