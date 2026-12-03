import { AbsoluteFill } from "remotion";
import { INK, shade } from "./Character";

/**
 * Décor vectoriel de secours, quand aucun générateur d'images n'est disponible (mode démo, ComfyUI éteint).
 * Le type de lieu est deviné à partir des mots de sa description. Repère : 1080×1920, sol à y = 1380.
 */
export const FLOOR_Y = 1380;

type Kind = "bedroom" | "kitchen" | "living" | "street" | "school" | "shop" | "park" | "hallway" | "office" | "room";

const KEYWORDS: [Kind, RegExp][] = [
  ["park", /park|square|garden|jardin|forest|playground|cemetery|field|beach|bench/i],
  ["bedroom", /bedroom|chambre|bed/i],
  ["kitchen", /kitchen|cuisine|dining/i],
  ["living", /living|salon|sofa|couch|lounge/i],
  ["school", /school|class|école|ecole|blackboard/i],
  ["shop", /shop|store|grocer|bakery|épicerie|magasin|boulangerie|pharmac|café|cafe|supermarket|supermarché|market|checkout|cashier|caisse|aisle|mall/i],
  ["street", /street|rue|road|outside|exterior|sidewalk|bus|station|town|village|square|parking|door step|doorstep|porch|façade|building/i],
  ["hallway", /hall|corridor|couloir|entrance|stair|landing/i],
  ["office", /office|bureau|desk|police|hospital|clinic|notary|bank|mairie/i],
];

export function guessKind(text: string): Kind {
  for (const [k, re] of KEYWORDS) if (re.test(text)) return k;
  return "room";
}

const hashStr = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967295;
};

const WALLS = ["#e9dcc4", "#d7e3d6", "#e6d3d3", "#d6dbe9", "#efe2c8", "#d9cfe6"];
const FLOORS = ["#a8774c", "#8e6a4c", "#b58a5e", "#7d6a5a"];

export const Backdrop = ({ label }: { label: string }) => {
  const kind = guessKind(label);
  const night = /night|nuit|dark|evening|soir/i.test(label);
  const h = hashStr(label);
  const wall = WALLS[Math.floor(h * WALLS.length)];
  const floor = FLOORS[Math.floor(h * 7) % FLOORS.length];
  const dim = night ? 0.55 : 1;
  const W = (c: string) => (night ? shade(c, dim) : c);
  const sky = night ? "#1c2546" : "#9ed2ef";
  const s = { stroke: INK, strokeWidth: 7, strokeLinejoin: "round" as const };

  const windowEl = (x: number, y: number, w: number, hh: number) => (
    <g>
      <rect x={x} y={y} width={w} height={hh} fill={sky} {...s} />
      {night ? <circle cx={x + w * 0.72} cy={y + hh * 0.28} r={w * 0.1} fill="#f4f1ea" /> : <circle cx={x + w * 0.72} cy={y + hh * 0.28} r={w * 0.08} fill="#fff5b8" />}
      <path d={`M${x + w / 2} ${y} V${y + hh} M${x} ${y + hh / 2} H${x + w}`} stroke={W("#f4f1ea")} strokeWidth="12" />
      <rect x={x} y={y} width={w} height={hh} fill="none" {...s} />
    </g>
  );
  const door = (x: number, color = "#8b4a3a") => (
    <g>
      <rect x={x} y={FLOOR_Y - 640} width="300" height="640" fill={W(color)} {...s} />
      <circle cx={x + 250} cy={FLOOR_Y - 320} r="14" fill="#e7c25a" stroke={INK} strokeWidth="5" />
    </g>
  );

  if (kind === "street" || kind === "park") {
    const houses = [0, 1, 2, 3].map((i) => {
      const hw = 300 + ((h * 1000 * (i + 1)) % 90);
      const x = -40 + i * 290;
      const hh = 520 + ((h * 777 * (i + 3)) % 200);
      const c = ["#e9c46a", "#f4a261", "#90be6d", "#e07a5f", "#c9b79c"][(i + Math.floor(h * 5)) % 5];
      return (
        <g key={i}>
          <rect x={x} y={FLOOR_Y - 160 - hh} width={hw} height={hh} fill={W(c)} {...s} />
          <path d={`M${x - 20} ${FLOOR_Y - 160 - hh} L${x + hw / 2} ${FLOOR_Y - 330 - hh} L${x + hw + 20} ${FLOOR_Y - 160 - hh} Z`} fill={W("#7b4a3a")} {...s} />
          {[0, 1].map((j) => (
            <rect key={j} x={x + 50 + j * 130} y={FLOOR_Y - 120 - hh + 60} width="80" height="110" fill={night ? "#ffd977" : "#cfe9f7"} {...s} />
          ))}
        </g>
      );
    });
    return (
      <AbsoluteFill>
        <svg viewBox="0 0 1080 1920" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
          <rect width="1080" height="1920" fill={sky} />
          {night ? <circle cx="820" cy="300" r="70" fill="#f4f1ea" /> : <circle cx="840" cy="300" r="80" fill="#fff1a8" />}
          {kind === "park"
            ? [0, 1, 2, 3, 4].map((i) => (
                <g key={i}>
                  <rect x={60 + i * 230} y={FLOOR_Y - 420} width="40" height="300" fill={W("#7a4a1e")} {...s} />
                  <circle cx={80 + i * 230} cy={FLOOR_Y - 480} r="150" fill={W(i % 2 ? "#4f8a4a" : "#5f9e55")} {...s} />
                </g>
              ))
            : houses}
          <rect x="-10" y={FLOOR_Y - 160} width="1100" height="200" fill={W(kind === "park" ? "#7dbb6a" : "#bdb6aa")} {...s} />
          <rect x="-10" y={FLOOR_Y + 40} width="1100" height="600" fill={W(kind === "park" ? "#6aa85a" : "#8f8a82")} {...s} />
        </svg>
      </AbsoluteFill>
    );
  }

  const furniture = (() => {
    switch (kind) {
      case "bedroom":
        return (
          <g>
            {windowEl(560, 560, 380, 420)}
            <rect x="80" y={FLOOR_Y - 330} width="120" height="330" fill={W("#9c6b3a")} {...s} />
            <rect x="60" y={FLOOR_Y - 230} width="560" height="200" rx="20" fill={W("#3d6fb6")} {...s} />
            <rect x="80" y={FLOOR_Y - 270} width="170" height="70" rx="26" fill={W("#f4f1ea")} {...s} />
            <rect x="800" y={FLOOR_Y - 260} width="200" height="260" fill={W("#b58a5e")} {...s} />
            <rect x="840" y={FLOOR_Y - 340} width="40" height="80" fill={W("#e7c25a")} {...s} />
          </g>
        );
      case "kitchen":
        return (
          <g>
            {windowEl(380, 520, 320, 300)}
            {[0, 1, 2, 3].map((i) => (
              <rect key={i} x={40 + i * 260} y="330" width="240" height="160" fill={W("#c98d5a")} {...s} />
            ))}
            <rect x="-10" y={FLOOR_Y - 330} width="1100" height="330" fill={W("#c98d5a")} {...s} />
            <rect x="-10" y={FLOOR_Y - 360} width="1100" height="40" fill={W("#e8e2d6")} {...s} />
            <rect x="760" y={FLOOR_Y - 720} width="260" height="720" fill={W("#e6e8ea")} {...s} />
          </g>
        );
      case "living":
        return (
          <g>
            {windowEl(120, 520, 320, 380)}
            <rect x="560" y="620" width="400" height="260" fill="#222" {...s} />
            <rect x="80" y={FLOOR_Y - 260} width="600" height="200" rx="30" fill={W("#a23b48")} {...s} />
            <rect x="60" y={FLOOR_Y - 330} width="640" height="110" rx="40" fill={W("#b8505c")} {...s} />
          </g>
        );
      case "school":
        return (
          <g>
            <rect x="140" y="420" width="800" height="420" fill="#2f5d50" {...s} />
            <path d="M200 520 Q300 480 380 540 M220 640 H520" stroke="#f4f1ea" strokeWidth="8" fill="none" />
            {[0, 1, 2].map((i) => (
              <rect key={i} x={60 + i * 360} y={FLOOR_Y - 160} width="280" height="40" fill={W("#c98d5a")} {...s} />
            ))}
          </g>
        );
      case "shop":
        return (
          <g>
            {[0, 1, 2].map((i) => (
              <g key={i}>
                <rect x={40 + i * 350} y="420" width="300" height={FLOOR_Y - 420} fill={W("#d9c4a0")} {...s} />
                {[0, 1, 2, 3].map((j) => (
                  <g key={j}>
                    <path d={`M${40 + i * 350} ${560 + j * 200} h300`} stroke={INK} strokeWidth="7" />
                    {[0, 1, 2, 3].map((k) => (
                      <rect key={k} x={60 + i * 350 + k * 68} y={500 + j * 200} width="50" height="60" fill={["#e07a5f", "#f2cc8f", "#81b29a", "#3d405b"][(j + k + i) % 4]} stroke={INK} strokeWidth="4" />
                    ))}
                  </g>
                ))}
              </g>
            ))}
          </g>
        );
      case "hallway":
        return (
          <g>
            {door(120)}
            {door(660, "#5c7a3a")}
            <rect x="460" y="560" width="160" height="200" fill={W("#d9c4a0")} {...s} />
          </g>
        );
      case "office":
        return (
          <g>
            {windowEl(600, 480, 380, 420)}
            <rect x="60" y={FLOOR_Y - 300} width="600" height="50" fill={W("#9c6b3a")} {...s} />
            <rect x="90" y={FLOOR_Y - 250} width="40" height="250" fill={W("#9c6b3a")} {...s} />
            <rect x="590" y={FLOOR_Y - 250} width="40" height="250" fill={W("#9c6b3a")} {...s} />
            <rect x="200" y={FLOOR_Y - 470} width="260" height="170" fill="#3d405b" {...s} />
          </g>
        );
      default:
        return (
          <g>
            {windowEl(560, 540, 360, 400)}
            {door(100)}
          </g>
        );
    }
  })();

  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1080 1920" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
        <rect width="1080" height="1920" fill={W(wall)} />
        <rect width="1080" height="1920" fill="url(#wallStripes)" opacity="0.25" />
        <defs>
          <pattern id="wallStripes" width="140" height="10" patternUnits="userSpaceOnUse">
            <rect width="70" height="10" fill={shade(wall, 0.92)} />
          </pattern>
        </defs>
        <rect x="-10" y="0" width="1100" height="90" fill={W(shade(wall, 0.85))} {...s} />
        {furniture}
        <rect x="-10" y={FLOOR_Y} width="1100" height="600" fill={W(floor)} {...s} />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path key={i} d={`M${i * 220 - 60} ${FLOOR_Y} L${i * 260 - 300} 1920`} stroke={shade(floor, 0.82)} strokeWidth="5" />
        ))}
        {night ? <rect width="1080" height="1920" fill="#0b1030" opacity="0.18" /> : null}
      </svg>
    </AbsoluteFill>
  );
};
