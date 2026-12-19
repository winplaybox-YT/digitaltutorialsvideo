import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { CaptionLine, NarrationTimings, TutorialScript } from '../script';
import { COLORS, MONO, SANS, SceneView, type LocalTiming } from './scenes';

export interface TutorialVideoProps {
  [key: string]: unknown;
  script: TutorialScript;
  timings: NarrationTimings;
  captions: CaptionLine[];
  chapters: { start: number; title: string }[];
  brand?: string;
  /** Narration file inside the bundle's public dir (preview only; production muxes audio with FFmpeg). */
  audio?: string;
  showCaptions?: boolean;
}

const TRANSITION = 0.35;

export const TutorialVideo: React.FC<TutorialVideoProps> = ({ script, timings, captions, chapters, brand = 'DIGITAL TUTORIALS', audio, showCaptions = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const byId = new Map(timings.segments.map(s => [s.id, s]));
  const chapter = [...chapters].reverse().find(c => t >= c.start)?.title ?? script.title;
  return <AbsoluteFill style={{ background: `radial-gradient(1200px 700px at 80% -10%, #12305a 0%, ${COLORS.bg} 60%)`, color: COLORS.text, fontFamily: SANS }}>
    <Grid />
    {audio && <Audio src={staticFile(audio)} />}
    {script.scenes.map((scene, i) => {
      const seg = byId.get(scene.id);
      if (!seg) return null;
      const next = script.scenes[i + 1] ? byId.get(script.scenes[i + 1]!.id) : undefined;
      const from = Math.round(seg.start * fps);
      const end = Math.round((next?.start ?? timings.duration) * fps);
      const timing: LocalTiming = { duration: (end - from) / fps, sentences: seg.sentences.map(s => ({ text: s.text, start: s.start - seg.start, end: s.end - seg.start })) };
      return <Sequence key={scene.id} from={from} durationInFrames={Math.max(1, end - from)} name={`${scene.kind} ${scene.id}`}>
        <Fade duration={timing.duration}><SceneView scene={scene} timing={timing} /></Fade>
      </Sequence>;
    })}
    <TopBar brand={brand} chapter={chapter} />
    {showCaptions && <Captions captions={captions} t={t} />}
    <Progress t={t} total={durationInFrames / fps} chapters={chapters} />
  </AbsoluteFill>;
};

function Fade({ children, duration }: { children: React.ReactNode; duration: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const opacity = Math.min(interpolate(t, [0, TRANSITION], [0, 1], { extrapolateRight: 'clamp' }), interpolate(t, [duration - TRANSITION * 0.6, duration], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  const y = interpolate(t, [0, TRANSITION], [18, 0], { extrapolateRight: 'clamp' });
  return <AbsoluteFill style={{ opacity, transform: `translateY(${y}px)` }}>{children}</AbsoluteFill>;
}

function Grid() {
  return <AbsoluteFill style={{ backgroundImage: 'linear-gradient(rgba(124,247,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(124,247,255,0.035) 1px, transparent 1px)', backgroundSize: '64px 64px' }} />;
}

function TopBar({ brand, chapter }: { brand: string; chapter: string }) {
  return <div style={{ position: 'absolute', top: 44, left: 120, right: 120, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
    <div style={{ fontFamily: MONO, fontSize: 26, letterSpacing: 4, color: COLORS.accent }}>{brand}</div>
    <div style={{ fontFamily: SANS, fontSize: 26, color: COLORS.muted, maxWidth: 1100, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{chapter}</div>
  </div>;
}

function Captions({ captions, t }: { captions: CaptionLine[]; t: number }) {
  const line = captions.find(c => t >= c.start - 0.05 && t <= c.end + 0.25);
  if (!line) return null;
  return <div style={{ position: 'absolute', left: 160, right: 160, bottom: 74, display: 'flex', justifyContent: 'center' }}>
    <div style={{ background: 'rgba(3,7,15,0.78)', borderRadius: 14, padding: '12px 26px', fontFamily: SANS, fontSize: 38, fontWeight: 600, lineHeight: 1.3, textAlign: 'center' }}>
      {line.words.map((w, i) => <span key={i} style={{ color: t >= w.start ? '#ffffff' : '#8ea0bd' }}>{w.word}{i < line.words.length - 1 ? ' ' : ''}</span>)}
    </div>
  </div>;
}

function Progress({ t, total, chapters }: { t: number; total: number; chapters: { start: number }[] }) {
  return <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, background: 'rgba(255,255,255,0.06)' }}>
    <div style={{ width: `${Math.min(100, (t / Math.max(1, total)) * 100)}%`, height: '100%', background: `linear-gradient(90deg, ${COLORS.accent}, ${COLORS.accent2})` }} />
    {chapters.slice(1).map(c => <div key={c.start} style={{ position: 'absolute', left: `${(c.start / Math.max(1, total)) * 100}%`, top: 0, width: 4, height: '100%', background: COLORS.bg }} />)}
  </div>;
}

/** 1280x720 thumbnail: the lesson title over an editor motif. */
export const TutorialThumbnail: React.FC<{ [key: string]: unknown; title: string; code?: string; language?: string; brand?: string }> = ({ title, code, brand = 'DIGITAL TUTORIALS' }) => {
  const size = title.length > 46 ? 74 : title.length > 28 ? 88 : 104;
  return <AbsoluteFill style={{ background: `linear-gradient(135deg, #0b1d3a 0%, ${COLORS.bg} 55%, #1d1033 100%)`, padding: 70, fontFamily: SANS }}>
    {code && <div style={{ position: 'absolute', right: -40, top: 90, width: 620, opacity: 0.32, fontFamily: MONO, fontSize: 26, lineHeight: 1.5, color: COLORS.accent, whiteSpace: 'pre', transform: 'rotate(-6deg)' }}>{code.split('\n').slice(0, 12).join('\n')}</div>}
    <div style={{ fontFamily: MONO, fontSize: 30, letterSpacing: 5, color: COLORS.accent }}>{brand}</div>
    <div style={{ marginTop: 'auto', fontWeight: 900, fontSize: size, lineHeight: 1.02, color: '#ffffff', maxWidth: 1000, textShadow: '0 8px 30px rgba(0,0,0,0.6)', letterSpacing: -1 }}>{title}</div>
    <div style={{ marginTop: 26, height: 12, width: 360, borderRadius: 6, background: `linear-gradient(90deg, ${COLORS.accent}, ${COLORS.accent2})` }} />
  </AbsoluteFill>;
};
