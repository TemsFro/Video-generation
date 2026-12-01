import { existsSync } from "node:fs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { config, VISUAL_STYLE } from "../config.js";
import type { Character, StoryPlan } from "../types.js";

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

/** Appelle Nano Banana (Gemini image) et renvoie l'image PNG/JPEG décodée. */
async function generateImage(parts: Part[], aspectRatio: string): Promise<Buffer> {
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
export async function generateCharacterSheets(plan: StoryPlan, dir: string) {
  await mkdir(path.join(dir, "characters"), { recursive: true });
  for (const c of plan.characters) {
    const file = sheetPath(dir, c);
    if (existsSync(file)) continue;
    console.log(`  fiche personnage : ${c.name}`);
    const img = await generateImage(
      [
        {
          text:
            `Character reference sheet on a plain light-grey background: the same character shown full body from the front, ` +
            `three-quarter view and back, plus three face close-ups (neutral, scared, smiling). ${VISUAL_STYLE} ` +
            `Character: ${c.name}. ${c.description}`,
        },
      ],
      "16:9",
    );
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
export async function generateShotImages(plan: StoryPlan, dir: string) {
  await mkdir(path.join(dir, "images"), { recursive: true });
  const byId = new Map(plan.characters.map((c) => [c.id, c]));
  await pool(plan.shots, 4, async (shot, i) => {
    const file = path.join(dir, shotImageName(i));
    if (existsSync(file)) return;
    const cast = shot.character_ids.map((id) => byId.get(id)).filter((c): c is Character => !!c);
    const parts: Part[] = [];
    for (const c of cast) {
      parts.push({ text: `Reference sheet for ${c.name} (keep this exact design):` });
      parts.push({ inlineData: { mimeType: "image/png", data: (await readFile(sheetPath(dir, c))).toString("base64") } });
    }
    const castText = cast.map((c) => `${c.name}: ${c.description}`).join(" ");
    parts.push({ text: `${VISUAL_STYLE}\n\nShot: ${shot.image_prompt}${castText ? `\n\nCharacters in this shot: ${castText}` : ""}` });
    console.log(`  image ${i + 1}/${plan.shots.length}`);
    await writeFile(file, await generateImage(parts, "9:16"));
  });
}
