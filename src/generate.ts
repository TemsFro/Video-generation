import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { config, readProviders } from "./config.js";
import { FORMAT_SPECS, type Format, type Style } from "./formats.js";
import { StoryPlan, type WordTiming } from "./types.js";
import { loadDemoStory, writeStory } from "./pipeline/story.js";
import { existingBackgrounds, generateBackgrounds } from "./pipeline/images.js";
import { castVoices, estimateTimings, narrationText, synthesizeVoice, voiceLines } from "./pipeline/voice.js";
import { generateMusic, heygenMusic, pickMusic } from "./pipeline/music.js";
import { prepareSfx, sfxCredits } from "./pipeline/sfx.js";
import { buildTimeline } from "./pipeline/timeline.js";
import { renderVideo } from "./pipeline/render.js";

export type GenerateOptions = {
  format: Format;
  /** Style visuel ; par défaut celui du format. */
  style?: Style;
  /** Consigne libre (idée, blague, sujet, lien). */
  brief?: string;
  /** Durée de voix off visée ; par défaut celle du format. */
  seconds?: number;
  demo?: boolean;
  /** Dossier d'un run existant à reprendre. */
  resume?: string;
  noRender?: boolean;
  /** Dossier parent des runs (défaut output/). */
  outRoot?: string;
  /** Titres récents à ne pas refaire. */
  avoid?: string[];
};

export type GenerateResult = { dir: string; plan: StoryPlan; video: string | null };

/** « auto » = l'API payante si sa clé est là, sinon démo. Vérifie aussi qu'un choix explicite a sa configuration. */
export function resolveProviders(demo: boolean) {
  if (demo) return { story: "demo", images: "demo", voice: "demo", music: "library" } as const;
  const providers = readProviders();
  const need = (ok: boolean, what: string) => {
    if (!ok) throw new Error(`${what} manquant dans .env`);
  };
  const story = providers.story === "auto" ? (config.anthropicKey ? "claude-api" : "demo") : providers.story;
  if (story === "claude-api") need(!!config.anthropicKey, "ANTHROPIC_API_KEY");
  const images = providers.images === "auto" ? (config.geminiKey ? "gemini" : "demo") : providers.images;
  if (images === "gemini") need(!!config.geminiKey, "GEMINI_API_KEY");
  const voice = providers.voice === "auto" ? (config.elevenKey && config.elevenVoice ? "elevenlabs" : "demo") : providers.voice;
  if (voice === "elevenlabs") need(!!config.elevenKey && !!config.elevenVoice, "ELEVENLABS_API_KEY ou ELEVENLABS_VOICE_ID");
  const music = providers.music === "auto" ? "library" : providers.music;
  return { story, images, voice, music } as const;
}

export const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** Fabrique une vidéo de bout en bout (ou reprend un run) et renvoie son dossier et son plan. */
export async function generate(opts: GenerateOptions): Promise<GenerateResult> {
  const p = resolveProviders(!!opts.demo);
  const spec = FORMAT_SPECS[opts.format];
  console.log(`Étapes : histoire=${p.story} · images=${p.images} · voix=${p.voice} · musique=${p.music}`);

  // 1. Histoire, script et découpage en plans
  let dir: string;
  let plan: StoryPlan;
  if (opts.resume) {
    dir = path.resolve(opts.resume);
    plan = StoryPlan.parse(JSON.parse(await readFile(path.join(dir, "plan.json"), "utf8")));
    console.log(`Reprise de ${dir}`);
  } else {
    const seconds = opts.seconds ?? spec.seconds;
    console.log(`1/5 Histoire (${spec.label}, ~${seconds} s)…`);
    plan =
      p.story === "demo"
        ? await loadDemoStory()
        : await writeStory(p.story, { format: opts.format, seconds, brief: opts.brief, avoid: opts.avoid });
    plan = { ...plan, format: opts.format, style: opts.style ?? spec.style };
    const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13);
    dir = path.resolve(opts.outRoot ?? "output", `${stamp}-${slug(plan.title)}`);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "plan.json"), JSON.stringify(plan, null, 2));
    await writeFile(path.join(dir, "caption.txt"), plan.caption + "\n");
  }
  if (opts.style && plan.style !== opts.style) plan = { ...plan, style: opts.style };
  console.log(`  « ${plan.title} » : ${plan.shots.length} plans, ${plan.characters.length} personnage(s), ${plan.locations.length} lieu(x), style ${plan.style || "cartoon"}`);
  console.log(`  chute : ${plan.twist}`);
  if (plan.sources.length) console.log(`  sources : ${plan.sources.map((s) => s.url).join(" · ")}`);

  // 2. Décors : une image vide par lieu (les personnages sont des rigs animés, ajoutés au rendu)
  console.log("2/5 Décors…");
  const backgrounds = p.images !== "demo" ? await generateBackgrounds(p.images, plan, dir) : existingBackgrounds(plan, dir);
  if (p.images === "demo") console.log(`  décors vectoriels${backgrounds.size ? ` (+${backgrounds.size} image(s) déjà là)` : ""}`);

  // 3. Voix off + timings mot par mot
  console.log("3/5 Voix…");
  const text = narrationText(plan.shots.map((s) => s.narration));
  const wordsFile = path.join(dir, "words.json");
  let words: WordTiming[];
  let voice: string | null = null;
  const existingVoice = ["voice.mp3", "voice.wav"].find((f) => existsSync(path.join(dir, f)));
  if (existsSync(wordsFile) && existingVoice) {
    words = JSON.parse(await readFile(wordsFile, "utf8"));
    voice = existingVoice;
  } else if (p.voice !== "demo") {
    const result = await synthesizeVoice(p.voice, text, dir, voiceLines(plan));
    words = result.words;
    voice = result.file;
    await writeFile(wordsFile, JSON.stringify(words, null, 1));
  } else {
    words = estimateTimings(text);
  }

  // 4. Musique de fond
  console.log("4/5 Musique…");
  const existingMusic = (await readdir(dir)).find((f) => /^music\.(mp3|wav|m4a|ogg|flac)$/i.test(f));
  let music: string | null = null;
  if (p.music === "none") {
    music = null;
  } else if (existingMusic) {
    music = existingMusic;
  } else if (p.music === "heygen") {
    music = await heygenMusic(plan.music_mood, dir);
  } else if (p.music === "acestep") {
    music = await generateMusic(plan.music_mood, (words[words.length - 1]?.end ?? 60) + 2, dir);
  } else {
    music = await pickMusic(plan.music_mood, dir);
    if (!music) console.log("  aucune musique dans assets/music/ : vidéo sans musique de fond");
  }

  const sfxFiles = await prepareSfx(plan, dir);
  await writeFile(path.join(dir, "credits.txt"), await creditsText(plan, Object.keys(sfxFiles), p.voice === "local"));
  const props = buildTimeline({ plan, words, backgrounds, ...config.video, voice, music, sfxFiles, style: plan.style === "cutout" ? "cutout" : "cartoon" });
  await writeFile(path.join(dir, "props.json"), JSON.stringify(props, null, 2));
  if (opts.noRender) {
    console.log(`Plan prêt dans ${dir}`);
    return { dir, plan, video: null };
  }

  // 5. Rendu Remotion
  console.log(`5/5 Rendu (${(props.durationInFrames / props.fps).toFixed(1)} s)…`);
  const out = path.join(dir, "video.mp4");
  await renderVideo(props, dir, out);
  console.log(`Vidéo prête : ${out}`);
  return { dir, plan, video: out };
}

/** Crédits du run : sources des faits réels, voix de référence, bruitages. */
async function creditsText(plan: StoryPlan, sfxNames: string[], localVoice: boolean): Promise<string> {
  let out = "";
  if (plan.sources.length) out += `Sources :\n${plan.sources.map((s) => `- ${s.title} — ${s.url}`).join("\n")}\n\n`;
  if (localVoice) {
    const manifest = JSON.parse(await readFile(path.resolve("assets/voices/manifest.json"), "utf8").catch(() => "{}"));
    const used = [...new Set(castVoices(plan).values())].filter((v) => manifest[v]);
    if (used.length) {
      out += `Voix (Chatterbox, références LibriVox) :\n${used.map((v) => `- ${v} : voix inspirée de ${manifest[v].reader}, ${manifest[v].book}, ${manifest[v].license} — ${manifest[v].source}`).join("\n")}\n\n`;
    }
  }
  const sfx = await sfxCredits(sfxNames);
  if (sfx.length) out += `Bruitages (CC0, crédit facultatif) :\n${sfx.join("\n")}\n`;
  return out;
}
