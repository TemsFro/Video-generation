import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import type { VideoProps } from "../src/types";
import { KenBurnsShot } from "./KenBurnsShot";
import { Caption } from "./Caption";

export const StoryVideo = (props: VideoProps) => (
  <AbsoluteFill style={{ backgroundColor: "#000" }}>
    {props.shots.map((shot, i) => (
      <Sequence key={`s${i}`} from={shot.from} durationInFrames={shot.durationInFrames}>
        <KenBurnsShot shot={shot} index={i} />
      </Sequence>
    ))}
    {props.captions.map((c, i) => (
      <Sequence key={`c${i}`} from={c.from} durationInFrames={c.durationInFrames} layout="none">
        <Caption text={c.text} />
      </Sequence>
    ))}
    {props.voice ? <Audio src={staticFile(props.voice)} /> : null}
    {props.music ? <Audio src={staticFile(props.music)} volume={props.musicVolume} loop /> : null}
  </AbsoluteFill>
);
