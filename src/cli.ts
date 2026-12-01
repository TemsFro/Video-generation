import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { config } from "./config.js";
import { StoryPlan, type WordTiming } from "./types.js";
import { loadDemoStory, writeStory } from "./pipeline/story.js";
import { generateCharacterSheets, generateShotImages, shotImageName } from "./pipeline/images.js";
import { estimateTimings, narrationText, synthesizeVoice } from "./pipeline/voice.js";
import { pickMusic } from "./pipeline/music.js";
import { buildTimeline } from "./pipeline/timeline.js";
import { renderVideo } from "./pipeline/render.js";

const HELP = `Usage : npm run generate -- [options]

  --topic "..."     Sujet de l'histoire (sinon Claude en choisit un)
  --seconds 90      Durée visée de la voix off (défaut 90, la vidéo de référence fait ~180)
  --demo            Tout en mode démo, sans aucune clé API (histoire d'exemple, images de remplacement, pas de voix)
  --resume <dossier> Reprend un run existant : réutilise plan.json et les fichiers déjà générés
  --no-render       S'arrête avant le rendu vidéo (utile pour relire plan.json)
`;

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

  const demo = values.demo;
  const useClaude = !demo && !!config.anthropicKey;
  const useImages = !demo && !!config.geminiKey;
  const useVoice = !demo && !!config.elevenKey && !!config.elevenVoice;
  console.log(
    `Étapes : histoire=${useClaude ? "Claude" : "démo"} · images=${useImages ? "Nano Banana" : "démo"} · voix=${useVoice ? "ElevenLabs" : "démo (muette)"}`,
  );

  // 1. Histoire, script et découpage en plans
  let dir: string;
  let plan: StoryPlan;
  if (values.resume) {
    dir = path.resolve(values.resume);
    plan = StoryPlan.parse(JSON.parse(await readFile(path.join(dir, "plan.json"), "utf8")));
    console.log(`Reprise de ${dir}`);
  } else {
    console.log("1/5 Histoire et découpage…");
    plan = useClaude ? await writeStory({ topic: values.topic, seconds: Number(values.seconds) }) : await loadDemoStory();
    const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13);
    dir = path.resolve("output", `${stamp}-${slug(plan.title)}`);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "plan.json"), JSON.stringify(plan, null, 2));
    await writeFile(path.join(dir, "caption.txt"), plan.caption + "\n");
  }
  console.log(`  « ${plan.title} » : ${plan.shots.length} plans, ${plan.characters.length} personnage(s)`);

  // 2. Images (fiches personnages puis un visuel par plan)
  console.log("2/5 Images…");
  let images: (string | null)[] = plan.shots.map(() => null);
  if (useImages) {
    await generateCharacterSheets(plan, dir);
    await generateShotImages(plan, dir);
    images = plan.shots.map((_, i) => shotImageName(i));
  } else {
    images = plan.shots.map((_, i) => (existsSync(path.join(dir, shotImageName(i))) ? shotImageName(i) : null));
  }

  // 3. Voix off + timings mot par mot
  console.log("3/5 Voix…");
  const text = narrationText(plan.shots.map((s) => s.narration));
  const wordsFile = path.join(dir, "words.json");
  let words: WordTiming[];
  let voice: string | null = null;
  if (existsSync(wordsFile) && existsSync(path.join(dir, "voice.mp3"))) {
    words = JSON.parse(await readFile(wordsFile, "utf8"));
    voice = "voice.mp3";
  } else if (useVoice) {
    words = await synthesizeVoice(text, dir);
    voice = "voice.mp3";
    await writeFile(wordsFile, JSON.stringify(words, null, 1));
  } else {
    words = estimateTimings(text);
  }

  // 4. Musique de fond
  console.log("4/5 Musique…");
  const music = await pickMusic(plan.music_mood, dir);
  if (!music) console.log("  aucune musique dans assets/music/ : vidéo sans musique de fond");

  const props = buildTimeline({ plan, words, images, ...config.video, voice, music });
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
