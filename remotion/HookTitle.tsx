import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { normWord } from "./Caption";

/**
 * L'accroche en grand, à la place des sous-titres (le haut de l'image est pris par les inserts), dès la première frame : un bandeau blanc au texte noir (le code
 * visuel des titres TikTok), qui claque à l'apparition et disparaît en fondu quand la voix a fini de la dire.
 * Les mots-clés de l'histoire y sont surlignés en jaune.
 */
export const HookTitle = ({ text, keywords = [] }: { text: string; keywords?: string[] }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const pop = interpolate(frame, [0, 4, 8], [0.6, 1.07, 1], { extrapolateRight: "clamp", easing: Easing.out(Easing.back(2)) });
  const out = interpolate(frame, [durationInFrames - 6, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const wobble = Math.sin(frame / 7) * 0.6;
  const keys = new Set(keywords.flatMap((k) => k.split(/\s+/)).map(normWord).filter((k) => k.length > 2));
  const words = text.split(/(\s+)/);
  // Taille adaptée à la longueur pour tenir sur 2 à 4 lignes.
  const size = text.length > 70 ? 66 : text.length > 45 ? 76 : 88;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center", pointerEvents: "none" }}>
      <div
        style={{
          marginTop: 1110,
          maxWidth: 940,
          padding: "26px 38px 30px",
          background: "#fff",
          borderRadius: 26,
          border: "7px solid #111",
          boxShadow: "0 14px 0 rgba(0,0,0,0.35)",
          transform: `scale(${pop}) rotate(${-1.5 + wobble}deg)`,
          opacity: out,
          textAlign: "center",
          fontFamily: "Impact, 'Anton', 'Arial Black', sans-serif",
          fontSize: size,
          lineHeight: 1.08,
          letterSpacing: 0.5,
          textTransform: "uppercase",
          color: "#111",
        }}
      >
        {words.map((w, i) => (
          <span key={i} style={keys.has(normWord(w)) ? { background: "#ffd21f", borderRadius: 8, padding: "0 6px" } : undefined}>
            {w}
          </span>
        ))}
      </div>
    </AbsoluteFill>
  );
};
