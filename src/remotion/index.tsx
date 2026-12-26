import { Composition } from 'remotion';
import React from 'react';
import { TutorialThumbnail, TutorialVideo, type TutorialVideoProps } from './TutorialVideo';

export const FPS = 30;
export const compositionId = 'DigitalTutorial';
export const thumbnailId = 'DigitalTutorialThumbnail';
export const durationInFrames = (props: Pick<TutorialVideoProps, 'timings'>, fps = FPS) => Math.max(fps, Math.ceil(props.timings.duration * fps) + Math.round(fps * 0.5));

const sample: TutorialVideoProps = {
  script: { title: 'Digital Tutorial', summary: '', language: 'en', tags: [], scenes: [
    { id: 'title-1', kind: 'title', title: 'Digital Tutorial', narration: 'Welcome.' },
    { id: 'cta-1', kind: 'cta', heading: 'Keep building', narration: 'Subscribe.' },
  ] },
  timings: { duration: 6, segments: [{ id: 'title-1', start: 0, end: 3, sentences: [] }, { id: 'cta-1', start: 3, end: 6, sentences: [] }] },
  captions: [],
  chapters: [],
};

export const RemotionRoot: React.FC = () => <>
  <Composition<any, TutorialVideoProps> id={compositionId} component={TutorialVideo} durationInFrames={FPS * 6} fps={FPS} width={1920} height={1080} defaultProps={sample} calculateMetadata={({ props }) => ({ durationInFrames: durationInFrames(props) })} />
  <Composition id={thumbnailId} component={TutorialThumbnail} durationInFrames={1} fps={FPS} width={1280} height={720} defaultProps={{ title: 'Digital Tutorial' }} />
</>;
export default RemotionRoot;
