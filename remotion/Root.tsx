import { Composition } from "remotion";
import { StoryVideo } from "./StoryVideo";
import type { VideoProps } from "../src/types";

const defaultProps: VideoProps = {
  hook: { text: "Chaque nuit, un enfant disparaît.", until: 75 },
  keywords: [],
  musicMutes: [],
  style: "cartoon",
  fps: 30,
  width: 1080,
  height: 1920,
  durationInFrames: 150,
  shots: [
    {
      from: 0,
      durationInFrames: 150,
      background: null,
      locationId: "chambre",
      locationLabel: "bedroom at night",
      framing: "medium",
      camera: "push_in",
      cast: [
        {
          id: "eli",
          name: "Eli",
          position: "center",
          action: "wave",
          emotion: "happy",
          facing: "front",
          prop: "none",
          look: { age: "child", skin: "#8fe0c8", hair_style: "bowl", hair_color: "#b8642a", top_color: "#f2c230", bottom_color: "#2b2f6b", accessory: "freckles", magic: "glow", body: "human" },
        },
      ],
      speakerId: null,
      speech: [],
      insert: null,
      fx: "sparkles",
      heroId: "eli",
    },
  ],
  captions: [{ text: "Aperçu", from: 0, durationInFrames: 150 }],
  voice: null,
  music: null,
  musicVolume: 0.14,
  voiceSpans: [],
  sfx: [],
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
