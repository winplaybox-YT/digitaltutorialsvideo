import { Composition } from 'remotion';
import React from 'react';
import { TutorialComposition, type TutorialCompositionProps } from './TutorialComposition';

export const FPS = 30;
export const compositionId = 'DigitalTutorial';
export const calculateDurationInFrames = (props: TutorialCompositionProps) => Math.max(1, Math.ceil(props.scenes.reduce((n, scene) => n + scene.durationHintSeconds, 0) * FPS));

export const RemotionRoot: React.FC = () => <Composition<any, TutorialCompositionProps> id={compositionId} component={TutorialComposition} durationInFrames={FPS * 30} fps={FPS} width={1920} height={1080} defaultProps={{ scenes: [], captions: [], title: 'Digital Tutorial' }} calculateMetadata={({ props }) => ({ durationInFrames: calculateDurationInFrames(props) })} />;
export default RemotionRoot;
