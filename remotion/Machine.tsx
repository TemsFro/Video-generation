import type { ReactElement } from "react";
import { CHAR_H, CHAR_W, INK, shade, type CharacterPose } from "./Character";

/**
 * Personnage « machine » : borne, caisse automatique, robot… Un boîtier sur pied avec un écran à hauteur
 * de visage, et un visage en pixels qui cligne, parle (bouche en pixels calée sur les mots) et bugue
 * (lignes décalées, teinte rouge) quand il est en colère, surpris ou paniqué.
 * Couleurs : skin = boîtier, hair_color = pixels, top_color = fond de l'écran.
 */
const PX = 13; // taille d'un pixel du visage

export const Machine = (p: CharacterPose): ReactElement => {
  const { look, emotion, t, seed } = p;
  const body = look.skin;
  const pixel = look.hair_color;
  const angry = emotion === "angry";
  const glitchy = angry || emotion === "surprised" || emotion === "scared";
  const screen = angry ? "#5a0f16" : shade(look.top_color, 0.35);
  const glow = angry ? "#ff4d5e" : pixel;

  // Clignement : un court instant toutes les ~3 s, décalé selon le personnage.
  const blinkPhase = (t + seed * 3) % 3.1;
  const blink = blinkPhase < 0.12;
  // Bug : décalage horizontal de bandes de l'écran, par à-coups.
  const g = Math.floor(t * 12);
  const jolt = glitchy && Math.sin(g * 12.9898 + seed * 78.2) > 0.55;
  const bob = Math.sin(t * 2 + seed) * 1.5;

  // Grille du visage : écran 200×150, origine (50, 120).
  const SX = 50;
  const SY = 120;
  const cell = (cx: number, cy: number, key: string, color = glow) => (
    <rect key={key} x={SX + cx * PX} y={SY + cy * PX} width={PX - 2} height={PX - 2} fill={color} />
  );
  const eyes: ReactElement[] = [];
  const eye = (ox: number, side: number) => {
    if (blink) {
      for (let i = 0; i < 3; i++) eyes.push(cell(ox + i, 4, `b${side}${i}`));
      return;
    }
    switch (emotion) {
      case "happy": // ^ ^
        eyes.push(cell(ox, 4, `h${side}0`), cell(ox + 1, 3, `h${side}1`), cell(ox + 2, 4, `h${side}2`));
        break;
      case "sad":
      case "crying":
      case "tired":
        for (let i = 0; i < 3; i++) eyes.push(cell(ox + i, 4, `s${side}${i}`));
        eyes.push(cell(side < 0 ? ox + 2 : ox, 3, `s${side}b`));
        if (emotion === "crying") eyes.push(cell(ox + 1, 6 + (Math.floor(t * 4) % 3), `t${side}`, "#7fd3ff"));
        break;
      case "surprised":
      case "scared":
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== 1 || j !== 1) eyes.push(cell(ox + i, 2 + j, `o${side}${i}${j}`));
        break;
      case "suspicious":
        for (let i = 0; i < 3; i++) eyes.push(cell(ox + i, 4, `q${side}${i}`));
        eyes.push(cell(ox + 1, 3, `q${side}b`));
        break;
      default:
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) eyes.push(cell(ox + i + 0.5, 3 + j, `n${side}${i}${j}`));
    }
    if (angry) eyes.push(cell(ox + (side < 0 ? 0 : 2), 1, `a${side}0`), cell(ox + 1, 2, `a${side}1`)); // sourcils en colère
  };
  eye(2, -1);
  eye(10, 1);

  // Bouche : barre de pixels, plus haute quand la machine parle.
  const mouth: ReactElement[] = [];
  const open = Math.round(p.mouthOpen * 2.4);
  const mw = emotion === "happy" ? 7 : 5;
  const mx = Math.round((15 - mw) / 2);
  for (let i = 0; i < mw; i++) {
    const smile = emotion === "happy" && (i === 0 || i === mw - 1) ? -1 : emotion === "sad" && (i === 0 || i === mw - 1) ? 1 : 0;
    for (let j = 0; j <= open; j++) mouth.push(cell(mx + i, 8 + smile + j, `m${i}${j}`));
  }

  const face = (
    <g>
      {eyes}
      {mouth}
    </g>
  );

  return (
    <svg viewBox={`0 0 ${CHAR_W} ${CHAR_H}`} width="100%" height="100%" overflow="visible">
      <defs>
        <clipPath id={`scr${seed}`}>
          <rect x="40" y="110" width="220" height="160" rx="14" />
        </clipPath>
      </defs>
      <g transform={`translate(0 ${bob})`}>
        {/* pied et socle */}
        <rect x="120" y="470" width="60" height="150" fill={shade(body, 0.7)} stroke={INK} strokeWidth="7" />
        <rect x="70" y="600" width="160" height="34" rx="10" fill={shade(body, 0.6)} stroke={INK} strokeWidth="7" />
        {/* boîtier */}
        <rect x="18" y="80" width="264" height="400" rx="30" fill={body} stroke={INK} strokeWidth="7" />
        {/* zone de scan et fente à reçu */}
        <rect x="60" y="330" width="180" height="60" rx="10" fill={shade(body, 0.8)} stroke={INK} strokeWidth="5" />
        <rect x="95" y="352" width="110" height="14" rx="7" fill={angry ? "#ff4d5e" : "#e94f4f"} opacity={0.6 + 0.4 * Math.abs(Math.sin(t * 6))} />
        <rect x="110" y="415" width="80" height="10" rx="5" fill={INK} />
        {/* écran */}
        <rect x="40" y="110" width="220" height="160" rx="14" fill={screen} stroke={INK} strokeWidth="7" />
        <g clipPath={`url(#scr${seed})`}>
          {jolt ? (
            <>
              <g clipPath="none" transform="translate(-14 0)">
                <rect x="40" y="110" width="220" height="70" fill="none" />
                {face}
              </g>
              <rect x="40" y={150 + (g % 5) * 18} width="220" height="10" fill={glow} opacity="0.35" />
            </>
          ) : (
            face
          )}
          {/* lignes de balayage */}
          {Array.from({ length: 16 }, (_, i) => (
            <rect key={i} x="40" y={112 + i * 10} width="220" height="3" fill="#000" opacity="0.18" />
          ))}
        </g>
        <rect x="40" y="110" width="220" height="160" rx="14" fill="none" stroke={INK} strokeWidth="7" />
        {/* voyant */}
        <circle cx="250" cy="96" r="7" fill={glitchy ? "#ff4d5e" : "#4ade80"} stroke={INK} strokeWidth="3" />
      </g>
    </svg>
  );
};
