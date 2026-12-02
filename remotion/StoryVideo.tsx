import { AbsoluteFill, Audio, Sequence, interpolate, staticFile } from "remotion";
import type { VideoProps } from "../src/types";
import { Scene } from "./Scene";
import { Caption } from "./Caption";

/** La musique descend sous la voix et remonte dans les silences (fondus de 6 images). */
export function musicGain(frame: number, spans: [number, number][], base: number): number {
  let duck = 0;
  for (const [a, b] of spans) {
    if (frame < a - 6) break;
    duck = Math.max(duck, interpolate(frame, [a - 6, a, b, b + 9], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  }
  return base * (1 - 0.55 * duck);
}

export const StoryVideo = (props: VideoProps) => (
  <AbsoluteFill style={{ backgroundColor: "#000" }}>
    {props.shots.map((shot, i) => (
      <Sequence key={`s${i}`} from={shot.from} durationInFrames={shot.durationInFrames}>
        <Scene shot={shot} />
      </Sequence>
    ))}
    {props.captions.map((c, i) => (
      <Sequence key={`c${i}`} from={c.from} durationInFrames={c.durationInFrames} layout="none">
        <Caption text={c.text} />
      </Sequence>
    ))}
    {props.voice ? <Audio src={staticFile(props.voice)} /> : null}
    {props.music ? (
      <Audio src={staticFile(props.music)} loop volume={(f) => musicGain(f, props.voiceSpans, props.musicVolume)} />
    ) : null}
    {props.sfx.map((s, i) => (
      <Sequence key={`fx${i}`} from={s.from} layout="none">
        <Audio src={staticFile(s.file)} volume={s.volume} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
