import { Composition } from "remotion";
import { StoryVideo } from "./StoryVideo";
import type { VideoProps } from "../src/types";

const defaultProps: VideoProps = {
  fps: 30,
  width: 1080,
  height: 1920,
  durationInFrames: 150,
  shots: [
    { image: null, label: "Aperçu : lance `npm run demo` pour un vrai rendu", camera: "push_in", from: 0, durationInFrames: 150 },
  ],
  captions: [{ text: "Aperçu", from: 0, durationInFrames: 150 }],
  voice: null,
  music: null,
  musicVolume: 0.12,
};

export const RemotionRoot = () => (
  <Composition
    id="StoryVideo"
    component={StoryVideo}
    defaultProps={defaultProps}
    fps={30}
    width={1080}
    height={1920}
    durationInFrames={150}
    calculateMetadata={({ props }) => ({
      durationInFrames: props.durationInFrames,
      fps: props.fps,
      width: props.width,
      height: props.height,
    })}
  />
);
