import { z } from "zod";

/** Mouvements de caméra sur le décor (les personnages suivent avec un léger effet de profondeur). */
export const CameraMove = z.enum(["push_in", "pull_out", "pan_left", "pan_right", "static", "shake"]);
export type CameraMove = z.infer<typeof CameraMove>;

/** Cadrage du plan : distance de la caméra aux personnages. */
export const Framing = z.enum(["wide", "medium", "closeup"]);
export type Framing = z.infer<typeof Framing>;

export const Emotion = z.enum(["neutral", "happy", "sad", "scared", "surprised", "angry", "crying", "tired", "suspicious"]);
export type Emotion = z.infer<typeof Emotion>;

export const Action = z.enum([
  "idle",
  "talk",
  "walk_in_left",
  "walk_in_right",
  "walk_out_left",
  "walk_out_right",
  "point",
  "wave",
  "hands_on_face",
  "shrug",
  "jump",
  "look_around",
  "nod",
  "shake_head",
]);
export type Action = z.infer<typeof Action>;

export const Position = z.enum(["far_left", "left", "center", "right", "far_right"]);
export type Position = z.infer<typeof Position>;

/** Apparence d'un personnage, dessinée par le rig vectoriel : la même dans tous les plans. */
export const Look = z.object({
  age: z.enum(["child", "teen", "adult", "elder"]),
  skin: z.string().describe("Couleur de peau en hex. Les couleurs inhabituelles (vert menthe, lavande, bleu ciel) sont bienvenues pour le héros, ex. '#8fe0c8'"),
  hair_style: z.enum(["short", "messy", "bowl", "long", "bun", "ponytail", "curly", "bald", "cap", "beanie"]),
  hair_color: z.string().describe("hex"),
  top_color: z.string().describe("Couleur du haut (sweat, pull, veste) en hex"),
  bottom_color: z.string().describe("Couleur du pantalon ou de la jupe en hex"),
  accessory: z.enum(["none", "glasses", "scarf", "backpack", "beard", "mustache", "freckles", "bow", "tie", "apron"]),
  body: z
    .enum(["human", "machine"])
    .describe("human = personnage dessiné ; machine = borne, caisse automatique, robot ou appareil qui parle : un écran avec un visage en pixels (skin = couleur du boîtier, hair_color = couleur des pixels, top_color = couleur de l'écran)")
    .default("human"),
  magic: z
    .enum(["none", "ghost", "glow", "tiny"])
    .describe("Nature fantastique : ghost = fantôme translucide qui flotte, glow = aura lumineuse, tiny = minuscule (30 cm). Presque toujours none, sauf l'être fantastique de l'histoire")
    .default("none"),
});
export type Look = z.infer<typeof Look>;

/** Type de voix d'un personnage (une voix de référence par type, dans assets/voices/). */
export const VoiceType = z.enum(["man", "woman", "old_man", "old_woman", "boy", "girl", "creature"]);
export type VoiceType = z.infer<typeof VoiceType>;

export const Character = z.object({
  id: z.string().describe("Identifiant court en minuscules, ex. 'eli'"),
  name: z.string(),
  look: Look,
  voice: VoiceType.describe(
    "Sa voix, cohérente avec son âge et son genre. Celle du héros (premier personnage) lit aussi toute la narration. creature = petit être fantastique ou voix étrange",
  ).default("man"),
});
export type Character = z.infer<typeof Character>;

export const Location = z.object({
  id: z.string().describe("Identifiant court, ex. 'chambre'"),
  description: z
    .string()
    .describe("Le lieu VIDE, en anglais, sans aucun personnage : pièce ou rue, mobilier, lumière, moment de la journée. Ex. 'small teenage bedroom at night, single bed with blue sheets, desk with a lamp, window with city lights'"),
});
export type Location = z.infer<typeof Location>;

export const Prop = z.enum(["none", "phone", "letter", "fruit", "flower", "cup", "book", "bag", "umbrella", "flashlight", "gift", "key", "photo", "radio"]);
export type Prop = z.infer<typeof Prop>;

export const CastMember = z.object({
  id: z.string(),
  position: Position,
  action: Action,
  emotion: Emotion,
  facing: z.enum(["front", "left", "right"]).describe("Vers où il regarde"),
  prop: Prop.describe("Objet tenu dans la main, s'il compte pour l'histoire ; sinon none"),
});
export type CastMember = z.infer<typeof CastMember>;

export const InsertKind = z.enum(["poster", "phone", "letter", "note", "newspaper", "sign", "calendar", "photo", "screen"]);
export type InsertKind = z.infer<typeof InsertKind>;

/** Gros plan sur un objet : dessiné en vectoriel, donc le texte est toujours lisible et bien écrit. */
export const Insert = z.object({
  kind: InsertKind,
  title: z.string().describe("Titre ou en-tête court (nom sur l'affiche, expéditeur du message, titre du journal…), en français"),
  text: z.string().describe("Le texte visible, en français, 25 mots maximum"),
  photo_of: z.string().nullable().describe("Id d'un personnage dont le portrait figure sur l'objet (affiche, photo, écran), sinon null"),
});
export type Insert = z.infer<typeof Insert>;

export const Sfx = z.enum(["none", "whoosh", "pop", "impact", "riser", "ding", "click", "typing", "glitch", "swoosh", "tick", "knock", "thud", "magic", "beep", "scratch"]);
export type Sfx = z.infer<typeof Sfx>;

/** Effets fantastiques dessinés par-dessus le plan. */
export const Fx = z.enum(["none", "sparkles", "glow", "levitate", "freeze", "ripple", "flash"]);
export type Fx = z.infer<typeof Fx>;

export const Shot = z.object({
  narration: z.string().describe("Le morceau exact de la voix off prononcé pendant ce plan (4 à 12 mots)"),
  location_id: z.string().nullable().describe("Lieu du plan ; null pour un insert"),
  framing: Framing,
  camera: CameraMove,
  cast: z.array(CastMember).describe("Personnages visibles (0 à 3), avec leur position, action, émotion et regard"),
  speaker_id: z
    .string()
    .nullable()
    .describe("Si la narration de ce plan contient une réplique entre guillemets dite par un personnage, son id (visible ou hors champ : c'est sa voix qui la dit) ; sinon null"),
  insert: Insert.nullable().describe("Rempli seulement pour un gros plan sur un objet ; alors cast est vide"),
  sfx: Sfx.describe("Bruitage au début du plan, seulement s'il a une cause visible (porte, téléphone, révélation…, magic quand la magie se manifeste). La plupart des plans : none"),
  fx: Fx.describe(
    "Effet fantastique visible pendant le plan : sparkles = paillettes magiques, glow = lumière surnaturelle, levitate = les personnages et objets flottent, freeze = le temps est figé (seul le héros bouge), ripple = la réalité ondule, flash = éclair blanc d'une apparition. Seulement quand la magie agit ; sinon none",
  ).default("none"),
  music: z
    .enum(["play", "stop"])
    .describe("stop = la musique se coupe net au début de ce plan (souvent avec sfx scratch), pour un blanc comique ou une révélation ; elle reprend au plan suivant en play. Presque toujours play")
    .default("play"),
});
export type Shot = z.infer<typeof Shot>;

export const Source = z.object({ title: z.string(), url: z.string() });

export const StoryPlan = z.object({
  format: z.string().describe("Laisse vide, rempli par la pipeline").default(""),
  style: z.string().describe("Laisse vide, rempli par la pipeline").default(""),
  title: z.string(),
  topic: z.string(),
  magic_rule: z.string().describe("La règle fantastique unique de l'histoire, en une phrase (ce qui est possible, et son prix ou sa limite)").default(""),
  hook: z.string().describe("L'accroche : la toute première phrase de la narration, mot pour mot, 4 à 14 mots"),
  twist: z.string().describe("La chute en une phrase : la révélation qui change le sens de toute l'histoire"),
  moral: z.string().describe("La morale en une phrase courte, dite à la fin par le narrateur"),
  characters: z.array(Character),
  locations: z.array(Location),
  shots: z.array(Shot),
  music_mood: z.string().describe("Ambiance musicale en quelques mots, en anglais, ex. 'soft piano, slow tension, hopeful ending'"),
  caption: z.string().describe("Légende de publication avec 3 à 5 hashtags"),
  keywords: z
    .array(z.string())
    .describe("5 à 12 mots-clés de la narration (mots exacts, tels qu'écrits) affichés en jaune dans les sous-titres : chiffres, punchline, mots forts")
    .default([]),
  sources: z.array(Source).describe("Pages web consultées pour les faits réels (titre, URL). Vide pour une fiction").default([]),
});
export type StoryPlan = z.infer<typeof StoryPlan>;

export type WordTiming = {
  word: string;
  start: number; // secondes
  end: number;
};

/** Ce que reçoit la composition Remotion. Les chemins sont relatifs au dossier du run (publicDir). */
export type TimelineCast = CastMember & { look: Look; name: string };

export type TimelineShot = {
  from: number; // frame
  durationInFrames: number;
  background: string | null; // image du décor
  locationId: string | null;
  locationLabel: string;
  framing: Framing;
  camera: CameraMove;
  cast: TimelineCast[];
  speakerId: string | null;
  /** Intervalles (en frames, relatifs au plan) où le personnage qui parle prononce un mot. */
  speech: [number, number][];
  insert: (Insert & { photoLook: Look | null }) | null;
  fx: Fx;
  /** Le héros (premier personnage) : seul à bouger quand le temps est figé. */
  heroId: string | null;
};

export type CaptionChunk = {
  text: string;
  from: number; // frame
  durationInFrames: number;
};

export type SfxCue = { file: string; from: number; volume: number };

export type VideoProps = {
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  shots: TimelineShot[];
  captions: CaptionChunk[];
  voice: string | null;
  music: string | null;
  musicVolume: number;
  /** Intervalles (frames) où la voix parle : la musique baisse dessous. */
  voiceSpans: [number, number][];
  sfx: SfxCue[];
  /** Style visuel : cartoon (contours, animation fluide) ou cutout (papier découpé, animation saccadée). */
  style: "cartoon" | "cutout";
  /** Mots affichés en jaune dans les sous-titres. */
  keywords: string[];
  /** Accroche affichée en grand en haut de l'image dès la première image, jusqu'à la frame `until`. */
  hook: { text: string; until: number } | null;
  /** Intervalles (frames) où la musique est coupée net. */
  musicMutes: [number, number][];
};
