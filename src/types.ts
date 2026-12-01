import { z } from "zod";

/** Mouvements de caméra appliqués sur l'image fixe (effet Ken Burns). */
export const CameraMove = z.enum([
  "push_in",
  "pull_out",
  "pan_left",
  "pan_right",
  "pan_up",
  "pan_down",
  "static",
]);
export type CameraMove = z.infer<typeof CameraMove>;

export const Character = z.object({
  id: z.string().describe("Identifiant court en minuscules, ex. 'eli'"),
  name: z.string(),
  description: z
    .string()
    .describe("Apparence visuelle précise et stable : âge, coiffure, couleur de peau, vêtements, signe distinctif"),
});
export type Character = z.infer<typeof Character>;

export const Shot = z.object({
  narration: z
    .string()
    .describe("Le morceau exact de la voix off prononcé pendant ce plan (une phrase ou un bout de phrase)"),
  kind: z.enum(["scene", "insert"]).describe("scene = personnages dans un décor ; insert = gros plan sur un objet ou un document (affiche, téléphone, lettre)"),
  image_prompt: z
    .string()
    .describe("Description visuelle du plan en anglais : cadrage, décor, action, expression, lumière. Texte visible entre guillemets, en français."),
  character_ids: z.array(z.string()).describe("Personnages visibles dans le plan"),
  camera: CameraMove,
});
export type Shot = z.infer<typeof Shot>;

export const StoryPlan = z.object({
  title: z.string(),
  topic: z.string(),
  hook: z.string().describe("La première phrase, celle qui accroche"),
  characters: z.array(Character),
  shots: z.array(Shot),
  music_mood: z.string().describe("Ambiance musicale en quelques mots, ex. 'piano sombre, tension lente'"),
  caption: z.string().describe("Légende de publication avec 3 à 5 hashtags"),
});
export type StoryPlan = z.infer<typeof StoryPlan>;

export type WordTiming = {
  word: string;
  start: number; // secondes
  end: number;
}

/** Ce que reçoit la composition Remotion. Les chemins sont relatifs au dossier du run (publicDir). */
export type TimelineShot = {
  image: string | null;
  label: string;
  camera: CameraMove;
  from: number; // frame
  durationInFrames: number;
}

export type CaptionChunk = {
  text: string;
  from: number; // frame
  durationInFrames: number;
}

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
}
