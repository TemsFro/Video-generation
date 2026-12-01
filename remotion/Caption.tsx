import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";

/** Sous-titre 1 à 3 mots, blanc gras avec contour noir, centré vers le milieu de l'écran. */
export const Caption = ({ text }: { text: string }) => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, 3, 6], [0.85, 1.06, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center", pointerEvents: "none" }}>
      <div
        style={{
          marginTop: 1180,
          padding: "0 60px",
          textAlign: "center",
          transform: `scale(${scale})`,
          fontFamily: "'Montserrat', 'Arial Black', 'Helvetica Neue', Arial, sans-serif",
          fontWeight: 900,
          fontSize: 76,
          lineHeight: 1.1,
          color: "#fff",
          WebkitTextStroke: "10px #000",
          paintOrder: "stroke fill",
          textShadow: "0 6px 14px rgba(0,0,0,0.45)",
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
