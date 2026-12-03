import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { config, local } from "../config.js";
import { StoryPlan } from "../types.js";
import { FORMAT_SPECS, type Format } from "../formats.js";

/** Mise en scène commune à tous les formats : les personnages sont des rigs animés, pas des images fixes. */
const STAGING = `Le rythme et le découpage :
- Un plan = 4 à 12 mots de voix off (1,5 à 3 secondes). Aux moments de tension et à la chute, enchaîne des plans de 2 à 5 mots.
- Les champs narration de tous les plans mis bout à bout forment exactement le texte de la voix off, dans l'ordre, sans rien ajouter.
- Phrases courtes, langage parlé de France (pas d'expressions québécoises ou belges). Des dialogues courts entre guillemets rendent les scènes vivantes.
- Jamais deux plans de suite identiques : change de cadrage (wide → medium → closeup), de lieu, d'action ou passe par un insert.
- Environ 1 plan sur 5 est un insert (gros plan sur un objet porteur du texte clé : affiche, téléphone, lettre, journal, écran…). Son texte est court, en français, et peut montrer le portrait d'un personnage (photo_of).

La mise en scène :
- Chaque plan avec personnages précise pour chacun : position, action, émotion et regard. Les émotions changent avec l'histoire.
- Un objet important est tenu en main (prop) dans les plans où il compte.
- Utilise les actions pour que ça bouge : walk_in_left/right quand quelqu'un arrive, walk_out quand il part, talk quand il parle, point vers un objet, hands_on_face au choc, look_around quand on cherche, nod/shake_head pour répondre, jump de joie.
- Quand un personnage dit la réplique entre guillemets du plan, mets son id dans speaker_id, même s'il est hors champ ou si le plan est un insert (c'est sa voix qui dit la réplique ; sa bouche ne bouge que s'il est visible). S'il est visible, son action est talk. Deux personnages qui se parlent se regardent (facing left/right).
- closeup = un seul personnage, visage en grand, pour les émotions fortes et les punchlines. wide = on découvre un lieu ou un déplacement. medium = la plupart des dialogues.
- Caméra : push_in pour la tension et les révélations, pull_out pour une prise de conscience, pan pour découvrir, shake pour un choc (rarement), static pour un dialogue posé.
- fx (effets) : surtout pour la magie (sparkles, glow, levitate, freeze, ripple, flash). Dans les formats réalistes, très rarement : flash pour une révélation, freeze pour un moment suspendu, ripple pour un souvenir. Sinon none.
- Bruitage (sfx) seulement quand il a une cause visible : beep pour un lecteur de code-barres ou une machine, knock à une porte, ding/pop pour une notification, impact ou riser pour la chute, whoosh pour un changement de lieu brutal, magic pour la magie, scratch (disque rayé) quand la musique se coupe. Sinon none.
- Musique (music) : stop coupe la musique net au début du plan, pour un blanc comique avant ou après une punchline, ou une révélation ; mets alors sfx scratch sur ce plan. La musique reprend au premier plan suivant en play. 0 à 2 coupures par vidéo.
- keywords : 5 à 12 mots exacts de la narration (chiffres, mots de la punchline, mots forts) affichés en jaune dans les sous-titres.

Les personnages : 1 à 4. Le premier de la liste est le personnage principal : sa voix (champ voice) lit toute la narration, donc choisis-la pour coller au narrateur (pour un narrateur externe, la voix qui raconte le mieux l'histoire). Il a une couleur de peau inhabituelle et mémorable (vert menthe, lavande, bleu ciel…) ; les autres des teintes naturelles ou douces. Couleurs de vêtements contrastées entre personnages. Chaque personnage a une voix cohérente avec son âge et son genre. look.magic = none sauf pour un être fantastique. Une machine qui parle (borne, caisse automatique, robot, assistant vocal, distributeur) est un personnage avec look.body = machine : un boîtier avec un écran et un visage en pixels qui cligne, parle et bugue quand il est en colère ou surpris ; ses émotions passent par ce visage. Les humains ont body = human. Le talkie-walkie est le prop radio.

Les lieux : 3 à 6, décrits VIDES en anglais (le décor est généré sans personne, les personnages sont ajoutés par l'animation). Réutilise les mêmes lieux d'un plan à l'autre.`;

/** L'accroche : ce qui décide si le spectateur reste ou fait défiler, dans la première seconde. */
const HOOK = `L'accroche (le plus important : sur TikTok, tout se joue dans la première seconde) :
- La vidéo s'ouvre DIRECTEMENT sur l'accroche : c'est la première phrase de la narration, mot pour mot identique au champ hook. Aucune présentation avant (pas de « Léo passe un entretien », pas de « Laisse-moi te raconter », pas de « Salut »).
- 4 à 14 mots, au présent, une seule idée. Elle pose une règle étrange, un mystère, un paradoxe ou un fait impossible, et crée une question qu'on a besoin de voir résolue.
- Modèles qui marchent : « Chaque nuit, un enfant disparaît. » · « Au-dessus de chaque maison, une ampoule s'éteint quand quelqu'un ment. » · « Cet homme a eu le hoquet pendant 68 ans. » · « Il a voulu se faire rembourser un trognon de pomme. » · « Dans ma rue, personne n'a le droit d'ouvrir sa fenêtre le mardi. »
- Concrète et visuelle, compréhensible sans contexte, sans mot vague (« quelque chose », « un truc bizarre »). Pas de question rhétorique molle (« Tu savais que… ? ») : une affirmation qui intrigue.
- Écris en silence 5 accroches différentes et garde la plus forte.
- Le premier plan montre l'accroche : closeup ou insert, caméra push_in, avec un bruitage si ça sert.`;

export function systemPrompt(format: Format): string {
  const spec = FORMAT_SPECS[format];
  return `Tu écris des vidéos verticales animées en français pour le compte TikTok d'un conteur qui varie les formats (blagues, histoires vraies, anecdotes, histoires inventées, contes). Format de cette vidéo : ${spec.label}.

${HOOK}

L'histoire :
${spec.rules}

${STAGING}`;
}

export type StoryOptions = {
  format: Format;
  seconds: number;
  /** Consigne libre : une idée, une blague à adapter, un sujet, un lien vers un article… */
  brief?: string;
  /** Titres des vidéos récentes, pour ne pas refaire la même chose. */
  avoid?: string[];
  /** Correction demandée après un plan refusé (ex. accroche manquante). */
  fix?: string;
};

export function storyRequest(opts: StoryOptions, rnd: () => number = Math.random): string {
  const spec = FORMAT_SPECS[opts.format];
  const rate = process.env.VOICE_PROVIDER === "local" ? config.localWordsPerSecond : config.wordsPerSecond;
  const words = Math.round(opts.seconds * rate);
  const shots = Math.max(8, Math.round(opts.seconds / 2.4));
  const ask = opts.brief?.trim()
    ? `Consigne de l'auteur du compte (à respecter, en l'adaptant au format) :\n${opts.brief.trim()}`
    : `Aucune consigne : choisis toi-même un sujet original. Ingrédients tirés au hasard, à détourner librement : ${spec.ingredients(rnd)}`;
  const avoid = opts.avoid?.length ? `\n\nDéjà publié récemment, ne refais pas le même sujet ni la même chute :\n- ${opts.avoid.slice(0, 30).join("\n- ")}` : "";
  return `${ask}${avoid}\n\nLongueur : entre ${Math.round(words * 0.9)} et ${words} mots de voix off au total (≈ ${opts.seconds} secondes), répartis sur environ ${shots} plans. Compte les mots : une vidéo trop longue perd le public.`;
}

const normText = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Vérifie l'accroche : la vidéo doit s'ouvrir sur elle, mot pour mot, et elle doit être courte.
 * Renvoie la raison du refus, ou null si tout va bien.
 */
export function hookProblem(plan: Pick<StoryPlan, "hook" | "shots">): string | null {
  const hook = normText(plan.hook);
  const words = hook.split(" ").filter(Boolean).length;
  if (words < 3) return `l'accroche (champ hook) est vide ou trop courte : « ${plan.hook} ».`;
  if (words > 16) return `l'accroche fait ${words} mots ; elle doit en faire 14 au maximum : « ${plan.hook} ».`;
  const opening = normText(plan.shots.map((s) => s.narration).join(" "));
  if (!opening.startsWith(hook)) {
    return `la narration ne commence pas par l'accroche. Elle doit s'ouvrir mot pour mot sur le champ hook (« ${plan.hook} »), sans aucune phrase avant.`;
  }
  return null;
}

/** Faut-il donner l'accès au web à Claude : format à faits réels, ou consigne qui contient un lien. */
export const needsWeb = (opts: StoryOptions) => FORMAT_SPECS[opts.format].research || /https?:\/\//.test(opts.brief ?? "");

/** Schéma JSON du plan, pour les fournisseurs qui acceptent une sortie structurée (Claude Code, Ollama). */
export const storyJsonSchema = () => {
  // Claude Code refuse la clé $schema (draft 2020-12) que zod ajoute : on la retire.
  const { $schema: _, ...schema } = z.toJSONSchema(StoryPlan) as Record<string, unknown>;
  return schema;
};

export type StoryProvider = "claude-api" | "claude-code" | "ollama";

export async function writeStory(provider: StoryProvider, opts: StoryOptions): Promise<StoryPlan> {
  if (needsWeb(opts) && provider !== "claude-code") {
    throw new Error(`Le format « ${FORMAT_SPECS[opts.format].label} » cherche des faits réels sur le web : il faut STORY_PROVIDER=claude-code.`);
  }
  const write = (o: StoryOptions) =>
    provider === "claude-api" ? writeStoryWithApi(o) : provider === "claude-code" ? writeStoryWithClaudeCode(o) : writeStoryWithOllama(o);
  let plan = await write(opts);
  // L'accroche décide de tout : un plan qui ne s'ouvre pas sur elle est redemandé une fois.
  const problem = hookProblem(plan);
  if (problem) {
    console.log(`  accroche refusée (${problem}) : nouvelle demande…`);
    plan = await write({ ...opts, fix: problem });
    const again = hookProblem(plan);
    if (again) console.log(`  accroche toujours imparfaite (${again}), plan gardé quand même`);
  }
  if (FORMAT_SPECS[opts.format].research && plan.sources.length === 0) {
    throw new Error("Histoire présentée comme vraie mais sans aucune source : plan refusé, relance la génération.");
  }
  return { ...plan, format: opts.format };
}

async function writeStoryWithApi(opts: StoryOptions): Promise<StoryPlan> {
  const client = new Anthropic({ apiKey: config.anthropicKey });
  const response = await client.beta.messages.parse({
    model: config.claudeModel,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: betaZodOutputFormat(StoryPlan) },
    system: systemPrompt(opts.format),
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
async function writeStoryWithClaudeCode(opts: StoryOptions): Promise<StoryPlan> {
  const web = needsWeb(opts);
  const args = [
    "-p",
    "--output-format", "json",
    "--json-schema", JSON.stringify(storyJsonSchema()),
    "--system-prompt", systemPrompt(opts.format),
    "--model", local.claudeCodeModel,
    // Recherche web seulement quand le format l'exige ; aucun autre outil (ni fichiers ni commandes).
    "--tools", web ? "WebSearch,WebFetch" : "",
    ...(web ? ["--allowedTools", "WebSearch,WebFetch"] : []),
    "--no-session-persistence",
  ];
  // Sans ANTHROPIC_API_KEY, Claude Code utilise la connexion de l'abonnement (claude /login) au lieu de l'API facturée.
  const childEnv = { ...process.env };
  delete childEnv.ANTHROPIC_API_KEY;
  const prompt = `${storyRequest(opts)}${web ? "\n\nFais d'abord tes recherches, puis réponds avec l'objet JSON du plan (sources remplies)." : ""}\n\nRéponds uniquement avec l'objet JSON du plan.`;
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
async function writeStoryWithOllama(opts: StoryOptions): Promise<StoryPlan> {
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
          { role: "system", content: systemPrompt(opts.format) },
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
