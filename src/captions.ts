import type { CaptionLine, NarrationTimings } from './script.js';
import { formatTimestamp } from './transcript.js';

/**
 * Captions from the narration timings: each spoken sentence is cut into lines of at most ~9 words and every
 * word gets a time proportional to its length, which is close enough for karaoke-style highlighting
 * because the audio was synthesised sentence by sentence.
 */
export function captionsFromTimings(timings: NarrationTimings, maxWords = 9): CaptionLine[] {
  const lines: CaptionLine[] = [];
  for (const segment of timings.segments) {
    for (const sentence of segment.sentences) {
      const words = sentence.text.split(/\s+/).filter(Boolean);
      if (!words.length) continue;
      const weights = words.map(w => w.replace(/[^\w]/g, '').length + 2);
      const total = weights.reduce((a, b) => a + b, 0);
      const span = Math.max(0.2, sentence.end - sentence.start);
      let t = sentence.start;
      const timed = words.map((word, i) => { const d = (weights[i]! / total) * span; const w = { word, start: round(t), end: round(t + d) }; t += d; return w; });
      const chunks = Math.ceil(timed.length / maxWords);
      const per = Math.ceil(timed.length / chunks);
      for (let c = 0; c < timed.length; c += per) {
        const part = timed.slice(c, c + per);
        lines.push({ start: part[0]!.start, end: part.at(-1)!.end, text: part.map(w => w.word).join(' '), words: part });
      }
    }
  }
  return lines;
}

export function toVtt(lines: CaptionLine[]): string {
  const stamp = (s: number) => {
    const ms = Math.max(0, Math.round(s * 1000));
    const h = Math.floor(ms / 3_600_000); const m = Math.floor((ms % 3_600_000) / 60_000); const sec = Math.floor((ms % 60_000) / 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
  };
  return ['WEBVTT', '', ...lines.flatMap((l, i) => [String(i + 1), `${stamp(l.start)} --> ${stamp(l.end)}`, l.text, ''])].join('\n');
}

export function toSrt(lines: CaptionLine[]): string {
  return toVtt(lines).replace(/^WEBVTT\n\n/, '').replace(/(\d{2}:\d{2}:\d{2})\.(\d{3})/g, '$1,$2');
}

/** YouTube chapters: first at 0:00, at least 3, each at least 10 s apart. */
export function chapters(scenes: { id: string; chapter?: string | undefined }[], timings: NarrationTimings): { start: number; title: string }[] {
  const startOf = new Map(timings.segments.map(s => [s.id, s.start]));
  const out: { start: number; title: string }[] = [];
  for (const scene of scenes) {
    if (!scene.chapter) continue;
    const start = startOf.get(scene.id);
    if (start === undefined) continue;
    if (!out.length) { out.push({ start: 0, title: scene.chapter }); continue; }
    if (start - out.at(-1)!.start >= 10 && out.at(-1)!.title !== scene.chapter) out.push({ start, title: scene.chapter });
  }
  if (out.length && timings.duration - out.at(-1)!.start < 10 && out.length > 1) out.pop();
  return out.length >= 3 ? out : [];
}

export function chapterText(list: { start: number; title: string }[]): string {
  return list.map(c => `${formatTimestamp(c.start)} ${c.title}`).join('\n');
}

const round = (n: number) => Math.round(n * 1000) / 1000;
