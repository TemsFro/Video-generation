import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { config, local } from "../config.js";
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

export function storyRequest(opts: { topic?: string; seconds: number }): string {
  const words = Math.round(opts.seconds * config.wordsPerSecond);
  const shots = Math.round(opts.seconds / 3.2);
  const ask = opts.topic
    ? `Sujet imposé : ${opts.topic}`
    : "Choisis toi-même un sujet original qui fonctionnerait bien sur TikTok en ce moment (mystère du quotidien, coïncidence troublante, secret de famille, objet qui ne devrait pas exister…).";
  return `${ask}\n\nVise environ ${words} mots de voix off (≈ ${opts.seconds} secondes) répartis sur environ ${shots} plans.`;
}

/** Schéma JSON du plan, pour les fournisseurs qui acceptent une sortie structurée (Claude Code, Ollama). */
export const storyJsonSchema = () => {
  // Claude Code refuse la clé $schema (draft 2020-12) que zod ajoute : on la retire.
  const { $schema: _, ...schema } = z.toJSONSchema(StoryPlan) as Record<string, unknown>;
  return schema;
};

export type StoryProvider = "claude-api" | "claude-code" | "ollama";

export async function writeStory(provider: StoryProvider, opts: { topic?: string; seconds: number }): Promise<StoryPlan> {
  switch (provider) {
    case "claude-api":
      return writeStoryWithApi(opts);
    case "claude-code":
      return writeStoryWithClaudeCode(opts);
    case "ollama":
      return writeStoryWithOllama(opts);
  }
}

async function writeStoryWithApi(opts: { topic?: string; seconds: number }): Promise<StoryPlan> {
  const client = new Anthropic({ apiKey: config.anthropicKey });
  const response = await client.beta.messages.parse({
    model: config.claudeModel,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: betaZodOutputFormat(StoryPlan) },
    system: SYSTEM,
    messages: [{ role: "user", content: storyRequest(opts) }],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("Claude a refusé ce sujet. Essaie un autre sujet.");
  }
  if (!response.parsed_output) {
    throw new Error(`Réponse de Claude illisible (stop_reason=${response.stop_reason}).`);
  }
  return response.parsed_output;
}

/** Extrait le premier objet JSON d'un texte (le modèle peut l'entourer de ```json ou de phrases). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("aucun objet JSON trouvé dans la réponse");
  return JSON.parse(body.slice(start, end + 1));
}

function parsePlan(raw: unknown, source: string): StoryPlan {
  const result = StoryPlan.safeParse(raw);
  if (!result.success) {
    throw new Error(`Plan renvoyé par ${source} invalide : ${z.prettifyError(result.error).slice(0, 600)}`);
  }
  return result.data;
}

/**
 * Claude via Claude Code en mode non interactif (`claude -p`).
 * L'usage est décompté de l'abonnement Claude Pro/Max avec lequel Claude Code est connecté, pas de crédits API.
 */
async function writeStoryWithClaudeCode(opts: { topic?: string; seconds: number }): Promise<StoryPlan> {
  const args = [
    "-p",
    "--output-format", "json",
    "--json-schema", JSON.stringify(storyJsonSchema()),
    "--system-prompt", SYSTEM,
    "--model", local.claudeCodeModel,
    "--tools", "",
    "--no-session-persistence",
  ];
  // Sans ANTHROPIC_API_KEY, Claude Code utilise la connexion de l'abonnement (claude /login) au lieu de l'API facturée.
  const childEnv = { ...process.env };
  delete childEnv.ANTHROPIC_API_KEY;
  const prompt = `${storyRequest(opts)}\n\nRéponds uniquement avec l'objet JSON du plan.`;
  const stdout = await run(local.claudeBin, args, prompt, childEnv);

  let envelope: any;
  try {
    envelope = JSON.parse(stdout);
  } catch {
    throw new Error(`Sortie de Claude Code illisible : ${stdout.slice(0, 300)}`);
  }
  if (envelope.is_error) throw new Error(`Claude Code a échoué : ${String(envelope.result ?? "").slice(0, 300)}`);
  const raw = envelope.structured_output ?? extractJson(String(envelope.result ?? ""));
  return parsePlan(raw, "Claude Code");
}

function run(cmd: string, args: string[], input: string, env: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) =>
      reject(new Error(`Impossible de lancer « ${cmd} » (${e.message}). Installe Claude Code et connecte-toi avec « claude », ou règle CLAUDE_CODE_BIN.`)),
    );
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} a quitté avec le code ${code} : ${(err || out).slice(0, 400)}`))));
    child.stdin.end(input);
  });
}

/** LLM local via Ollama, avec sortie structurée contrainte par le schéma du plan. */
async function writeStoryWithOllama(opts: { topic?: string; seconds: number }): Promise<StoryPlan> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetch(`${local.ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: local.ollamaModel,
        stream: false,
        format: storyJsonSchema(),
        think: false,
        keep_alive: 0, // libère la VRAM tout de suite pour les images
        options: { temperature: 0.8, num_ctx: 16384 },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `${storyRequest(opts)}\n\nRéponds uniquement avec l'objet JSON du plan.` },
        ],
      }),
    }).catch((e) => {
      throw new Error(`Ollama injoignable sur ${local.ollamaUrl} (${e.message}). Lance « ollama serve » et « ollama pull ${local.ollamaModel} ».`);
    });
    if (!res.ok) throw new Error(`Ollama ${res.status} : ${(await res.text()).slice(0, 300)}`);
    const json: any = await res.json();
    try {
      return parsePlan(extractJson(json.message?.content ?? ""), "Ollama");
    } catch (e) {
      lastError = e;
      console.log(`  plan invalide (essai ${attempt}/2), nouvel essai…`);
    }
  }
  throw lastError;
}

export async function loadDemoStory(): Promise<StoryPlan> {
  const raw = await readFile(new URL("../demo/story.json", import.meta.url), "utf8");
  return StoryPlan.parse(JSON.parse(raw));
}
