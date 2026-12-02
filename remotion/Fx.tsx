import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { Fx } from "../src/types";

/**
 * Effets fantastiques en surimpression (repère écran 1080×1920). Tout est calculé à partir du numéro
 * d'image : le rendu est déterministe, sans état ni aléatoire.
 * levitate et freeze agissent aussi sur les personnages, dans Scene.tsx.
 */
const rand = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const Star = ({ x, y, r, color, rot, opacity }: { x: number; y: number; r: number; color: string; rot: number; opacity: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${r})`} opacity={opacity}>
    <path d="M0 -1 C0.12 -0.12 0.12 -0.12 1 0 C0.12 0.12 0.12 0.12 0 1 C-0.12 0.12 -0.12 0.12 -1 0 C-0.12 -0.12 -0.12 -0.12 0 -1 Z" fill={color} />
  </g>
);

const Sparkles = ({ count = 46, frozen = false }: { count?: number; frozen?: boolean }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frozen ? 0 : frame / fps;
  const colors = ["#fff8d6", "#ffe680", "#e6fbff", "#ffe0f7", "#ffffff"];
  return (
    <svg viewBox="0 0 1080 1920" width="100%" height="100%" style={{ position: "absolute", inset: 0, filter: "drop-shadow(0 0 6px rgba(255,214,90,0.95)) drop-shadow(0 0 16px rgba(255,170,60,0.6))" }}>
      {Array.from({ length: count }, (_, i) => {
        const speed = 40 + rand(i, 1) * 90;
        const x = 120 + rand(i, 2) * 840 + Math.sin(t * (0.6 + rand(i, 3)) + i) * 30;
        const y0 = 300 + rand(i, 4) * 1300;
        const y = ((y0 - t * speed) % 1500 + 1500) % 1500 + 200;
        const tw = frozen ? 0.8 : 0.5 + 0.5 * Math.sin(t * (4 + rand(i, 5) * 5) + i * 1.7);
        const fadeIn = Math.min(1, (frame + 1) / (0.4 * fps) + rand(i, 6) * 0.3);
        return <Star key={i} x={x} y={y} r={(14 + rand(i, 7) * 26) * (0.6 + 0.4 * tw)} color={colors[i % colors.length]} rot={t * 40 + i * 20} opacity={tw * fadeIn} />;
      })}
    </svg>
  );
};

/** Le décor ondule : filtre SVG animé (turbulence + déplacement), appliqué au plan entier. */
export const RippleFilter = ({ id }: { id: string }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const strength = 14 + 10 * Math.sin(t * 2.2);
  return (
    <svg width="0" height="0" style={{ position: "absolute" }}>
      <filter id={id} x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency={`0.004 ${0.012 + 0.004 * Math.sin(t * 1.3)}`} numOctaves="2" seed={Math.floor(t * 8) % 50} />
        <feDisplacementMap in="SourceGraphic" scale={strength} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
};

/** Filtre CSS à appliquer au décor (et parfois à tout le plan) selon l'effet. */
export function fxBackgroundFilter(fx: Fx, rippleId: string): string | undefined {
  if (fx === "freeze") return "grayscale(0.75) brightness(0.92) contrast(1.05) hue-rotate(180deg) saturate(0.6)";
  if (fx === "ripple") return `url(#${rippleId})`;
  if (fx === "glow") return "brightness(1.08) saturate(1.15)";
  return undefined;
}

export const FxOverlay = ({ fx }: { fx: Fx }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  if (fx === "none") return null;
  if (fx === "sparkles") return <AbsoluteFill style={{ pointerEvents: "none" }}><Sparkles /></AbsoluteFill>;
  if (fx === "glow") {
    const pulse = 0.55 + 0.15 * Math.sin(t * 3);
    return (
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        <AbsoluteFill style={{ background: `radial-gradient(ellipse 60% 42% at 50% 46%, rgba(255,236,170,${pulse}) 0%, rgba(255,200,120,${pulse * 0.45}) 45%, rgba(40,20,80,0.4) 100%)`, mixBlendMode: "screen" }} />
        <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 40%, rgba(30,10,60,0.35) 100%)" }} />
        <Sparkles count={18} />
      </AbsoluteFill>
    );
  }
  if (fx === "levitate") {
    return <AbsoluteFill style={{ pointerEvents: "none", background: "radial-gradient(ellipse at 50% 60%, rgba(170,140,255,0.18), rgba(20,10,60,0.22))", mixBlendMode: "screen" }}><Sparkles count={20} /></AbsoluteFill>;
  }
  if (fx === "freeze") {
    // Poussière suspendue dans l'air et vignette bleutée : le temps s'est arrêté.
    const pulse = interpolate(frame, [0, 6, 18], [0.9, 0.35, 0.18], { extrapolateRight: "clamp" });
    return (
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 45%, rgba(190,230,255,${pulse * 0.4}) 0%, rgba(30,60,110,0.35) 100%)` }} />
        <Sparkles count={60} frozen />
      </AbsoluteFill>
    );
  }
  if (fx === "flash") {
    const o = interpolate(frame, [0, 2, 0.55 * fps], [1, 0.95, 0], { extrapolateRight: "clamp" });
    return (
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 45%, rgba(255,255,255,${o}) 0%, rgba(255,250,220,${o * 0.85}) 60%, rgba(255,240,200,${o * 0.6}) 100%)` }} />
        {frame > 4 ? <Sparkles count={24} /> : null}
      </AbsoluteFill>
    );
  }
  return null; // ripple : filtre sur le décor, pas de surimpression
};
