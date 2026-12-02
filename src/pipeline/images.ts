import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { BACKGROUND_STYLE, config, local } from "../config.js";
import type { Location, StoryPlan } from "../types.js";
import { freeMemory, runWorkflow } from "./comfyui.js";

export type ImageProvider = "gemini" | "comfyui";

/** Taille des décors en local : proche du 9:16 et multiple de 64, autour d'un mégapixel (le format natif de FLUX). */
const COMFY_PORTRAIT = { WIDTH: 768, HEIGHT: 1344 };
const COMFY_STEPS = Number(process.env.COMFYUI_STEPS || 20);

/** Appelle Nano Banana (Gemini image) et renvoie l'image PNG/JPEG décodée. */
async function generateGeminiImage(text: string, aspectRatio: string): Promise<Buffer> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiImageModel}:generateContent`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": config.geminiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio } },
      }),
    });
    if (res.ok) {
      const json: any = await res.json();
      const out = json.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
      if (out) return Buffer.from(out.inlineData.data, "base64");
      if (attempt >= 3) throw new Error(`Nano Banana n'a pas renvoyé d'image : ${JSON.stringify(json).slice(0, 300)}`);
    } else if (attempt >= 3 || (res.status < 500 && res.status !== 429)) {
      throw new Error(`Nano Banana ${res.status} : ${(await res.text()).slice(0, 300)}`);
    }
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
}

export const backgroundName = (l: Location) => `backgrounds/${l.id}.png`;

export const backgroundPrompt = (l: Location) => `${BACKGROUND_STYLE} Place: ${l.description}`;

/**
 * Un décor vide par lieu, réutilisé par tous les plans qui s'y passent.
 * Une histoire de 90 s demande ainsi 3 à 6 images au lieu d'une trentaine, et les lieux restent cohérents.
 */
export async function generateBackgrounds(provider: ImageProvider, plan: StoryPlan, dir: string): Promise<Map<string, string>> {
  await mkdir(path.join(dir, "backgrounds"), { recursive: true });
  const out = new Map<string, string>();
  for (const [i, loc] of plan.locations.entries()) {
    const name = backgroundName(loc);
    out.set(loc.id, name);
    const file = path.join(dir, name);
    if (existsSync(file)) continue;
    console.log(`  décor ${i + 1}/${plan.locations.length} : ${loc.id}`);
    const img =
      provider === "gemini"
        ? await generateGeminiImage(backgroundPrompt(loc), "9:16")
        : (await runWorkflow(local.comfyBackgroundWorkflow, { PROMPT: backgroundPrompt(loc), SEED: seedFor(loc.id), STEPS: COMFY_STEPS, ...COMFY_PORTRAIT })).data;
    await writeFile(file, img);
  }
  if (provider === "comfyui") await freeMemory();
  return out;
}

/** Décors déjà présents dans le dossier du run (reprise en mode démo ou sans générateur d'images). */
export function existingBackgrounds(plan: StoryPlan, dir: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const loc of plan.locations) if (existsSync(path.join(dir, backgroundName(loc)))) out.set(loc.id, backgroundName(loc));
  return out;
}

/** Graine stable pour qu'un run repris redonne les mêmes images. */
function seedFor(key: string | number): number {
  let h = 2166136261;
  for (const ch of String(key)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
