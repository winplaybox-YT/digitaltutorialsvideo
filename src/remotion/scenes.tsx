import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { Scene } from '../script';
import { highlightLine, THEME } from './highlight';

export const COLORS = { bg: '#070d1a', panel: '#0e1a2e', panel2: '#12223b', border: '#22406a', text: '#eef3fb', muted: '#93a7c4', accent: '#7cf7ff', accent2: '#ffd166', good: '#6ee7a8', focus: 'rgba(124,247,255,0.13)' };
export const SANS = "'Inter', 'Noto Sans', 'DejaVu Sans', Arial, sans-serif";
export const MONO = "'JetBrains Mono', 'Fira Code', 'DejaVu Sans Mono', 'Noto Sans Mono', monospace";

/** Scene-local timing: sentence starts/ends in seconds from the start of the scene. */
export interface LocalTiming { duration: number; sentences: { text: string; start: number; end: number }[] }
export interface SceneProps<S extends Scene = Scene> { scene: S; timing: LocalTiming }

const useT = () => { const frame = useCurrentFrame(); const { fps } = useVideoConfig(); return { frame, fps, t: frame / fps }; };
const appear = (frame: number, fps: number, delay = 0) => spring({ frame: frame - delay * fps, fps, config: { damping: 18, stiffness: 120 } });

/** Index of the item that should be active now when `count` items share the scene (sentence-aligned when possible). */
function activeIndex(t: number, count: number, timing: LocalTiming): number {
  if (count <= 0) return -1;
  if (timing.sentences.length === count) {
    let idx = 0;
    timing.sentences.forEach((s, i) => { if (t >= s.start - 0.15) idx = i; });
    return idx;
  }
  const span = Math.max(0.5, timing.duration * 0.92);
  return Math.min(count - 1, Math.floor((t / span) * count));
}

function Heading({ children, delay = 0, size = 64 }: { children: React.ReactNode; delay?: number; size?: number }) {
  const { frame, fps } = useT();
  const a = appear(frame, fps, delay);
  return <div style={{ fontFamily: SANS, fontWeight: 800, fontSize: size, lineHeight: 1.1, color: COLORS.text, opacity: a, transform: `translateY(${(1 - a) * 24}px)`, letterSpacing: -0.5 }}>{children}</div>;
}

function Panel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <div style={{ background: COLORS.panel, border: `1px solid ${COLORS.border}`, borderRadius: 22, boxShadow: '0 30px 80px rgba(0,0,0,0.45)', ...style }}>{children}</div>;
}

export function TitleView({ scene }: SceneProps<Extract<Scene, { kind: 'title' }>>) {
  const { frame, fps } = useT();
  const a = appear(frame, fps);
  return <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'flex-start', padding: '0 160px', gap: 34 }}>
    <div style={{ fontFamily: MONO, color: COLORS.accent, fontSize: 30, opacity: a }}>{'</> '}lesson</div>
    <div style={{ fontFamily: SANS, fontWeight: 900, fontSize: scene.title.length > 50 ? 84 : 104, lineHeight: 1.02, color: COLORS.text, maxWidth: 1500, transform: `scale(${0.94 + a * 0.06})`, opacity: a, letterSpacing: -1.5 }}>{scene.title}</div>
    {scene.subtitle && <div style={{ fontFamily: SANS, fontSize: 40, color: COLORS.muted, maxWidth: 1400, opacity: appear(frame, fps, 0.5), lineHeight: 1.3 }}>{scene.subtitle}</div>}
    <div style={{ height: 8, width: interpolate(frame, [10, 40], [0, 420], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }), background: `linear-gradient(90deg, ${COLORS.accent}, ${COLORS.accent2})`, borderRadius: 4 }} />
  </AbsoluteFill>;
}

export function ConceptView({ scene, timing }: SceneProps<Extract<Scene, { kind: 'concept' }>>) {
  const { frame, fps, t } = useT();
  const active = activeIndex(t, scene.bullets.length, timing);
  return <AbsoluteFill style={{ padding: '150px 160px 220px', gap: 40 }}>
    <Heading>{scene.heading}</Heading>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 26, marginTop: 10 }}>
      {scene.bullets.map((b, i) => {
        const shown = i <= active;
        const a = shown ? appear(frame, fps, timing.sentences.length === scene.bullets.length ? Math.max(0, (timing.sentences[i]?.start ?? 0) - 0.15) : (i * timing.duration * 0.92) / scene.bullets.length) : 0;
        return <div key={i} style={{ display: 'flex', gap: 24, alignItems: 'flex-start', opacity: shown ? (i === active ? 1 : 0.55) * a : 0, transform: `translateX(${(1 - a) * -30}px)` }}>
          <div style={{ marginTop: 16, width: 16, height: 16, borderRadius: 8, background: i === active ? COLORS.accent : COLORS.border, flex: 'none' }} />
          <div style={{ fontFamily: SANS, fontSize: 44, lineHeight: 1.35, color: i === active ? COLORS.text : COLORS.muted }}>{renderInline(b)}</div>
        </div>;
      })}
    </div>
    {scene.keyTerms.length > 0 && <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 'auto' }}>
      {scene.keyTerms.map((k, i) => <div key={k} style={{ fontFamily: MONO, fontSize: 30, color: COLORS.accent2, background: COLORS.panel2, border: `1px solid ${COLORS.border}`, padding: '10px 22px', borderRadius: 14, opacity: appear(frame, fps, 0.6 + i * 0.15) }}>{k}</div>)}
    </div>}
  </AbsoluteFill>;
}

/** `code` spans inside on-screen text are drawn in the mono font. */
function renderInline(text: string): React.ReactNode {
  return text.split(/(`[^`]+`)/g).map((part, i) => part.startsWith('`') && part.endsWith('`')
    ? <span key={i} style={{ fontFamily: MONO, color: COLORS.accent2, fontSize: '0.88em' }}>{part.slice(1, -1)}</span>
    : <React.Fragment key={i}>{part}</React.Fragment>);
}

export function DefinitionView({ scene }: SceneProps<Extract<Scene, { kind: 'definition' }>>) {
  const { frame, fps } = useT();
  return <AbsoluteFill style={{ justifyContent: 'center', padding: '0 160px', gap: 36 }}>
    <div style={{ fontFamily: SANS, color: COLORS.muted, fontSize: 34, letterSpacing: 4, textTransform: 'uppercase', opacity: appear(frame, fps) }}>Definition</div>
    <div style={{ fontFamily: MONO, fontWeight: 700, fontSize: 96, color: COLORS.accent, opacity: appear(frame, fps, 0.1) }}>{scene.term}</div>
    <div style={{ fontFamily: SANS, fontSize: 52, lineHeight: 1.3, color: COLORS.text, maxWidth: 1500, opacity: appear(frame, fps, 0.4) }}>{renderInline(scene.meaning)}</div>
    {scene.example && <Panel style={{ padding: '28px 36px', maxWidth: 1450, opacity: appear(frame, fps, 1.2) }}>
      <div style={{ fontFamily: SANS, fontSize: 30, color: COLORS.accent2, marginBottom: 10 }}>Example</div>
      <div style={{ fontFamily: SANS, fontSize: 38, color: COLORS.muted, lineHeight: 1.35 }}>{renderInline(scene.example)}</div>
    </Panel>}
  </AbsoluteFill>;
}

export function CodeView({ scene, timing }: SceneProps<Extract<Scene, { kind: 'code' }>>) {
  const { frame, fps, t } = useT();
  const lines = scene.code.split('\n');
  const typeSeconds = scene.continued ? 0 : Math.min(timing.duration * 0.6, Math.max(1.2, lines.length * 0.18));
  const totalChars = scene.code.length;
  const typed = scene.continued ? totalChars : Math.floor(interpolate(t, [0.3, 0.3 + typeSeconds], [0, totalChars], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  // Focus items share the time after typing (sentence-aligned when there is one sentence per focus).
  const focusStart = scene.continued ? 0 : typeSeconds + 0.3;
  const focusIdx = scene.focus.length ? (timing.sentences.length === scene.focus.length ? activeIndex(t, scene.focus.length, timing) : t < focusStart ? -1 : Math.min(scene.focus.length - 1, Math.floor(((t - focusStart) / Math.max(0.5, timing.duration - focusStart)) * scene.focus.length))) : -1;
  const focus = focusIdx >= 0 ? scene.focus[focusIdx] : undefined;
  const fontSize = lines.length > 26 ? 24 : lines.length > 18 ? 28 : 34;
  const lineH = fontSize * 1.55;
  const visible = Math.floor((scene.output ? 560 : 720) / lineH);
  const target = focus ? Math.max(0, Math.min(lines.length - visible, focus.lines[0] - 3)) : Math.max(0, Math.min(lines.length - visible, lineAt(scene.code, typed) - visible + 2));
  const scroll = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: 'clamp' }) * target * lineH;
  let charCount = 0;
  return <AbsoluteFill style={{ padding: '130px 120px 200px', gap: 26 }}>
    <Heading size={52}>{scene.heading}</Heading>
    <div style={{ display: 'flex', gap: 30, flex: 1, minHeight: 0 }}>
      <Panel style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 22px', borderBottom: `1px solid ${COLORS.border}`, background: COLORS.panel2, borderRadius: '22px 22px 0 0' }}>
          {['#ff5f57', '#febc2e', '#28c840'].map(c => <div key={c} style={{ width: 16, height: 16, borderRadius: 8, background: c }} />)}
          <div style={{ fontFamily: MONO, fontSize: 24, color: COLORS.muted, marginLeft: 18 }}>{scene.filename ?? scene.language}</div>
        </div>
        <div style={{ position: 'relative', flex: 1, overflow: 'hidden', padding: '18px 0' }}>
          <div style={{ transform: `translateY(${-scroll}px)` }}>
            {lines.map((line, i) => {
              const n = i + 1;
              const start = charCount;
              charCount += line.length + 1;
              const shownChars = Math.max(0, Math.min(line.length, typed - start));
              if (typed < start && !scene.continued) return <div key={i} style={{ height: lineH }} />;
              const inFocus = focus && n >= focus.lines[0] && n <= focus.lines[1];
              const dim = focus && !inFocus;
              return <div key={i} style={{ display: 'flex', height: lineH, alignItems: 'center', background: inFocus ? COLORS.focus : 'transparent', borderLeft: `4px solid ${inFocus ? COLORS.accent : 'transparent'}`, opacity: dim ? 0.38 : 1 }}>
                <div style={{ width: 70, textAlign: 'right', paddingRight: 22, fontFamily: MONO, fontSize: fontSize * 0.8, color: '#4a5d7e', flex: 'none' }}>{n}</div>
                <div style={{ fontFamily: MONO, fontSize, whiteSpace: 'pre' }}>
                  {highlightLine(line.slice(0, shownChars), scene.language).map((tok, k) => <span key={k} style={{ color: THEME[tok.kind], fontStyle: tok.kind === 'comment' ? 'italic' : 'normal' }}>{tok.text}</span>)}
                  {!scene.continued && typed >= start && typed <= start + line.length && typed < totalChars && <span style={{ background: COLORS.accent, color: COLORS.accent, opacity: Math.floor(frame / 8) % 2 ? 1 : 0.2 }}>▍</span>}
                </div>
              </div>;
            })}
          </div>
        </div>
        {scene.output && t > focusStart && <div style={{ borderTop: `1px solid ${COLORS.border}`, padding: '18px 26px', background: '#050a14', fontFamily: MONO, fontSize: 26, color: COLORS.good, whiteSpace: 'pre-wrap', maxHeight: 180, overflow: 'hidden', opacity: appear(frame, fps, focusStart) }}>
          <span style={{ color: COLORS.muted }}>output › </span>{scene.output}
        </div>}
      </Panel>
      {scene.focus.length > 0 && <div style={{ width: 470, display: 'flex', flexDirection: 'column', gap: 18, justifyContent: 'center' }}>
        {scene.focus.map((f, i) => {
          const on = i === focusIdx;
          const seen = i <= focusIdx;
          return <div key={i} style={{ background: on ? COLORS.panel2 : 'transparent', border: `1px solid ${on ? COLORS.accent : COLORS.border}`, borderRadius: 16, padding: '18px 22px', opacity: seen ? (on ? 1 : 0.5) : 0.18, transform: `scale(${on ? 1.02 : 1})` }}>
            <div style={{ fontFamily: MONO, fontSize: 22, color: COLORS.accent, marginBottom: 8 }}>{f.lines[0] === f.lines[1] ? `line ${f.lines[0]}` : `lines ${f.lines[0]}–${f.lines[1]}`}</div>
            <div style={{ fontFamily: SANS, fontSize: 28, color: COLORS.text, lineHeight: 1.3 }}>{renderInline(f.note)}</div>
          </div>;
        })}
      </div>}
    </div>
  </AbsoluteFill>;
}

function lineAt(code: string, chars: number): number {
  return code.slice(0, chars).split('\n').length;
}

export function TerminalView({ scene, timing }: SceneProps<Extract<Scene, { kind: 'terminal' }>>) {
  const { frame, fps, t } = useT();
  const per = Math.max(1.2, (timing.duration - 0.5) / scene.commands.length);
  return <AbsoluteFill style={{ padding: '140px 160px 220px', gap: 34 }}>
    <Heading size={56}>{scene.heading}</Heading>
    <Panel style={{ flex: 1, background: '#050a14', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 22px', borderBottom: `1px solid ${COLORS.border}` }}>
        {['#ff5f57', '#febc2e', '#28c840'].map(c => <div key={c} style={{ width: 16, height: 16, borderRadius: 8, background: c }} />)}
        <div style={{ fontFamily: MONO, fontSize: 24, color: COLORS.muted, marginLeft: 18 }}>terminal</div>
      </div>
      <div style={{ padding: '26px 34px', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {scene.commands.map((c, i) => {
          const start = 0.3 + i * per;
          if (t < start) return null;
          const typing = Math.min(per * 0.55, 0.05 * c.cmd.length + 0.3);
          const chars = Math.floor(interpolate(t, [start, start + typing], [0, c.cmd.length], { extrapolateRight: 'clamp' }));
          const done = chars >= c.cmd.length;
          return <div key={i}>
            <div style={{ fontFamily: MONO, fontSize: 36, color: COLORS.text, whiteSpace: 'pre-wrap' }}>
              <span style={{ color: COLORS.good }}>$ </span>{c.cmd.slice(0, chars)}{!done && <span style={{ color: COLORS.accent, opacity: Math.floor(frame / 8) % 2 ? 1 : 0.2 }}>▍</span>}
            </div>
            {done && c.output && <div style={{ fontFamily: MONO, fontSize: 28, color: COLORS.muted, whiteSpace: 'pre-wrap', marginTop: 8, opacity: appear(frame, fps, start + typing + 0.1) }}>{c.output}</div>}
          </div>;
        })}
      </div>
    </Panel>
  </AbsoluteFill>;
}

export function StepsView({ scene, timing }: SceneProps<Extract<Scene, { kind: 'steps' }>>) {
  const { frame, fps, t } = useT();
  const active = activeIndex(t, scene.items.length, timing);
  return <AbsoluteFill style={{ padding: '140px 160px 220px', gap: 40 }}>
    <Heading size={58}>{scene.heading}</Heading>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {scene.items.map((item, i) => {
        const on = i === active;
        const seen = i <= active;
        return <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 28, opacity: seen ? 1 : 0.25, transform: `translateX(${on ? 14 : 0}px)` }}>
          <div style={{ width: 66, height: 66, borderRadius: 33, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: SANS, fontWeight: 800, fontSize: 32, background: i < active ? COLORS.good : on ? COLORS.accent : COLORS.panel2, color: seen ? COLORS.bg : COLORS.muted, border: `2px solid ${COLORS.border}` }}>{i < active ? '✓' : i + 1}</div>
          <div style={{ fontFamily: SANS, fontSize: scene.items.length > 5 ? 36 : 42, color: on ? COLORS.text : COLORS.muted, lineHeight: 1.3, opacity: seen ? appear(frame, fps, i === 0 ? 0 : 0.05) : 1 }}>{renderInline(item)}</div>
        </div>;
      })}
    </div>
  </AbsoluteFill>;
}

export function DiagramView({ scene, timing }: SceneProps<Extract<Scene, { kind: 'diagram' }>>) {
  const { frame, fps, t } = useT();
  const n = scene.nodes.length;
  const rows = n > 4 ? 2 : 1;
  const perRow = Math.ceil(n / rows);
  const W = 1600, H = rows === 1 ? 420 : 640, boxW = Math.min(300, (W - (perRow - 1) * 90) / perRow), boxH = 130;
  const pos = new Map(scene.nodes.map((node, i) => {
    const row = Math.floor(i / perRow);
    const col = row % 2 === 0 ? i % perRow : perRow - 1 - (i % perRow); // snake layout keeps arrows short
    const gap = perRow > 1 ? (W - perRow * boxW) / (perRow - 1) : 0;
    return [node.id, { x: col * (boxW + gap), y: rows === 1 ? (H - boxH) / 2 : row * (H - boxH), i }];
  }));
  const step = Math.max(0.35, (timing.duration * 0.8) / Math.max(1, n));
  return <AbsoluteFill style={{ padding: '140px 160px 220px', gap: 30 }}>
    <Heading size={56}>{scene.heading}</Heading>
    <div style={{ position: 'relative', width: W, height: H, margin: '20px auto 0' }}>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        <defs><marker id="arrow" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto"><path d="M0,0 L12,6 L0,12 z" fill={COLORS.accent} /></marker></defs>
        {scene.edges.map((e, k) => {
          const a = pos.get(e.from); const b = pos.get(e.to);
          if (!a || !b) return null;
          const ax = a.x + boxW / 2, ay = a.y + boxH / 2, bx = b.x + boxW / 2, by = b.y + boxH / 2;
          const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
          const ox = (dx / len) * (Math.abs(dx) > Math.abs(dy) ? boxW / 2 + 6 : boxH / 2 + 6), oy = (dy / len) * (Math.abs(dx) > Math.abs(dy) ? boxW / 2 + 6 : boxH / 2 + 6);
          const x1 = ax + ox, y1 = ay + oy, x2 = bx - ox, y2 = by - oy;
          const p = interpolate(t, [Math.max(a.i, b.i) * step, Math.max(a.i, b.i) * step + 0.5], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const L = Math.hypot(x2 - x1, y2 - y1);
          return <g key={k}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={COLORS.accent} strokeWidth={5} strokeDasharray={L} strokeDashoffset={L * (1 - p)} markerEnd={p > 0.95 ? 'url(#arrow)' : undefined} />
            {e.label && p > 0.6 && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 16} fill={COLORS.accent2} fontSize={26} fontFamily={MONO} textAnchor="middle">{e.label}</text>}
          </g>;
        })}
      </svg>
      {scene.nodes.map(node => {
        const p = pos.get(node.id)!;
        const a = appear(frame, fps, p.i * step);
        return <div key={node.id} style={{ position: 'absolute', left: p.x, top: p.y, width: boxW, height: boxH, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', background: COLORS.panel2, border: `2px solid ${COLORS.accent}`, borderRadius: 20, fontFamily: SANS, fontWeight: 700, fontSize: boxW < 240 ? 28 : 34, color: COLORS.text, padding: 12, opacity: a, transform: `scale(${0.85 + 0.15 * a})` }}>{node.label}</div>;
      })}
    </div>
  </AbsoluteFill>;
}

export function ComparisonView({ scene, timing }: SceneProps<Extract<Scene, { kind: 'comparison' }>>) {
  const { frame, fps } = useT();
  const half = timing.duration / 2;
  const col = (side: { title: string; points: string[] }, delay: number, color: string) => <Panel style={{ flex: 1, padding: '34px 40px', opacity: appear(frame, fps, delay) }}>
    <div style={{ fontFamily: MONO, fontWeight: 700, fontSize: 48, color, marginBottom: 26 }}>{side.title}</div>
    {side.points.map((p, i) => <div key={i} style={{ fontFamily: SANS, fontSize: 36, color: COLORS.text, lineHeight: 1.35, marginBottom: 18, opacity: appear(frame, fps, delay + 0.3 + i * 0.4) }}>• {renderInline(p)}</div>)}
  </Panel>;
  return <AbsoluteFill style={{ padding: '140px 140px 220px', gap: 36 }}>
    <Heading size={58}>{scene.heading}</Heading>
    <div style={{ display: 'flex', gap: 40, flex: 1 }}>
      {col(scene.left, 0.2, COLORS.accent)}
      <div style={{ alignSelf: 'center', fontFamily: SANS, fontWeight: 900, fontSize: 44, color: COLORS.muted }}>vs</div>
      {col(scene.right, Math.min(half, 3), COLORS.accent2)}
    </div>
  </AbsoluteFill>;
}

export function RecapView({ scene, timing }: SceneProps<Extract<Scene, { kind: 'recap' }>>) {
  const { frame, fps, t } = useT();
  const active = activeIndex(t, scene.points.length, { ...timing, sentences: timing.sentences.slice(1) });
  return <AbsoluteFill style={{ padding: '140px 160px 220px', gap: 40 }}>
    <Heading size={64}>{scene.heading}</Heading>
    {scene.points.map((p, i) => <div key={i} style={{ display: 'flex', gap: 24, alignItems: 'center', opacity: i <= active ? 1 : 0.2 }}>
      <div style={{ fontSize: 44, color: i <= active ? COLORS.good : COLORS.border, transform: `scale(${i <= active ? appear(frame, fps, 0) : 1})` }}>✔</div>
      <div style={{ fontFamily: SANS, fontSize: 44, color: COLORS.text }}>{renderInline(p)}</div>
    </div>)}
  </AbsoluteFill>;
}

export function CtaView({ scene }: SceneProps<Extract<Scene, { kind: 'cta' }>>) {
  const { frame, fps } = useT();
  const pulse = 1 + Math.sin(frame / 8) * 0.03;
  return <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', gap: 40 }}>
    <Heading size={84}>{scene.heading}</Heading>
    <div style={{ background: '#ff0033', color: 'white', fontFamily: SANS, fontWeight: 800, fontSize: 46, padding: '22px 56px', borderRadius: 18, transform: `scale(${pulse * appear(frame, fps, 0.3)})` }}>SUBSCRIBE</div>
    {scene.nextUp && <div style={{ fontFamily: SANS, fontSize: 40, color: COLORS.muted, opacity: appear(frame, fps, 0.8) }}>Next up: <span style={{ color: COLORS.text }}>{scene.nextUp}</span></div>}
  </AbsoluteFill>;
}

export function SceneView(props: SceneProps) {
  const { scene } = props;
  switch (scene.kind) {
    case 'title': return <TitleView scene={scene} timing={props.timing} />;
    case 'concept': return <ConceptView scene={scene} timing={props.timing} />;
    case 'definition': return <DefinitionView scene={scene} timing={props.timing} />;
    case 'code': return <CodeView scene={scene} timing={props.timing} />;
    case 'terminal': return <TerminalView scene={scene} timing={props.timing} />;
    case 'steps': return <StepsView scene={scene} timing={props.timing} />;
    case 'diagram': return <DiagramView scene={scene} timing={props.timing} />;
    case 'comparison': return <ComparisonView scene={scene} timing={props.timing} />;
    case 'recap': return <RecapView scene={scene} timing={props.timing} />;
    case 'cta': return <CtaView scene={scene} timing={props.timing} />;
  }
}
