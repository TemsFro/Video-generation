import { Machine } from "./Machine";
import type { ReactElement } from "react";
import type { Action, Emotion, Look, Prop } from "../src/types";

/**
 * Personnage 2D vectoriel animé, dans le style de la référence : gros contours violet foncé,
 * tête ronde, grands yeux blancs, joues roses, membres fins en tube.
 *
 * Tout est fonction du temps du plan (frame, fps) : aucun état, donc chaque image rendue est reproductible.
 * Repère : viewBox 300×640, pieds au centre bas (150, 630).
 */
export const INK = "#2b1838";
export const CHAR_W = 300;
export const CHAR_H = 640;

export type CharacterPose = {
  look: Look;
  emotion: Emotion;
  action: Action;
  facing: "front" | "left" | "right";
  /** Ouverture de la bouche 0..1 (lip-sync), calculée à partir du timing des mots. */
  mouthOpen: number;
  /** Personnage en train de marcher (jambes et rebond). */
  walking: boolean;
  /** Temps du plan, en secondes. */
  t: number;
  /** Graine propre au personnage pour décaler clignements et respiration. */
  seed: number;
  /** Seulement la tête et les épaules (portrait sur une affiche, une photo). */
  portrait?: boolean;
  /** Objet tenu dans la main droite. */
  prop?: Prop;
};

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3));
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Assombrit une couleur hex (pour les ombres et les joues). */
export function shade(hex: string, k: number): string {
  const m = hex.replace("#", "").match(/^([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m) return hex;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  const ch = (s: number) => clamp(Math.round(((n >> s) & 255) * k), 0, 255);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

const AGE_SCALE: Record<Look["age"], number> = { child: 0.74, teen: 0.88, adult: 1, elder: 0.96 };
export const ageScale = (look: Look) => AGE_SCALE[look.age] ?? 1;

/** Clignement : fermé 0..1, toutes les 2,5 à 4,5 s selon la graine. */
function blinkAmount(t: number, seed: number): number {
  const period = 2.5 + hash(seed) * 2;
  const phase = (t + hash(seed + 3) * period) % period;
  const d = 0.14;
  if (phase > d) return 0;
  return Math.sin((phase / d) * Math.PI);
}

/** Bras en deux segments : angles en degrés (0 = pendant vers le bas, positif = vers l'extérieur). */
function armPath(sx: number, sy: number, a1: number, a2: number, side: -1 | 1) {
  const r1 = ((a1 * side) * Math.PI) / 180;
  const ex = sx + Math.sin(r1) * 62;
  const ey = sy + Math.cos(r1) * 62;
  const r2 = (((a1 + a2) * side) * Math.PI) / 180;
  const hx = ex + Math.sin(r2) * 58;
  const hy = ey + Math.cos(r2) * 58;
  return { d: `M${sx} ${sy} L${ex} ${ey} L${hx} ${hy}`, hx, hy };
}

type Arms = { l1: number; l2: number; r1: number; r2: number };

/** Angles des bras selon l'action, avec une mise en place douce sur les 8 premières images. */
function armsFor(action: Action, emotion: Emotion, t: number, walking: boolean): Arms {
  const rest: Arms = { l1: 10, l2: 8, r1: 10, r2: 8 };
  if (walking) {
    const s = Math.sin(t * 9.5) * 22;
    return { l1: 8 + s, l2: 14, r1: 8 - s, r2: 14 };
  }
  const k = ease(t / 0.3);
  const mix = (a: Arms): Arms => ({
    l1: rest.l1 + (a.l1 - rest.l1) * k,
    l2: rest.l2 + (a.l2 - rest.l2) * k,
    r1: rest.r1 + (a.r1 - rest.r1) * k,
    r2: rest.r2 + (a.r2 - rest.r2) * k,
  });
  switch (action) {
    case "point":
      return mix({ l1: 10, l2: 8, r1: 100, r2: -10 });
    case "wave": {
      const w = Math.sin(t * 12) * 22;
      return mix({ l1: 10, l2: 8, r1: 150, r2: 10 + w });
    }
    case "hands_on_face":
      return mix({ l1: 150, l2: 110, r1: 150, r2: 110 });
    case "shrug":
      return mix({ l1: 55, l2: -70, r1: 55, r2: -70 });
    case "jump":
      return mix({ l1: 150, l2: 15, r1: 150, r2: 15 });
    case "talk": {
      const g = Math.sin(t * 3.2) * 12;
      return mix({ l1: 12, l2: 10, r1: 35 + g, r2: 40 });
    }
    default:
      if (emotion === "crying") return mix({ l1: 150, l2: 115, r1: 25, r2: 30 });
      if (emotion === "scared") return mix({ l1: 30, l2: 60, r1: 30, r2: 60 });
      if (emotion === "angry") return mix({ l1: 25, l2: -25, r1: 25, r2: -25 });
      return rest;
  }
}

export const Character = (p: CharacterPose) => {
  if (p.look.body === "machine") return <Machine {...p} />;
  const { look, emotion, action, t, seed } = p;
  const skin = look.skin;
  const blush = "#f08a8a";

  // ── Mouvements du corps ────────────────────────────────────────────────
  const breath = Math.sin(t * 2.4 + seed) * 1.6;
  const walkPhase = t * 9.5;
  const bob = p.walking ? -Math.abs(Math.sin(walkPhase)) * 9 : 0;
  const jumpY = action === "jump" ? -Math.abs(Math.sin(t * 5.5)) * 70 : 0;
  const shiver = emotion === "scared" ? Math.sin(t * 55) * 1.6 : 0;
  const lean = p.walking ? (p.facing === "left" ? -4 : p.facing === "right" ? 4 : 0) : 0;

  // Tête : regard, hochement, « non », regard circulaire.
  let headRot = p.facing === "left" ? -5 : p.facing === "right" ? 5 : 0;
  let headX = p.facing === "left" ? -6 : p.facing === "right" ? 6 : 0;
  let headY = 0;
  let pupilX = p.facing === "left" ? -9 : p.facing === "right" ? 9 : 0;
  let pupilY = 0;
  if (action === "nod") headY = Math.max(0, Math.sin(t * 9)) * 8;
  if (action === "shake_head") {
    headRot += Math.sin(t * 11) * 7;
    headX += Math.sin(t * 11) * 6;
  }
  if (action === "look_around") {
    const s = Math.sin(t * 2.6);
    pupilX = s * 11;
    headRot += s * 6;
    headX += s * 5;
  }
  if (emotion === "sad" || emotion === "crying" || emotion === "tired") pupilY = 5;
  if (emotion === "suspicious") pupilX = p.facing === "left" ? -11 : 11;
  if (action === "talk" || p.mouthOpen > 0) headRot += Math.sin(t * 4.1 + seed) * 1.6;

  // ── Visage ────────────────────────────────────────────────────────────
  const blink = blinkAmount(t, seed);
  const lidBase = emotion === "tired" ? 0.45 : emotion === "suspicious" ? 0.35 : emotion === "happy" ? 0.12 : 0;
  const lid = clamp(Math.max(lidBase, blink));
  const eyeR = emotion === "surprised" ? 33 : emotion === "scared" ? 31 : 29;
  const pupilR = emotion === "scared" || emotion === "surprised" ? 6 : 8.5;

  const legs = (() => {
    const swing = p.walking ? Math.sin(walkPhase) * 26 : 0;
    const leg = (hx: number, ang: number) => {
      const r = (ang * Math.PI) / 180;
      const fx = hx + Math.sin(r) * 168;
      const fy = 438 + Math.cos(r) * 168;
      return { d: `M${hx} 438 L${fx} ${fy}`, fx, fy };
    };
    return [leg(132, swing), leg(168, -swing)];
  })();

  const arms = armsFor(action, emotion, t, p.walking);
  const armL = armPath(104, 318, arms.l1, arms.l2, -1);
  const armR = armPath(196, 318, arms.r1, arms.r2, 1);

  const hair = Hair({ look });
  const elder = look.age === "elder";

  const head = (
    <g transform={`translate(${headX} ${headY}) rotate(${headRot} 150 260)`}>
      {hair.back}
      <circle cx="150" cy="185" r="104" fill={skin} stroke={INK} strokeWidth="7" />
      {elder ? (
        <g stroke={shade(skin, 0.75)} strokeWidth="3" fill="none" strokeLinecap="round">
          <path d="M92 132 Q104 126 116 132 M184 132 Q196 126 208 132" />
          <path d="M84 222 Q90 230 98 232 M216 222 Q210 230 202 232" />
        </g>
      ) : null}
      {/* joues */}
      <ellipse cx="88" cy="222" rx="17" ry="11" fill={blush} opacity={emotion === "angry" ? 0.9 : 0.55} />
      <ellipse cx="212" cy="222" rx="17" ry="11" fill={blush} opacity={emotion === "angry" ? 0.9 : 0.55} />
      {look.accessory === "freckles" || look.age === "child" ? (
        <g fill={shade(skin, 0.55)}>
          {[[80, 214], [92, 226], [98, 212], [204, 214], [210, 228], [222, 214]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="2.6" />
          ))}
        </g>
      ) : null}
      {/* yeux */}
      {[112, 188].map((cx, i) => (
        <g key={cx}>
          <circle cx={cx} cy="178" r={eyeR} fill="#fff" stroke={INK} strokeWidth="6" />
          <circle cx={cx + pupilX * (i === 0 ? 0.9 : 1) + (i === 0 ? 4 : -4)} cy={180 + pupilY} r={pupilR} fill={INK} />
          <circle cx={cx + pupilX + (i === 0 ? 1 : -7)} cy={176 + pupilY} r="2.4" fill="#fff" />
          {lid > 0.02 ? (
            <path
              d={`M${cx - eyeR - 4} ${178 - eyeR - 4} H${cx + eyeR + 4} V${178 - eyeR + lid * eyeR * 2.1} H${cx - eyeR - 4} Z`}
              fill={skin}
              stroke="none"
            />
          ) : null}
          {lid > 0.02 ? (
            <path d={`M${cx - eyeR + 2} ${178 - eyeR + lid * eyeR * 2.05} H${cx + eyeR - 2}`} stroke={INK} strokeWidth="5" strokeLinecap="round" />
          ) : null}
        </g>
      ))}
      {/* sourcils */}
      <Brows emotion={emotion} color={elder ? "#9a9a9a" : look.hair_style === "bald" ? INK : shade(look.hair_color, 0.7)} t={t} />
      {/* bouche */}
      <Mouth emotion={emotion} open={p.mouthOpen} t={t} />
      {look.accessory === "mustache" || look.accessory === "beard" ? (
        <path d="M118 246 Q134 232 150 244 Q166 232 182 246 Q166 256 150 250 Q134 256 118 246 Z" fill={look.hair_color} stroke={INK} strokeWidth="4" />
      ) : null}
      {look.accessory === "beard" ? (
        <path d="M70 230 Q80 318 150 326 Q220 318 230 230 Q214 262 196 266 Q150 284 104 266 Q86 262 70 230 Z" fill={look.hair_color} stroke={INK} strokeWidth="5" />
      ) : null}
      {look.accessory === "glasses" ? (
        <g fill="none" stroke={INK} strokeWidth="5">
          <circle cx="112" cy="178" r="36" />
          <circle cx="188" cy="178" r="36" />
          <path d="M148 176 L152 176" />
        </g>
      ) : null}
      {/* larmes et sueur */}
      {emotion === "crying" ? <Tears t={t} /> : null}
      {emotion === "scared" ? (
        <path d="M232 120 Q244 140 236 150 Q226 154 224 142 Q226 132 232 120 Z" fill="#9fd8ff" stroke={INK} strokeWidth="3" />
      ) : null}
      {hair.front}
    </g>
  );

  if (p.portrait) {
    return (
      <svg viewBox="0 70 300 400" width="100%" height="100%" overflow="visible">
        <path d="M70 470 Q76 330 150 326 Q224 330 230 470 Z" fill={look.top_color} stroke={INK} strokeWidth="7" />
        {head}
      </svg>
    );
  }

  const outline = (d: string, color: string, w: number, key: string) => (
    <g key={key}>
      <path className="limb-ink" d={d} stroke={INK} strokeWidth={w + 9} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d={d} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </g>
  );

  return (
    <svg viewBox={`0 0 ${CHAR_W} ${CHAR_H}`} width="100%" height="100%" overflow="visible">
      <g transform={`translate(${shiver} ${bob + jumpY}) rotate(${lean} 150 630)`}>
        {/* jambes et chaussures */}
        {legs.map((l, i) => (
          <g key={i}>
            {outline(l.d, look.bottom_color, 17, `leg${i}`)}
            <ellipse cx={l.fx + (i === 0 ? -6 : 6)} cy={l.fy + 6} rx="22" ry="12" fill="#f4f1ea" stroke={INK} strokeWidth="5" />
            <path d={`M${l.fx - 18 + (i === 0 ? -6 : 6)} ${l.fy + 8} h36`} stroke="#d64545" strokeWidth="4" />
          </g>
        ))}
        {look.accessory === "backpack" ? (
          <rect x="182" y="300" width="56" height="96" rx="16" fill="#4f8fd6" stroke={INK} strokeWidth="6" />
        ) : null}
        {/* bras arrière */}
        {outline(armL.d, look.top_color, 15, "armL")}
        <circle cx={armL.hx} cy={armL.hy} r="12" fill={skin} stroke={INK} strokeWidth="5" />
        {/* torse */}
        <g transform={`translate(0 ${-breath * 0.5})`}>
          <path
            d="M104 300 Q150 286 196 300 L206 438 Q150 450 94 438 Z"
            fill={look.top_color}
            stroke={INK}
            strokeWidth="7"
            strokeLinejoin="round"
          />
          {look.accessory === "apron" ? <path d="M118 330 H182 L188 440 H112 Z" fill="#f4f1ea" stroke={INK} strokeWidth="5" /> : null}
          {look.accessory === "tie" ? <path d="M144 304 L156 304 L162 380 L150 394 L138 380 Z" fill="#c0392b" stroke={INK} strokeWidth="4" /> : null}
          {look.accessory !== "apron" && look.accessory !== "tie" ? (
            <path d="M122 386 Q150 396 178 386 L182 420 Q150 428 118 420 Z" fill={shade(look.top_color, 0.85)} stroke={INK} strokeWidth="4" />
          ) : null}
          {look.accessory === "scarf" ? (
            <path d="M104 296 Q150 316 196 296 L198 316 Q150 338 102 316 Z M170 316 L180 372 L162 374 L156 324 Z" fill="#d64545" stroke={INK} strokeWidth="5" />
          ) : null}
        </g>
        {/* tête */}
        <g transform={`translate(0 ${-breath})`}>{head}</g>
        {/* bras avant, avec l'objet tenu */}
        {outline(armR.d, look.top_color, 15, "armR")}
        {p.prop && p.prop !== "none" ? <PropItem prop={p.prop} x={armR.hx} y={armR.hy} t={t} /> : null}
        <circle cx={armR.hx} cy={armR.hy} r="12" fill={skin} stroke={INK} strokeWidth="5" />
      </g>
    </svg>
  );
};

const Brows = ({ emotion, color, t }: { emotion: Emotion; color: string; t: number }) => {
  // Coordonnées [x1, y1, x2, y2] du sourcil gauche (le droit est en miroir).
  const shapes: Partial<Record<Emotion, [number, number, number, number]>> = {
    neutral: [90, 136, 132, 134],
    happy: [90, 130, 132, 126],
    sad: [92, 130, 134, 120],
    crying: [92, 132, 134, 118],
    scared: [90, 128, 132, 116],
    surprised: [90, 118, 132, 112],
    angry: [92, 124, 134, 140],
    tired: [90, 140, 132, 140],
    suspicious: [90, 140, 132, 136],
  };
  const [x1, y1, x2, y2] = shapes[emotion] ?? shapes.neutral!;
  const lift = emotion === "surprised" ? Math.sin(t * 3) * 2 : 0;
  const right = emotion === "suspicious" ? [210, 126, 168, 120] : [300 - x1, y1, 300 - x2, y2];
  return (
    <g stroke={color} strokeWidth="7" strokeLinecap="round">
      <path d={`M${x1} ${y1 - lift} L${x2} ${y2 - lift}`} />
      <path d={`M${right[0]} ${right[1] - lift} L${right[2]} ${right[3] - lift}`} />
    </g>
  );
};

const Mouth = ({ emotion, open, t }: { emotion: Emotion; open: number; t: number }) => {
  if (open > 0.05) {
    const ry = 4 + open * 16;
    const rx = emotion === "surprised" || emotion === "scared" ? 13 : 20 - open * 4;
    return (
      <g>
        <ellipse cx="150" cy="246" rx={rx} ry={ry} fill="#5a1a2a" stroke={INK} strokeWidth="5" />
        {ry > 10 ? <ellipse cx="150" cy={246 + ry * 0.5} rx={rx * 0.55} ry={ry * 0.32} fill="#e0707a" /> : null}
      </g>
    );
  }
  const wob = emotion === "crying" || emotion === "scared" ? Math.sin(t * 20) * 2 : 0;
  switch (emotion) {
    case "happy":
      return <path d="M122 236 Q150 270 178 236 Q150 248 122 236 Z" fill="#5a1a2a" stroke={INK} strokeWidth="5" strokeLinejoin="round" />;
    case "sad":
    case "crying":
      return <path d={`M128 ${256 + wob} Q150 ${236 + wob} 172 ${256 + wob}`} fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />;
    case "surprised":
      return <ellipse cx="150" cy="248" rx="12" ry="16" fill="#5a1a2a" stroke={INK} strokeWidth="5" />;
    case "scared":
      return <ellipse cx="150" cy={248 + wob * 0.5} rx="10" ry="8" fill="#5a1a2a" stroke={INK} strokeWidth="5" />;
    case "angry":
      return <path d="M128 252 Q150 242 172 252" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />;
    case "tired":
      return <path d="M134 248 H166" stroke={INK} strokeWidth="6" strokeLinecap="round" />;
    case "suspicious":
      return <path d="M134 250 Q156 246 172 240" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />;
    default:
      return <path d="M132 242 Q150 254 168 242" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />;
  }
};

const Tears = ({ t }: { t: number }) => {
  const drops = [0, 0.45];
  return (
    <g>
      {[104, 196].map((x) => (
        <g key={x}>
          <path d={`M${x} 204 Q${x - 4} 240 ${x} 262`} stroke="#7cc8ff" strokeWidth="7" strokeLinecap="round" fill="none" opacity="0.85" />
          {drops.map((d) => {
            const ph = ((t + d + x * 0.01) % 0.9) / 0.9;
            return <ellipse key={d} cx={x} cy={210 + ph * 80} rx="5" ry="7" fill="#9fd8ff" stroke={INK} strokeWidth="2.5" opacity={1 - ph} />;
          })}
        </g>
      ))}
    </g>
  );
};

/** Cheveux : une partie derrière la tête, une devant. */
function Hair({ look }: { look: Look }): { back: ReactElement | null; front: ReactElement | null } {
  const c = look.age === "elder" && look.hair_style !== "bald" ? "#c9c9c9" : look.hair_color;
  const s = { fill: c, stroke: INK, strokeWidth: 7, strokeLinejoin: "round" as const };
  const bow = look.accessory === "bow" ? <path d="M196 96 L230 78 L226 116 Z M196 96 L166 76 L172 114 Z" fill="#e85d9e" stroke={INK} strokeWidth="5" /> : null;
  switch (look.hair_style) {
    case "bowl":
      return { back: null, front: <g><path d="M44 170 Q46 70 150 66 Q254 70 256 170 Q230 128 150 124 Q70 128 44 170 Z" {...s} />{bow}</g> };
    case "messy":
      return {
        back: null,
        front: <path d="M50 160 Q40 120 70 112 Q62 76 104 82 Q116 52 150 66 Q178 46 200 80 Q240 74 234 112 Q262 124 250 162 Q220 120 150 118 Q80 120 50 160 Z" {...s} />,
      };
    case "long":
      return {
        back: <path d="M48 180 Q30 330 74 360 L226 360 Q270 330 252 180 Z" {...s} />,
        front: <g><path d="M46 176 Q50 74 150 70 Q250 74 254 176 Q222 116 150 112 Q80 116 46 176 Z" {...s} />{bow}</g>,
      };
    case "bun":
      return {
        back: <circle cx="150" cy="62" r="40" {...s} />,
        front: <g><path d="M48 166 Q52 76 150 74 Q248 76 252 166 Q226 112 150 110 Q74 112 48 166 Z" {...s} />{bow}</g>,
      };
    case "ponytail":
      return {
        back: <path d="M236 120 Q300 150 280 250 Q262 220 240 200 Z" {...s} />,
        front: <g><path d="M48 166 Q52 76 150 74 Q248 76 252 166 Q226 112 150 110 Q74 112 48 166 Z" {...s} />{bow}</g>,
      };
    case "curly":
      return {
        back: null,
        front: (
          <g>
            {[[60, 140], [74, 100], [104, 78], [140, 68], [176, 72], [208, 88], [234, 116], [244, 150]].map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r="30" {...s} />
            ))}
          </g>
        ),
      };
    case "cap":
      return {
        back: null,
        front: (
          <g>
            <path d="M52 150 Q56 70 150 68 Q244 70 248 150 Z" fill={look.hair_color} stroke={INK} strokeWidth="7" />
            <path d="M44 148 Q150 130 270 152 L272 168 Q150 152 40 166 Z" fill={shade(look.hair_color, 0.75)} stroke={INK} strokeWidth="6" />
          </g>
        ),
      };
    case "beanie":
      return {
        back: null,
        front: (
          <g>
            <path d="M52 150 Q56 60 150 58 Q244 60 248 150 Z" fill={look.hair_color} stroke={INK} strokeWidth="7" />
            <rect x="44" y="134" width="212" height="32" rx="14" fill={shade(look.hair_color, 0.8)} stroke={INK} strokeWidth="6" />
            <circle cx="150" cy="54" r="18" fill={shade(look.hair_color, 0.8)} stroke={INK} strokeWidth="6" />
          </g>
        ),
      };
    case "bald":
      return {
        back: null,
        front: look.age === "elder" ? (
          <g>
            <path d="M48 196 Q42 140 72 126 Q80 170 66 210 Z" fill="#d9d9d9" stroke={INK} strokeWidth="6" />
            <path d="M252 196 Q258 140 228 126 Q220 170 234 210 Z" fill="#d9d9d9" stroke={INK} strokeWidth="6" />
          </g>
        ) : null,
      };
    default:
      // short
      return { back: null, front: <g><path d="M50 160 Q52 72 150 70 Q248 72 250 160 Q232 110 180 104 Q150 120 104 106 Q66 116 50 160 Z" {...s} />{bow}</g> };
  }
}

/** Objet tenu, dessiné centré sur la main (x, y). */
const PropItem = ({ prop, x, y, t }: { prop: Prop; x: number; y: number; t: number }) => {
  const s = { stroke: INK, strokeWidth: 5, strokeLinejoin: "round" as const };
  switch (prop) {
    case "phone":
      return (
        <g transform={`translate(${x} ${y}) rotate(-8)`}>
          <rect x="-18" y="-58" width="36" height="66" rx="8" fill="#222" {...s} />
          <rect x="-12" y="-50" width="24" height="48" rx="3" fill="#8fd0ff" />
        </g>
      );
    case "radio":
      // Talkie-walkie : boîtier, antenne, grille de haut-parleur, voyant qui clignote.
      return (
        <g transform={`translate(${x} ${y}) rotate(-6)`}>
          <rect x="6" y="-104" width="9" height="46" rx="4" fill="#222" {...s} />
          <rect x="-20" y="-64" width="40" height="78" rx="9" fill="#2f3a2f" {...s} />
          {[0, 1, 2].map((i) => (
            <rect key={i} x="-12" y={-50 + i * 10} width="24" height="4" rx="2" fill="#111" />
          ))}
          <circle cx="11" cy="-56" r="4" fill={Math.floor(t * 3) % 2 ? "#ff4d4d" : "#5a1a1a"} />
        </g>
      );
    case "letter":
    case "photo":
      return (
        <g transform={`translate(${x} ${y}) rotate(-12)`}>
          <rect x="-30" y="-52" width="60" height="44" fill={prop === "photo" ? "#fff" : "#fffbef"} {...s} />
          {prop === "photo" ? <rect x="-22" y="-46" width="44" height="28" fill="#9ed2ef" /> : <path d="M-28 -50 L0 -28 L28 -50" fill="none" {...s} />}
        </g>
      );
    case "fruit":
      return (
        <g transform={`translate(${x} ${y - 22})`}>
          <circle r="20" fill="#f28c28" {...s} />
          <path d="M0 -20 Q8 -32 16 -28" fill="none" stroke="#3a7d2c" strokeWidth="5" />
        </g>
      );
    case "flower":
      return (
        <g transform={`translate(${x} ${y})`}>
          <path d="M0 0 L4 -80" stroke="#3a7d2c" strokeWidth="6" />
          {[0, 72, 144, 216, 288].map((a) => (
            <circle key={a} cx={4 + Math.cos((a * Math.PI) / 180) * 14} cy={-84 + Math.sin((a * Math.PI) / 180) * 14} r="11" fill="#e85d9e" {...s} />
          ))}
          <circle cx="4" cy="-84" r="9" fill="#ffd23f" {...s} />
        </g>
      );
    case "cup":
      return (
        <g transform={`translate(${x} ${y - 20})`}>
          <rect x="-20" y="-24" width="40" height="44" rx="6" fill="#f4f1ea" {...s} />
          <path d="M20 -14 Q36 -10 20 8" fill="none" {...s} />
          <path d={`M-6 -34 Q${-10 + Math.sin(t * 3) * 4} -48 -4 -60`} stroke="#bbb" strokeWidth="4" fill="none" />
        </g>
      );
    case "book":
      return <rect x={x - 32} y={y - 50} width="64" height="78" rx="4" fill="#3d6fb6" {...s} />;
    case "bag":
      return (
        <g transform={`translate(${x} ${y})`}>
          <path d="M-18 4 Q0 -24 18 4" fill="none" {...s} />
          <rect x="-34" y="4" width="68" height="70" rx="10" fill="#c98d5a" {...s} />
        </g>
      );
    case "umbrella":
      return (
        <g transform={`translate(${x} ${y})`}>
          <path d="M0 0 L0 -150" stroke={INK} strokeWidth="6" />
          <path d="M-90 -140 Q0 -230 90 -140 Q60 -156 30 -140 Q0 -156 -30 -140 Q-60 -156 -90 -140 Z" fill="#d64545" {...s} />
        </g>
      );
    case "flashlight":
      return (
        <g transform={`translate(${x} ${y}) rotate(-60)`}>
          <rect x="-12" y="-10" width="56" height="22" rx="6" fill="#555" {...s} />
          <path d="M44 -14 L300 -90 L300 110 L44 18 Z" fill="#fff3b0" opacity="0.35" />
        </g>
      );
    case "gift":
      return (
        <g transform={`translate(${x} ${y - 26})`}>
          <rect x="-30" y="-28" width="60" height="56" fill="#e85d9e" {...s} />
          <path d="M0 -28 V28 M-30 0 H30" stroke="#ffd23f" strokeWidth="8" />
        </g>
      );
    case "key":
      return (
        <g transform={`translate(${x} ${y - 10}) rotate(-30)`}>
          <circle cx="0" cy="0" r="12" fill="#e7c25a" {...s} />
          <path d="M12 0 H48 M38 0 V12 M46 0 V10" stroke={INK} strokeWidth="6" />
        </g>
      );
    default:
      return null;
  }
};
