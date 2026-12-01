import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { CameraMove, TimelineShot } from "../src/types";

/** Échelle et décalage (en % de l'image) au début et à la fin du plan. */
const MOVES: Record<CameraMove, { s: [number, number]; x: [number, number]; y: [number, number] }> = {
  push_in: { s: [1.04, 1.2], x: [0, 0], y: [0, -1] },
  pull_out: { s: [1.22, 1.04], x: [0, 0], y: [-1, 0] },
  pan_left: { s: [1.18, 1.18], x: [5, -5], y: [0, 0] },
  pan_right: { s: [1.18, 1.18], x: [-5, 5], y: [0, 0] },
  pan_up: { s: [1.18, 1.18], x: [0, 0], y: [5, -5] },
  pan_down: { s: [1.18, 1.18], x: [0, 0], y: [-5, 5] },
  static: { s: [1.06, 1.08], x: [0, 0], y: [0, 0] },
};

export const KenBurnsShot = ({ shot, index }: { shot: TimelineShot; index: number }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const m = MOVES[shot.camera] ?? MOVES.static;
  const p = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 1], {
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.sin),
  });
  const lerp = ([a, b]: [number, number]) => a + (b - a) * p;
  const transform = `scale(${lerp(m.s)}) translate(${lerp(m.x)}%, ${lerp(m.y)}%)`;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill style={{ transform }}>
        {shot.image ? (
          <Img src={staticFile(shot.image)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <Placeholder label={shot.label} index={index} />
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Image de remplacement en mode démo : décor dégradé + personnage 2D simplifié. */
const Placeholder = ({ label, index }: { label: string; index: number }) => {
  const hue = (index * 47) % 360;
  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, hsl(${hue} 25% 70%) 0%, hsl(${hue} 20% 45%) 62%, hsl(${(hue + 30) % 360} 30% 28%) 62%, hsl(${(hue + 30) % 360} 30% 18%) 100%)`,
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "sans-serif",
      }}
    >
      <svg width="420" height="900" viewBox="0 0 140 300" style={{ position: "absolute", top: 520 }}>
        <g stroke="#2b1838" strokeWidth="4" strokeLinecap="round">
          <line x1="58" y1="200" x2="52" y2="290" />
          <line x1="82" y1="200" x2="88" y2="290" />
          <rect x="42" y="112" width="56" height="95" rx="16" fill="#f2c230" />
          <circle cx="70" cy="62" r="50" fill="#8fe0c8" />
          <path d="M22 52 Q70 -10 118 52 Q70 30 22 52Z" fill="#b8642a" />
          <circle cx="52" cy="66" r="13" fill="#fff" />
          <circle cx="88" cy="66" r="13" fill="#fff" />
          <circle cx="52" cy="68" r="4" fill="#2b1838" stroke="none" />
          <circle cx="88" cy="68" r="4" fill="#2b1838" stroke="none" />
        </g>
        <circle cx="40" cy="86" r="7" fill="#f08a8a" opacity="0.7" />
        <circle cx="100" cy="86" r="7" fill="#f08a8a" opacity="0.7" />
      </svg>
      <div
        style={{
          position: "absolute",
          top: 140,
          left: 80,
          right: 80,
          color: "rgba(255,255,255,0.85)",
          fontSize: 34,
          lineHeight: 1.3,
          textAlign: "center",
        }}
      >
        <div style={{ fontSize: 28, opacity: 0.7, marginBottom: 12 }}>PLAN {index + 1} · image générée en mode réel</div>
        {label}
      </div>
    </AbsoluteFill>
  );
};
