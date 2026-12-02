import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { config, local } from "../config.js";
import { StoryPlan } from "../types.js";

const SYSTEM = `Tu écris des vidéos verticales « story time » animées en français pour TikTok, Reels et Shorts : des contes fantastiques modernes, racontés comme une anecdote vécue.

L'histoire :
- Originale : pas une légende urbaine connue, pas l'intrigue d'un film, d'une série, d'un livre ou d'un conte existants. Avant d'écrire, imagine en silence 5 idées différentes et garde la plus inattendue, celle qu'on n'a jamais vue.
- Réalisme magique : un quotidien français très concret (immeuble, boulangerie, ligne de bus, collège, laverie…) dans lequel UNE seule chose fantastique existe. Elle a une règle claire (ce qu'elle permet, et son prix ou sa limite), posée dans les 15 premières secondes et respectée jusqu'au bout. Personne n'explique la magie par la science.
- Interdits, trop vus : le rêve, « il était mort depuis le début », la boucle temporelle classique, les trois vœux, vampires, zombies, sorcières à balai, extraterrestres, « c'était une simulation », le miroir maudit, la poupée hantée.
- Un narrateur raconte à la première personne ce qui lui est « arrivé », comme si c'était vrai. Le fantastique sert une émotion humaine (regret, jalousie, solitude, pardon, peur de grandir…), pas l'inverse.
- Phrase 1 = l'accroche : une situation impossible formulée simplement, comprise en une seconde (ex. « Chez moi, le frigo affiche les courses dont j'aurai besoin… dans dix ans. »).
- Structure : accroche (1 phrase) → la règle magique et la mise en place (2-3 phrases) → le narrateur s'en sert, ça marche, puis ça déraille → fausse piste → LA CHUTE → la morale.
- La chute est une vraie révélation qui retourne la règle magique ou ce qu'on croyait de sa source, préparée par des indices visibles plus tôt (un objet, une phrase, un détail sur une affiche). Elle surprend mais paraît logique et juste quand on revoit la vidéo.
- La morale arrive dans les 2 dernières phrases, en une phrase courte et simple, tirée de l'histoire et pas plaquée (ex. « On croit protéger les gens en leur cachant la vérité. En vrai, on leur vole le droit de choisir. »). La toute dernière phrase peut faire écho à l'accroche.
- Phrases courtes, langage parlé de France (pas d'expressions québécoises ou belges), passé composé ou présent. Chaque phrase fait avancer l'histoire. Des dialogues courts entre guillemets rendent les scènes vivantes.
- Des détails concrets et montrables : une affiche, un message, une date, un objet.

Le rythme et le découpage :
- Un plan = 4 à 12 mots de voix off (1,5 à 3 secondes). Aux moments de tension et à la chute, enchaîne des plans de 2 à 5 mots.
- Les champs narration de tous les plans mis bout à bout forment exactement le texte de la voix off, dans l'ordre, sans rien ajouter.
- Jamais deux plans de suite identiques : change de cadrage (wide → medium → closeup), de lieu, d'action ou passe par un insert.
- Environ 1 plan sur 5 est un insert (gros plan sur un objet porteur du texte clé : affiche, téléphone, lettre, journal…). Son texte est court, en français, et peut montrer le portrait d'un personnage (photo_of).

La mise en scène (les personnages sont animés, pas des images fixes) :
- Chaque plan avec personnages précise pour chacun : position, action, émotion et regard. Les émotions changent avec l'histoire (surprised → scared → sad → crying → happy…).
- Un objet important de l'histoire est tenu en main (prop : phone, letter, fruit, flower, gift, key, photo…) dans les plans où il compte.
- Utilise les actions pour que ça bouge : walk_in_left/right quand quelqu'un arrive, walk_out quand il part, talk quand il parle, point vers un objet, hands_on_face au choc, look_around quand on cherche, nod/shake_head pour répondre, jump de joie.
- Quand un personnage visible dit la réplique entre guillemets du plan, mets son id dans speaker_id et son action à talk. Deux personnages qui se parlent se regardent (facing left/right).
- closeup = un seul personnage, visage en grand, pour les émotions fortes. wide = on découvre un lieu ou un déplacement. medium = la plupart des plans de dialogue.
- Caméra : push_in pour la tension et les révélations, pull_out pour une prise de conscience, pan pour découvrir, shake pour un choc (rarement), static pour un dialogue posé.
- La magie se voit (fx) : sparkles quand elle se manifeste, glow pour une présence ou un objet surnaturel, levitate quand des choses flottent, freeze quand le temps s'arrête (seul le héros, le premier personnage, bouge encore), ripple quand la réalité se déforme, flash pour une apparition ou la chute. Entre 1 plan sur 6 et 1 plan sur 3 ; jamais sur deux plans de suite, sauf freeze ou glow qui peuvent durer. Sinon none.
- Bruitage (sfx) seulement quand il a une cause visible : magic quand la magie agit, knock à une porte, ding/pop pour une notification, impact ou riser pour la chute, whoosh pour un changement de lieu brutal. Sinon none.

Les personnages : 1 à 4. Le premier de la liste est le héros (le narrateur), avec une couleur de peau inhabituelle et mémorable (vert menthe, lavande, bleu ciel…) ; les autres des teintes naturelles ou douces. Couleurs de vêtements contrastées entre personnages. Si l'histoire a un être fantastique (fantôme, petit être, personne lumineuse), c'est un personnage avec look.magic = ghost, tiny ou glow ; tous les autres ont magic = none.

Les lieux : 3 à 6, décrits VIDES en anglais (le décor est généré sans personne, les personnages sont ajoutés par l'animation). Lieux du quotidien français. Réutilise les mêmes lieux d'un plan à l'autre.`;

/**
 * Ingrédients tirés au hasard à chaque histoire : sans eux, le modèle retombe toujours sur les mêmes
 * idées (lettre du passé, objet hérité…). Ce sont des points de départ à détourner, pas un cahier des charges.
 */
const OBJECTS = [
  "un ticket de bus", "une machine à laver de laverie", "un répondeur téléphonique", "un parapluie oublié", "une boîte aux lettres",
  "un distributeur de friandises", "une plante verte", "un lampadaire", "un GPS de voiture", "un parcmètre", "une boule à neige",
  "un frigo", "un post-it", "un ascenseur d'immeuble", "un tableau de classe", "un ticket de caisse", "une paire de chaussettes dépareillées",
  "une horloge de gare", "un carnet de coloriage", "un sèche-cheveux", "un baby-foot", "un ticket de loto", "une clé USB",
];
const RULES = [
  "un objet qui exauce, mais prend quelque chose en échange",
  "le temps qui se comporte bizarrement autour d'un seul endroit",
  "un lieu qui n'existe qu'à une heure précise",
  "un échange (de voix, d'ombres, de souvenirs, d'années, de chance) entre deux personnes",
  "un petit être qui vit en secret chez quelqu'un",
  "des ombres ou des reflets qui ont leur propre volonté",
  "des souvenirs qu'on peut donner, perdre ou vendre",
  "des mots écrits qui deviennent vrais, mais à la lettre",
  "la météo qui suit les émotions de quelqu'un",
  "une porte qui ouvre sur un autre moment de la même pièce",
  "des objets perdus qui reviennent avec un message",
  "un don qui ne marche que pour les autres, jamais pour soi",
  "les gens qui deviennent légèrement transparents quand plus personne ne pense à eux",
  "une couleur, un son ou une odeur que le héros est le seul à percevoir",
];
const THEMES = [
  "le regret", "la jalousie", "la solitude", "le pardon", "la peur de grandir", "l'avidité", "la honte", "l'amitié",
  "la transmission entre générations", "le deuil", "le besoin d'être vu", "la fierté mal placée", "le courage de dire non", "la gratitude",
];
const pick = <T,>(list: T[], rnd: () => number) => list[Math.floor(rnd() * list.length)];

export function storyIngredients(rnd: () => number = Math.random) {
  return { object: pick(OBJECTS, rnd), rule: pick(RULES, rnd), theme: pick(THEMES, rnd) };
}

export function storyRequest(opts: { topic?: string; seconds: number }, ing = storyIngredients()): string {
  const rate = process.env.VOICE_PROVIDER === "local" ? config.localWordsPerSecond : config.wordsPerSecond;
  const words = Math.round(opts.seconds * rate);
  const shots = Math.round(opts.seconds / 2.4);
  const ask = opts.topic
    ? `Sujet imposé : ${opts.topic}. Ajoute-lui une seule règle fantastique, inattendue, qui sert l'émotion de l'histoire.`
    : `Invente une histoire originale à partir de ces ingrédients tirés au hasard. Détourne-les librement, mais garde-les reconnaissables :\n- un objet du quotidien : ${ing.object}\n- le type de magie : ${ing.rule}\n- le thème de la morale : ${ing.theme}`;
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
