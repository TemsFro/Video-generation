import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { config, readProviders } from "./config.js";
import { StoryPlan, type WordTiming } from "./types.js";
import { loadDemoStory, writeStory } from "./pipeline/story.js";
import { existingBackgrounds, generateBackgrounds } from "./pipeline/images.js";
import { estimateTimings, narrationText, synthesizeVoice, voiceLines } from "./pipeline/voice.js";
import { generateMusic, heygenMusic, pickMusic } from "./pipeline/music.js";
import { prepareSfx, sfxCredits } from "./pipeline/sfx.js";
import { buildTimeline } from "./pipeline/timeline.js";
import { renderVideo } from "./pipeline/render.js";

const HELP = `Usage : npm run generate -- [options]

  --topic "..."     Sujet de l'histoire (sinon le modèle en choisit un)
  --seconds 90      Durée visée de la voix off (défaut 90, la vidéo de référence fait ~180)
  --demo            Tout en mode démo, sans aucune clé API (histoire d'exemple, images de remplacement, pas de voix)
  --resume <dossier> Reprend un run existant : réutilise plan.json et les fichiers déjà générés
  --no-render       S'arrête avant le rendu vidéo (utile pour relire plan.json)

Le fournisseur de chaque étape se choisit dans .env :
  STORY_PROVIDER  claude-api | claude-code | ollama | demo
  IMAGE_PROVIDER  gemini | comfyui | demo
  VOICE_PROVIDER  elevenlabs | local | demo
  MUSIC_PROVIDER  library | acestep | heygen | none
`;

/** « auto » = l'API payante si sa clé est là, sinon démo. Vérifie aussi qu'un choix explicite a sa configuration. */
function resolveProviders(demo: boolean) {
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

const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

async function main() {
  const { values } = parseArgs({
    options: {
      topic: { type: "string" },
      seconds: { type: "string", default: "90" },
      demo: { type: "boolean", default: false },
      resume: { type: "string" },
      "no-render": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) return console.log(HELP);

  const p = resolveProviders(values.demo);
  console.log(`Étapes : histoire=${p.story} · images=${p.images} · voix=${p.voice} · musique=${p.music}`);

  // 1. Histoire, script et découpage en plans
  let dir: string;
  let plan: StoryPlan;
  if (values.resume) {
    dir = path.resolve(values.resume);
    plan = StoryPlan.parse(JSON.parse(await readFile(path.join(dir, "plan.json"), "utf8")));
    console.log(`Reprise de ${dir}`);
  } else {
    console.log("1/5 Histoire et découpage…");
    plan =
      p.story === "demo" ? await loadDemoStory() : await writeStory(p.story, { topic: values.topic, seconds: Number(values.seconds) });
    const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13);
    dir = path.resolve("output", `${stamp}-${slug(plan.title)}`);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "plan.json"), JSON.stringify(plan, null, 2));
    await writeFile(path.join(dir, "caption.txt"), plan.caption + "\n");
  }
  console.log(`  « ${plan.title} » : ${plan.shots.length} plans, ${plan.characters.length} personnage(s), ${plan.locations.length} lieu(x)`);
  console.log(`  chute : ${plan.twist}`);
  console.log(`  morale : ${plan.moral}`);

  // 2. Décors : une image vide par lieu (les personnages sont des rigs animés, ajoutés au rendu)
  console.log("2/5 Décors…");
  const backgrounds = p.images !== "demo" ? await generateBackgrounds(p.images, plan, dir) : existingBackgrounds(plan, dir);
  if (p.images === "demo") console.log(`  décors vectoriels de secours${backgrounds.size ? ` (+${backgrounds.size} image(s) déjà là)` : ""}`);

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
  const credits = await sfxCredits(Object.keys(sfxFiles));
  if (credits.length) await writeFile(path.join(dir, "credits.txt"), `Bruitages (CC0, crédit facultatif) :\n${credits.join("\n")}\n`);
  const props = buildTimeline({ plan, words, backgrounds, ...config.video, voice, music, sfxFiles });
  await writeFile(path.join(dir, "props.json"), JSON.stringify(props, null, 2));
  if (values["no-render"]) return console.log(`Plan prêt dans ${dir}`);

  // 5. Rendu Remotion
  console.log(`5/5 Rendu (${(props.durationInFrames / props.fps).toFixed(1)} s)…`);
  const out = path.join(dir, "video.mp4");
  await renderVideo(props, dir, out);
  console.log(`Vidéo prête : ${out}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
