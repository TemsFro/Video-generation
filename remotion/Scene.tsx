import { AbsoluteFill, Img, interpolate, Easing, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { Position, TimelineCast, TimelineShot } from "../src/types";
import { Backdrop } from "./Backdrop";
import { FxOverlay, RippleFilter, fxBackgroundFilter } from "./Fx";
import { CUTOUT_FILTER, CutoutCss, STEP_FPS, jitter } from "./Cutout";
import { Character, CHAR_H, CHAR_W, ageScale } from "./Character";
import { InsertShot } from "./Insert";

/** Scène : un décor + des personnages animés, filmés par une caméra virtuelle. Repère de la scène : 1080×1920. */
const STAGE_W = 1080;
const STAGE_H = 1920;
const FEET_Y = 1610;
const ADULT_H = 860; // hauteur d'un adulte en plan large, en pixels de scène

const POS_X: Record<Position, number> = { far_left: 170, left: 330, center: 540, right: 750, far_right: 910 };

const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % 1000;
};

/** Écarte les personnages placés au même endroit, puis ramène le groupe dans le cadre. */
function layout(cast: TimelineCast[]): number[] {
  const xs = cast.map((c) => POS_X[c.position] ?? 540);
  if (cast.length < 2) return xs;
  const order = xs.map((x, i) => ({ x, i })).sort((a, b) => a.x - b.x || a.i - b.i);
  const minGap = 290;
  for (let k = 1; k < order.length; k++) {
    if (order[k].x - order[k - 1].x < minGap) order[k].x = order[k - 1].x + minGap;
  }
  const lo = order[0].x;
  const hi = order[order.length - 1].x;
  let shift = 0;
  if (hi > 940) shift = 940 - hi;
  if (lo + shift < 140) shift = 540 - (lo + hi) / 2;
  for (const o of order) xs[o.i] = o.x + shift;
  return xs;
}

export const Scene = ({ shot, style = "cartoon" }: { shot: TimelineShot; style?: "cartoon" | "cutout" }) => (
  <AbsoluteFill className={style === "cutout" ? "cutout" : undefined}>
    {style === "cutout" ? <CutoutCss /> : null}
    {shot.insert ? <InsertShot shot={shot} /> : <StageShot shot={shot} cutout={style === "cutout"} />}
    <FxOverlay fx={shot.fx ?? "none"} />
  </AbsoluteFill>
);

const StageShot = ({ shot, cutout = false }: { shot: TimelineShot; cutout?: boolean }) => {
  const realFrame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  // Papier découpé : les personnages bougent par à-coups (8 poses par seconde), comme en stop-motion.
  const frame = cutout ? Math.floor((realFrame * STEP_FPS) / fps) * (fps / STEP_FPS) : realFrame;
  const t = frame / fps;
  const dur = durationInFrames / fps;
  // La caméra reste fluide, même en papier découpé.
  const p = interpolate(realFrame, [0, Math.max(1, durationInFrames - 1)], [0, 1], {
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.sin),
  });

  const xs = layout(shot.cast);

  // ── Positions des personnages (entrées et sorties en marchant) ────────────
  const fx = shot.fx ?? "none";
  const actors = shot.cast.map((c, i) => {
    const magic = c.look.magic ?? "none";
    const h = ADULT_H * ageScale(c.look) * (magic === "tiny" ? 0.36 : 1);
    // Temps figé : tout le monde est immobile sauf le héros.
    const frozen = fx === "freeze" && c.id !== shot.heroId;
    const w = (h * CHAR_W) / CHAR_H;
    const target = xs[i];
    let x = target;
    let walking = false;
    let dir: "left" | "right" | null = null;
    const walkTime = Math.min(1.8, dur * 0.6);
    if (frozen) {
      // reste à sa place, sans marcher
    } else if (c.action === "walk_in_left" || c.action === "walk_in_right") {
      const from = c.action === "walk_in_left" ? -260 : STAGE_W + 260;
      const k = Math.min(1, t / walkTime);
      x = from + (target - from) * k;
      walking = k < 1;
      dir = c.action === "walk_in_left" ? "right" : "left";
    } else if (c.action === "walk_out_left" || c.action === "walk_out_right") {
      const start = dur * 0.25;
      const to = c.action === "walk_out_left" ? -320 : STAGE_W + 320;
      const k = Math.max(0, Math.min(1, (t - start) / walkTime));
      x = target + (to - target) * k;
      walking = k > 0 && k < 1;
      dir = c.action === "walk_out_left" ? "left" : "right";
    }
    const speaking = shot.speakerId === c.id;
    const mouthOpen = speaking && !frozen ? mouthAt(frame, fps, shot.speech) : 0;
    // Flottement : fantômes en permanence, tout le monde pendant une lévitation.
    const seed = hash(c.id);
    let lift = 0;
    if (magic === "ghost") lift += 40 + 14 * Math.sin(t * 2.1 + seed * 6);
    if (fx === "levitate") lift += interpolate(t, [0, 1.2], [0, 110], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) }) + 12 * Math.sin(t * 2.6 + seed * 6);
    return { c, x, w, h, walking, dir, mouthOpen, seed, frozen, magic, lift };
  });

  // ── Caméra ─────────────────────────────────────────────────────────────
  const visible = actors.length ? actors : null;
  const focusActor = visible ? visible[0] : null;
  let zoom = shot.framing === "closeup" ? 2.25 : shot.framing === "medium" ? 1.45 : 1.0;
  let focusX = 540;
  let fy = 1080;
  if (visible) {
    if (shot.framing === "closeup" && focusActor) {
      focusX = focusActor.x;
      fy = FEET_Y - focusActor.h * 0.8;
    } else if (shot.framing === "medium") {
      focusX = visible.reduce((a, v) => a + v.x, 0) / visible.length;
      fy = FEET_Y - Math.max(...visible.map((v) => v.h)) * 0.62;
    } else {
      focusX = 540;
      fy = FEET_Y - ADULT_H * 0.55;
    }
  }
  let panX = 0;
  let shakeX = 0;
  let shakeY = 0;
  switch (shot.camera) {
    case "push_in":
      zoom *= 1 + 0.12 * p;
      break;
    case "pull_out":
      zoom *= 1.12 - 0.12 * p;
      break;
    case "pan_left":
      panX = 70 - 140 * p;
      zoom *= 1.06;
      break;
    case "pan_right":
      panX = -70 + 140 * p;
      zoom *= 1.06;
      break;
    case "shake": {
      const k = Math.max(0, 1 - t / 0.6);
      shakeX = Math.sin(realFrame * 2.3) * 22 * k;
      shakeY = Math.cos(realFrame * 3.1) * 14 * k;
      zoom *= 1.04;
      break;
    }
    default:
      zoom *= 1 + 0.025 * p;
  }
  // Point visé placé au-dessus du centre (les sous-titres sont en dessous).
  const targetY = shot.framing === "wide" ? 980 : 820;
  let tx = 540 - (focusX + panX) * zoom;
  let ty = targetY - fy * zoom;
  tx = Math.min(0, Math.max(STAGE_W - STAGE_W * zoom, tx)) + shakeX;
  ty = Math.min(0, Math.max(STAGE_H - STAGE_H * zoom, ty)) + shakeY;

  // Le décor bouge un peu moins que les personnages : effet de profondeur.
  const bgBlur = shot.framing === "closeup" ? 5 : shot.framing === "medium" ? 1.5 : 0;
  const bgParallax = -panX * 0.25;
  const rippleId = `ripple-${shot.from}`;
  const bgFilter = [bgBlur ? `blur(${bgBlur}px)` : "", fxBackgroundFilter(fx, rippleId) ?? ""].filter(Boolean).join(" ") || undefined;

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#111" }}>
      {fx === "ripple" ? <RippleFilter id={rippleId} /> : null}
      <div style={{ position: "absolute", left: 0, top: 0, width: STAGE_W, height: STAGE_H, transformOrigin: "0 0", transform: `translate(${tx}px, ${ty}px) scale(${zoom})` }}>
        <div style={{ position: "absolute", inset: 0, transform: `translateX(${bgParallax}px) scale(1.04)`, filter: bgFilter }}>
          {shot.background ? (
            <Img src={staticFile(shot.background)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <Backdrop label={`${shot.locationId ?? ""} ${shot.locationLabel}`} />
          )}
        </div>
        {actors
          .map((a, i) => ({ a, i }))
          .sort((u, v) => u.a.h - v.a.h || u.i - v.i)
          .map(({ a }) => {
            const facing = a.walking && a.dir ? a.dir : a.c.facing;
            // Petit « tassement » à l'arrivée pour les émotions fortes : le personnage réagit.
            const react = !a.frozen && (a.c.emotion === "surprised" || a.c.emotion === "scared") ? interpolate(t, [0, 0.12, 0.3], [0.92, 1.05, 1], { extrapolateRight: "clamp" }) : 1;
            const glow = 0.6 + 0.4 * Math.sin(t * 3 + a.seed * 6);
            const charFilter =
              a.magic === "ghost"
                ? "brightness(1.25) saturate(0.55) drop-shadow(0 0 22px rgba(190,230,255,0.95))"
                : a.magic === "glow"
                  ? `drop-shadow(0 0 ${14 + 14 * glow}px rgba(255,221,120,${0.7 + 0.3 * glow}))`
                  : a.frozen
                    ? "saturate(0.35) brightness(0.95) hue-rotate(160deg)"
                    : undefined;
            const shadowScale = Math.max(0.35, 1 - a.lift / 260);
            const j = cutout ? jitter(frame, a.seed) : { x: 0, y: 0, r: 0 };
            const paperShadow = cutout ? CUTOUT_FILTER : "";
            const filters = [charFilter ?? "", paperShadow].filter(Boolean).join(" ") || undefined;
            return (
              <div key={a.c.id} style={{ position: "absolute", left: a.x - a.w / 2, top: FEET_Y - a.h, width: a.w, height: a.h }}>
                <div style={{ position: "absolute", left: a.w * 0.12, right: a.w * 0.12, bottom: -a.h * 0.02, height: a.h * 0.05, borderRadius: "50%", background: "rgba(0,0,0,0.28)", filter: "blur(4px)", transform: `scale(${shadowScale})`, opacity: a.magic === "ghost" ? 0.35 : shadowScale }} />
                <div style={{ width: "100%", height: "100%", transformOrigin: "50% 100%", transform: `translate(${j.x}px, ${j.y - a.lift}px) rotate(${j.r}deg) scaleY(${react}) scaleX(${2 - react})`, opacity: a.magic === "ghost" ? 0.62 : 1, filter: filters }}>
                  <Character
                    look={a.c.look}
                    emotion={a.c.emotion}
                    action={a.c.action}
                    facing={facing}
                    mouthOpen={a.mouthOpen}
                    walking={a.walking}
                    t={a.frozen ? 0.4 : t}
                    seed={a.seed}
                    prop={a.c.prop}
                  />
                </div>
              </div>
            );
          })}
      </div>
    </AbsoluteFill>
  );
};

/** Ouverture de la bouche à partir des intervalles de mots : ouverte sur les syllabes, fermée entre les mots. */
export function mouthAt(frame: number, fps: number, speech: [number, number][]): number {
  for (const [a, b] of speech) {
    if (frame >= a && frame <= b) {
      const local = (frame - a) / fps;
      const edge = Math.min(1, (frame - a) / 2, (b - frame) / 2);
      return Math.max(0, edge) * (0.3 + 0.7 * Math.abs(Math.sin(local * 17)));
    }
  }
  return 0;
}
