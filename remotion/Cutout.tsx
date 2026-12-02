import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { INK } from "./Character";

/**
 * Style « papier découpé » : mêmes rigs que le style cartoon, mais animés par à-coups (8 poses par seconde),
 * avec des contours fins, des membres sans contour, une ombre de papier posé et un grain de papier.
 * Le CSS surcharge les attributs stroke-width des SVG (le CSS l'emporte sur les attributs de présentation).
 */
export const STEP_FPS = 8;

/** Léger tremblement de la découpe à chaque pose, différent pour chaque personnage. */
export function jitter(frame: number, seed: number): { x: number; y: number; r: number } {
  const step = Math.floor(frame);
  const h = (k: number) => {
    const v = Math.sin(step * 12.9898 + seed * 78.233 + k * 37.719) * 43758.5453;
    return v - Math.floor(v) - 0.5;
  };
  return { x: h(1) * 4, y: h(2) * 3, r: h(3) * 1.6 };
}

export const CutoutCss = () => (
  <style>{`
    .cutout [stroke="${INK}"][stroke-width="7"], .cutout .limb-ink { stroke: none; }
    .cutout [stroke="${INK}"] { stroke: #2a1d22; }
    .cutout svg { shape-rendering: geometricPrecision; }
  `}</style>
);

/** Grain de papier et légère vignette, sur toute l'image (personnages et décor). */
export const PaperGrain = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // Le grain change aussi par à-coups, comme une pellicule de stop-motion.
  const seed = Math.floor((frame * STEP_FPS) / fps) % 7;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg width="100%" height="100%" viewBox="0 0 1080 1920" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, mixBlendMode: "multiply", opacity: 0.55 }}>
        <filter id="paper-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={seed} />
          <feColorMatrix type="matrix" values="0 0 0 0 0.55  0 0 0 0 0.48  0 0 0 0 0.40  0 0 0 0.9 0" />
        </filter>
        <rect width="1080" height="1920" filter="url(#paper-grain)" />
      </svg>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 55%, rgba(60,35,20,0.28) 100%)" }} />
    </AbsoluteFill>
  );
};

/** Bord blanc de découpe aux ciseaux + ombre du papier posé sur le décor. */
export const CUTOUT_FILTER =
  "drop-shadow(3px 0 0 #fbf7ee) drop-shadow(-3px 0 0 #fbf7ee) drop-shadow(0 3px 0 #fbf7ee) drop-shadow(0 -3px 0 #fbf7ee) drop-shadow(8px 10px 0 rgba(30,15,25,0.3))";
