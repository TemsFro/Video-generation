import { existsSync } from "node:fs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { config, local, VISUAL_STYLE } from "../config.js";
import type { Character, StoryPlan } from "../types.js";
import { freeMemory, runWorkflow, uploadImage } from "./comfyui.js";

export type ImageProvider = "gemini" | "comfyui";

/** Taille des images en local : proche du 9:16 et multiple de 64, autour d'un mégapixel (le format natif de FLUX). */
const COMFY_PORTRAIT = { WIDTH: 768, HEIGHT: 1344 };
const COMFY_LANDSCAPE = { WIDTH: 1344, HEIGHT: 768 };
const COMFY_STEPS = Number(process.env.COMFYUI_STEPS || 20);

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

/** Appelle Nano Banana (Gemini image) et renvoie l'image PNG/JPEG décodée. */
async function generateGeminiImage(parts: Part[], aspectRatio: string): Promise<Buffer> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiImageModel}:generateContent`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": config.geminiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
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

const sheetPath = (dir: string, c: Character) => path.join(dir, "characters", `${c.id}.png`);
export const shotImageName = (i: number) => `images/shot-${String(i + 1).padStart(2, "0")}.png`;

/** Une fiche de référence par personnage, réutilisée pour toutes les images (cohérence du héros). */
export async function generateCharacterSheets(provider: ImageProvider, plan: StoryPlan, dir: string) {
  await mkdir(path.join(dir, "characters"), { recursive: true });
  for (const c of plan.characters) {
    const file = sheetPath(dir, c);
    if (existsSync(file)) continue;
    console.log(`  fiche personnage : ${c.name}`);
    const text =
      `Character reference sheet on a plain light-grey background: the same character shown full body from the front, ` +
      `three-quarter view and back, plus three face close-ups (neutral, scared, smiling). ${VISUAL_STYLE} ` +
      `Character: ${c.name}. ${c.description}`;
    const img =
      provider === "gemini"
        ? await generateGeminiImage([{ text }], "16:9")
        : (await runWorkflow(local.comfySheetWorkflow, { PROMPT: text, SEED: seedFor(c.id), STEPS: COMFY_STEPS, ...COMFY_LANDSCAPE })).data;
    await writeFile(file, img);
  }
}

async function pool<T>(items: T[], size: number, fn: (item: T, i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        await fn(items[i], i);
      }
    }),
  );
}

/** Une image 9:16 par plan, avec les fiches des personnages présents en référence. */
export async function generateShotImages(provider: ImageProvider, plan: StoryPlan, dir: string) {
  await mkdir(path.join(dir, "images"), { recursive: true });
  const byId = new Map(plan.characters.map((c) => [c.id, c]));
  // En local, un seul GPU : les images passent une par une.
  await pool(plan.shots, provider === "gemini" ? 4 : 1, async (shot, i) => {
    const file = path.join(dir, shotImageName(i));
    if (existsSync(file)) return;
    const cast = shot.character_ids.map((id) => byId.get(id)).filter((c): c is Character => !!c);
    if (provider === "comfyui") {
      console.log(`  image ${i + 1}/${plan.shots.length}`);
      await writeFile(file, await comfyShot(shot.image_prompt, cast, dir, i));
      return;
    }
    const parts: Part[] = [];
    for (const c of cast) {
      parts.push({ text: `Reference sheet for ${c.name} (keep this exact design):` });
      parts.push({ inlineData: { mimeType: "image/png", data: (await readFile(sheetPath(dir, c))).toString("base64") } });
    }
    const castText = cast.map((c) => `${c.name}: ${c.description}`).join(" ");
    parts.push({ text: `${VISUAL_STYLE}\n\nShot: ${shot.image_prompt}${castText ? `\n\nCharacters in this shot: ${castText}` : ""}` });
    console.log(`  image ${i + 1}/${plan.shots.length}`);
    await writeFile(file, await generateGeminiImage(parts, "9:16"));
  });
  if (provider === "comfyui") await freeMemory();
}

/** Graine stable pour qu'un run repris redonne les mêmes images. */
function seedFor(key: string | number): number {
  let h = 2166136261;
  for (const ch of String(key)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/**
 * FLUX Kontext ne prend pas de « fiche » comme Nano Banana : on lui donne l'image de référence
 * du ou des personnages (2 au maximum) et une consigne qui demande de garder leur apparence.
 */
async function comfyShot(imagePrompt: string, cast: Character[], dir: string, index: number): Promise<Buffer> {
  const refs = cast.slice(0, 2);
  const castText = refs.map((c) => `${c.name}: ${c.description}`).join(" ");
  const keep = refs.length
    ? `Use the character${refs.length > 1 ? "s" : ""} from the reference image${refs.length > 1 ? "s" : ""} (${refs.map((c) => c.name).join(" and ")}) ` +
      `with exactly the same design, face, colors and clothes, in a completely new scene. `
    : "";
  const prompt = `${keep}${VISUAL_STYLE} Shot: ${imagePrompt}${castText ? ` Characters: ${castText}` : ""}`;
  const vars: Record<string, string | number> = { PROMPT: prompt, SEED: seedFor(`shot-${index}`), STEPS: COMFY_STEPS, ...COMFY_PORTRAIT };
  for (const [k, c] of refs.entries()) vars[`IMAGE${k + 1}`] = await uploadImage(sheetPath(dir, c));
  const workflow = refs.length === 0 ? local.comfySheetWorkflow : refs.length === 1 ? local.comfyShotWorkflow : local.comfyShot2Workflow;
  return (await runWorkflow(workflow, vars)).data;
}
