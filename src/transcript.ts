/**
 * Transcript parsing: accepts what people paste — YouTube "Show transcript" copies, SRT/VTT files,
 * "[00:01:23] text" or "1:23 text" lines, or plain paragraphs — plus fenced ``` code blocks.
 * Timestamps are kept as chapter hints; the spoken narration itself is re-generated, so only the words matter.
 */
export interface TranscriptSegment { start?: number; text: string; code?: { language: string; code: string } }
export interface ParsedTranscript { segments: TranscriptSegment[]; timestamped: boolean; words: number; }

const TS = String.raw`(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,]\d{1,3})?`;
const LEADING_TS = new RegExp(String.raw`^\s*[\[(]?\s*${TS}\s*[\])]?\s*(?:[-–—:|>]\s*)?`);
const SRT_RANGE = new RegExp(String.raw`^\s*${TS}\s*-->\s*${TS}.*$`);
const ONLY_TS = new RegExp(String.raw`^\s*[\[(]?\s*${TS}\s*[\])]?\s*$`);

export function toSeconds(h: string | undefined, m: string, s: string): number {
  return Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s);
}

export function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** Removes filler and transcript artefacts that should not be read out or shown. */
export function cleanSpoken(text: string): string {
  return text
    .replace(/\[(music|applause|laughter|silence|inaudible|background noise)\]/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\b(um+|uh+|erm+|you know,)\s+/gi, '')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseTranscript(raw: string): ParsedTranscript {
  const lines = raw.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').split('\n');
  const segments: TranscriptSegment[] = [];
  let pendingStart: number | undefined;
  let timestamped = false;
  let fence: { language: string; lines: string[]; start?: number } | null = null;

  const push = (text: string, start?: number) => {
    const clean = cleanSpoken(text);
    if (!clean) return;
    const last = segments.at(-1);
    // Lines without their own timestamp continue the previous segment (YouTube copies wrap lines).
    if (last && !last.code && start === undefined) last.text = `${last.text} ${clean}`;
    else segments.push({ ...(start !== undefined ? { start } : {}), text: clean });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fenceMatch = line.match(/^\s*```\s*([\w+#.-]*)\s*$/);
    if (fence) {
      if (fenceMatch) {
        segments.push({ ...(fence.start !== undefined ? { start: fence.start } : {}), text: '', code: { language: fence.language || 'text', code: dedent(fence.lines).replace(/\s+$/, '') } });
        fence = null;
      } else fence.lines.push(line);
      continue;
    }
    if (fenceMatch) { fence = { language: (fenceMatch[1] || '').toLowerCase(), lines: [], ...(pendingStart !== undefined ? { start: pendingStart } : {}) }; continue; }
    if (/^\s*WEBVTT/.test(line) || /^\s*NOTE\b/.test(line)) continue;
    if (/^\s*\d+\s*$/.test(line) && SRT_RANGE.test(lines[i + 1] ?? '')) continue; // SRT cue number
    const range = line.match(SRT_RANGE);
    if (range) { pendingStart = toSeconds(range[1], range[2]!, range[3]!); timestamped = true; continue; }
    const only = line.match(ONLY_TS);
    if (only) { pendingStart = toSeconds(only[1], only[2]!, only[3]!); timestamped = true; continue; }
    const lead = line.match(LEADING_TS);
    if (lead && line.slice(lead[0].length).trim()) {
      timestamped = true;
      push(line.slice(lead[0].length), toSeconds(lead[1], lead[2]!, lead[3]!));
      pendingStart = undefined;
      continue;
    }
    if (!line.trim()) {
      // A blank line ends a paragraph in plain (untimed) text.
      const last = segments.at(-1);
      if (last && !last.code && pendingStart === undefined && !timestamped) last.text += '\n';
      continue;
    }
    push(line, pendingStart);
    pendingStart = undefined;
  }
  if (fence) segments.push({ text: '', code: { language: fence.language || 'text', code: dedent(fence.lines).replace(/\s+$/, '') } });

  // Plain text: split paragraphs (marked by \n) into their own segments.
  const out: TranscriptSegment[] = [];
  for (const seg of segments) {
    if (seg.code || !seg.text.includes('\n')) { out.push({ ...seg, text: seg.text.trim() }); continue; }
    seg.text.split('\n').map(t => t.trim()).filter(Boolean).forEach((t, k) => out.push({ ...(k === 0 && seg.start !== undefined ? { start: seg.start } : {}), text: t }));
  }
  const filtered = out.filter(s => s.code || s.text);
  const words = filtered.reduce((n, s) => n + (s.text ? s.text.split(/\s+/).length : 0), 0);
  return { segments: filtered, timestamped, words };
}

function dedent(lines: string[]): string {
  const indents = lines.filter(l => l.trim()).map(l => l.match(/^\s*/)![0].length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines.map(l => l.slice(cut)).join('\n');
}

/** Spoken text only (code blocks are shown, not read). */
export function spokenText(parsed: ParsedTranscript): string {
  return parsed.segments.filter(s => !s.code).map(s => s.text).join(' ');
}
