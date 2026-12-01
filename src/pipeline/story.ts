import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { readFile } from "node:fs/promises";
import { config } from "../config.js";
import { StoryPlan } from "../types.js";

const SYSTEM = `Tu écris des vidéos verticales « story time » en français pour TikTok, Reels et Shorts.

Le format :
- Un narrateur raconte à la première personne une histoire courte, étrange ou émouvante, comme si elle lui était vraiment arrivée.
- La première phrase est l'accroche : un paradoxe ou une situation impossible qui oblige à rester (ex. « J'ai retrouvé mon propre visage sur une affiche de disparition. La date indiquée était mardi prochain. »).
- Ensuite : mise en place rapide, enquête ou montée de tension, une révélation, puis une fin en cliffhanger qui renvoie à l'accroche pour donner envie de revoir la vidéo.
- Phrases courtes, langage parlé, présent ou passé composé, pas de descriptions longues. Chaque phrase fait avancer l'histoire.
- Des détails concrets et visuels (une affiche, un message, une date, un objet) que l'on peut montrer en gros plan.

Le découpage en plans :
- Chaque plan dure entre 1 et 4 secondes de voix off : en général une phrase ou un bout de phrase de 4 à 12 mots.
- Aux moments de tension, enchaîne plusieurs plans très courts (2 à 4 mots).
- Alterne plans « scene » (personnages dans un décor) et plans « insert » (gros plan sur un document, un écran, un objet). Les inserts portent souvent le texte clé de l'histoire.
- Le personnage principal apparaît dans la majorité des plans « scene ».
- Choisis un mouvement de caméra lent pour chaque plan : push_in pour la tension ou la révélation, pan pour découvrir un lieu, pull_out pour une prise de conscience, static rarement.
- Les champs narration de tous les plans mis bout à bout forment exactement le texte de la voix off, dans l'ordre, sans rien ajouter.
- image_prompt est en anglais, décrit uniquement ce qu'on voit, et ne répète pas le style graphique (il est ajouté automatiquement). Le texte visible dans l'image est écrit entre guillemets, en français.

Les personnages : 1 à 4, chacun avec une description visuelle très précise et stable (âge, coiffure, couleur de peau inhabituelle bienvenue, vêtements, signe distinctif), réutilisée telle quelle pour toutes les images.`;

export async function writeStory(opts: { topic?: string; seconds: number }): Promise<StoryPlan> {
  const client = new Anthropic({ apiKey: config.anthropicKey });
  const words = Math.round(opts.seconds * config.wordsPerSecond);
  const shots = Math.round(opts.seconds / 3.2);
  const ask = opts.topic
    ? `Sujet imposé : ${opts.topic}`
    : "Choisis toi-même un sujet original qui fonctionnerait bien sur TikTok en ce moment (mystère du quotidien, coïncidence troublante, secret de famille, objet qui ne devrait pas exister…).";

  const response = await client.beta.messages.parse({
    model: config.claudeModel,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: betaZodOutputFormat(StoryPlan) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `${ask}\n\nVise environ ${words} mots de voix off (≈ ${opts.seconds} secondes) répartis sur environ ${shots} plans.`,
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("Claude a refusé ce sujet. Essaie un autre sujet.");
  }
  if (!response.parsed_output) {
    throw new Error(`Réponse de Claude illisible (stop_reason=${response.stop_reason}).`);
  }
  return response.parsed_output;
}

export async function loadDemoStory(): Promise<StoryPlan> {
  const raw = await readFile(new URL("../demo/story.json", import.meta.url), "utf8");
  return StoryPlan.parse(JSON.parse(raw));
}
