import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { Look, TimelineShot } from "../src/types";
import { Character, INK } from "./Character";

/**
 * Gros plan sur un objet, dessiné en vectoriel : le texte est net, bien orthographié et lisible,
 * ce que les générateurs d'images ratent souvent. Le portrait éventuel est le vrai rig du personnage.
 */
const HAND = "'Segoe Print', 'Comic Sans MS', 'Bradley Hand', cursive";
const SANS = "'Arial Black', 'Montserrat', 'Helvetica Neue', Arial, sans-serif";
const BODY = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

const GROUNDS: Record<string, string> = {
  poster: "repeating-radial-gradient(circle at 30% 30%, #b98a5a 0 3px, #a87a4c 3px 7px)",
  note: "repeating-radial-gradient(circle at 30% 30%, #b98a5a 0 3px, #a87a4c 3px 7px)",
  letter: "repeating-linear-gradient(90deg, #8b5a2b 0 90px, #7f5226 90px 96px)",
  photo: "repeating-linear-gradient(90deg, #8b5a2b 0 90px, #7f5226 90px 96px)",
  newspaper: "repeating-linear-gradient(90deg, #8b5a2b 0 90px, #7f5226 90px 96px)",
  calendar: "linear-gradient(#e9dcc4, #dccdb1)",
  sign: "linear-gradient(#9ed2ef 0 60%, #bdb6aa 60%)",
  phone: "radial-gradient(circle at 50% 40%, #2d3a5a, #10162a)",
  screen: "radial-gradient(circle at 50% 40%, #2d3a5a, #10162a)",
};

const Portrait = ({ look, size }: { look: Look; size: number }) => (
  <div style={{ width: size, height: size * 1.33, background: "#dfe9f2", border: `6px solid ${INK}`, overflow: "hidden" }}>
    <Character look={look} emotion="happy" action="idle" facing="front" mouthOpen={0} walking={false} t={0.5} seed={1} portrait />
  </div>
);

export const InsertShot = ({ shot }: { shot: TimelineShot }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const ins = shot.insert!;
  const t = frame / fps;
  const enter = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const push = interpolate(frame, [0, durationInFrames], [1, 1.08], { extrapolateRight: "clamp" });
  const scale = (1.12 - 0.12 * enter) * push;
  const rot = (1 - enter) * -4 + (ins.kind === "note" || ins.kind === "photo" ? -2 : 0);
  // Texte qui s'écrit pour les messages et les mots manuscrits.
  const typed = ["phone", "note", "letter", "screen"].includes(ins.kind)
    ? ins.text.slice(0, Math.ceil(ins.text.length * Math.min(1, t / Math.max(0.5, Math.min((durationInFrames / fps) * 0.5, ins.text.length / 22)))))
    : ins.text;
  const portrait = ins.photoLook;

  let body: ReactNode;
  switch (ins.kind) {
    case "poster":
      body = (
        <Paper w={820} style={{ background: "#fbfaf6", padding: "50px 46px", textAlign: "center" }}>
          <div style={{ fontFamily: SANS, fontSize: 92, color: "#c0392b", letterSpacing: 2 }}>{ins.title.toUpperCase()}</div>
          {portrait ? <div style={{ display: "flex", justifyContent: "center", margin: "28px 0" }}><Portrait look={portrait} size={420} /></div> : null}
          <div style={{ fontFamily: BODY, fontWeight: 800, fontSize: 50, color: INK, lineHeight: 1.2 }}>{ins.text}</div>
        </Paper>
      );
      break;
    case "phone":
      body = (
        <div style={{ width: 640, height: 1240, borderRadius: 80, background: "#111", border: `10px solid ${INK}`, padding: 26, boxShadow: "0 30px 60px rgba(0,0,0,.5)" }}>
          <div style={{ width: "100%", height: "100%", borderRadius: 56, background: "#f2f2f7", overflow: "hidden", fontFamily: BODY }}>
            <div style={{ background: "#e5e5ea", padding: "70px 30px 26px", textAlign: "center", fontWeight: 800, fontSize: 44, color: "#111" }}>
              {portrait ? <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}><div style={{ width: 120, height: 120, borderRadius: "50%", overflow: "hidden", border: `4px solid ${INK}`, background: "#dfe9f2" }}><Character look={portrait} emotion="happy" action="idle" facing="front" mouthOpen={0} walking={false} t={0.5} seed={1} portrait /></div></div> : null}
              {ins.title}
            </div>
            <div style={{ padding: 34 }}>
              <div style={{ background: "#e5e5ea", color: "#111", fontSize: 50, lineHeight: 1.25, padding: "26px 32px", borderRadius: 40, maxWidth: "88%", fontWeight: 600 }}>
                {typed}
                {typed.length < ins.text.length ? <span style={{ opacity: Math.floor(t * 4) % 2 ? 1 : 0.2 }}>▍</span> : null}
              </div>
            </div>
          </div>
        </div>
      );
      break;
    case "letter":
    case "note":
      body = (
        <Paper
          w={ins.kind === "note" ? 720 : 840}
          style={{
            background: ins.kind === "note" ? "#ffe680" : "#fffbef",
            backgroundImage: ins.kind === "note" ? undefined : "repeating-linear-gradient(#fffbef 0 78px, #b9cbea 78px 82px)",
            padding: "56px 54px",
            minHeight: ins.kind === "note" ? 720 : 980,
          }}
        >
          <div style={{ fontFamily: HAND, fontSize: 52, color: "#c0392b", marginBottom: 24 }}>{ins.title}</div>
          <div style={{ fontFamily: HAND, fontSize: 60, color: "#1b3a8a", lineHeight: 1.35 }}>{typed}</div>
        </Paper>
      );
      break;
    case "newspaper":
      body = (
        <Paper w={860} style={{ background: "#f1ede2", padding: "40px 44px" }}>
          <div style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontWeight: 900, fontSize: 84, textAlign: "center", borderBottom: `6px double ${INK}`, paddingBottom: 14 }}>{ins.title}</div>
          <div style={{ display: "flex", gap: 30, marginTop: 30, alignItems: "flex-start" }}>
            {portrait ? <Portrait look={portrait} size={300} /> : null}
            <div style={{ fontFamily: "Georgia, serif", fontWeight: 800, fontSize: 52, lineHeight: 1.15, color: INK }}>{ins.text}</div>
          </div>
          <div style={{ marginTop: 30, height: 14, background: "#cfc8b6" }} />
          <div style={{ marginTop: 16, height: 14, width: "80%", background: "#cfc8b6" }} />
        </Paper>
      );
      break;
    case "calendar":
      body = (
        <Paper w={700} style={{ background: "#fff", padding: 0, textAlign: "center" }}>
          <div style={{ background: "#c0392b", color: "#fff", fontFamily: SANS, fontSize: 64, padding: "26px 0" }}>{ins.title}</div>
          <div style={{ fontFamily: BODY, fontWeight: 900, fontSize: 64, color: INK, padding: "60px 40px", lineHeight: 1.15 }}>{ins.text}</div>
        </Paper>
      );
      break;
    case "photo":
      body = (
        <Paper w={720} style={{ background: "#fff", padding: "40px 40px 30px" }}>
          {portrait ? <Portrait look={portrait} size={640} /> : <div style={{ width: 640, height: 640, background: "#9ed2ef", border: `6px solid ${INK}` }} />}
          <div style={{ fontFamily: HAND, fontSize: 54, color: "#1b3a8a", marginTop: 24, textAlign: "center" }}>{ins.text}</div>
        </Paper>
      );
      break;
    case "sign":
      body = (
        <div style={{ width: 860, background: "#2e5eaa", border: `10px solid ${INK}`, borderRadius: 30, padding: "50px 40px", textAlign: "center", color: "#fff", boxShadow: "0 30px 60px rgba(0,0,0,.4)" }}>
          <div style={{ fontFamily: SANS, fontSize: 90 }}>{ins.title}</div>
          <div style={{ fontFamily: BODY, fontWeight: 800, fontSize: 52, marginTop: 20 }}>{ins.text}</div>
        </div>
      );
      break;
    default: {
      // screen : grand écran de borne, d'ordinateur ou de télé. Rouge quand le message est un refus ou une erreur.
      const alert = /refus|erreur|error|non reconnu|alerte|interdit|denied|bloqu|échec|echec|invalide/i.test(`${ins.title} ${ins.text}`);
      const bg = alert ? "#b3122a" : "#0f2a4a";
      const fg = alert ? "#fff" : "#7fe3ff";
      const blinkOn = Math.floor(t * 2.5) % 2 === 0;
      body = (
        <div style={{ width: 960, background: "#1c1c1c", border: `12px solid ${INK}`, borderRadius: 34, padding: 26, boxShadow: "0 30px 60px rgba(0,0,0,.5)" }}>
          <div style={{ background: bg, borderRadius: 16, overflow: "hidden", fontFamily: BODY, position: "relative", minHeight: 760 }}>
            <div style={{ background: "rgba(0,0,0,.28)", padding: "20px 30px", fontSize: 40, fontWeight: 800, color: fg, display: "flex", justifyContent: "space-between" }}>
              <span>{ins.title}</span>
              <span style={{ opacity: alert && !blinkOn ? 0.2 : 1 }}>{alert ? "⚠" : "●"}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 30, padding: "60px 50px", textAlign: "center" }}>
              {portrait ? <Portrait look={portrait} size={300} /> : null}
              <div style={{ fontFamily: "Consolas, 'Courier New', monospace", fontSize: 76, fontWeight: 800, lineHeight: 1.2, color: fg, textShadow: `0 0 18px ${fg}88` }}>{typed}</div>
            </div>
            {Array.from({ length: 40 }, (_, i) => (
              <div key={i} style={{ position: "absolute", left: 0, right: 0, top: i * 22, height: 6, background: "rgba(0,0,0,.14)" }} />
            ))}
          </div>
        </div>
      );
    }
  }

  return (
    <AbsoluteFill style={{ background: GROUNDS[ins.kind] ?? GROUNDS.letter, alignItems: "center", justifyContent: "flex-start", overflow: "hidden" }}>
      <div style={{ marginTop: ins.kind === "screen" ? 230 : 200, transform: `scale(${scale}) rotate(${rot}deg)`, transformOrigin: "50% 30%" }}>{body}</div>
    </AbsoluteFill>
  );
};

const Paper = ({ w, style, children }: { w: number; style?: CSSProperties; children: ReactNode }) => (
  <div style={{ width: w, border: `6px solid ${INK}`, borderRadius: 8, boxShadow: "14px 18px 0 rgba(0,0,0,.35)", ...style }}>{children}</div>
);
