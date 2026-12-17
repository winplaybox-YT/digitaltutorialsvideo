import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { CaptionSegment } from '../audio/whisperxAligner';
import type { ScenePlan } from '../domain';

export interface TutorialCompositionProps { [key: string]: unknown; scenes: ScenePlan[]; captions: CaptionSegment[]; title: string; }

export const TutorialComposition: React.FC<TutorialCompositionProps> = ({ scenes, captions, title }) => {
  const frame = useCurrentFrame(); const { fps, width, height } = useVideoConfig();
  const seconds = frame / fps;
  const current = scenes.find((scene, index) => seconds >= scenes.slice(0, index).reduce((n, s) => n + s.durationHintSeconds, 0) && seconds < scenes.slice(0, index + 1).reduce((n, s) => n + s.durationHintSeconds, 0)) ?? scenes.at(-1);
  const caption = captions.find(c => seconds >= c.start && seconds <= c.end);
  const progress = interpolate(frame, [0, 30], [0, 1], { extrapolateRight: 'clamp' });
  return <AbsoluteFill style={{ background: '#07111f', color: '#f5f7fb', fontFamily: 'Inter, Arial, sans-serif', padding: Math.round(width * 0.06), justifyContent: 'space-between' }}>
    <div style={{ opacity: progress, fontSize: Math.round(width * 0.025), color: '#7cf7ff', letterSpacing: 2 }}>DIGITAL TUTORIALS</div>
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 28 }}>
      <div style={{ fontSize: Math.round(width * 0.055), fontWeight: 800, lineHeight: 1.05 }}>{current?.title ?? title}</div>
      <div style={{ background: '#101f35', border: '1px solid #244567', borderRadius: 18, padding: 28, fontFamily: 'ui-monospace, SFMono-Regular, monospace', fontSize: Math.round(width * 0.022), lineHeight: 1.45, color: current?.kind === 'code' ? '#ffe14d' : '#c9d7ea', whiteSpace: 'pre-wrap' }}>{current?.sourceText ?? title}</div>
    </div>
    <div style={{ minHeight: Math.round(height * 0.08), textAlign: 'center', fontSize: Math.round(width * 0.026), fontWeight: 700, color: '#ffffff' }}>{caption?.text ?? ''}</div>
  </AbsoluteFill>;
};
