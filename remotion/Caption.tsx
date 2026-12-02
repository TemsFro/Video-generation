import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";

/** Forme comparable d'un mot : minuscules, sans accents ni ponctuation. */
export const normWord = (w: string) =>
  w
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9%]/g, "");

/**
 * Sous-titre de 1 à 3 mots : police Impact blanche à gros contour noir, les mots-clés du plan en jaune,
 * qui « sautent » à leur apparition.
 */
export const Caption = ({ text, keywords = [] }: { text: string; keywords?: string[] }) => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, 3, 6], [0.8, 1.1, 1], { extrapolateRight: "clamp" });
  const keys = new Set(keywords.flatMap((k) => k.split(/\s+/)).map(normWord).filter((k) => k.length > 1));
  const words = text.split(/(\s+)/);
  const hot = words.some((w) => keys.has(normWord(w)));
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center", pointerEvents: "none" }}>
      <div
        style={{
          marginTop: 1300,
          padding: "0 60px",
          textAlign: "center",
          transform: `scale(${hot ? scale * 1.08 : scale}) rotate(${hot ? -2 : 0}deg)`,
          fontFamily: "Impact, 'Anton', 'Arial Black', sans-serif",
          fontSize: 92,
          letterSpacing: 1,
          lineHeight: 1.05,
          textTransform: "uppercase",
          color: "#fff",
          WebkitTextStroke: "12px #000",
          paintOrder: "stroke fill",
          textShadow: "0 6px 14px rgba(0,0,0,0.45)",
        }}
      >
        {words.map((w, i) => (
          <span key={i} style={keys.has(normWord(w)) ? { color: "#ffd21f" } : undefined}>
            {w}
          </span>
        ))}
      </div>
    </AbsoluteFill>
  );
};
