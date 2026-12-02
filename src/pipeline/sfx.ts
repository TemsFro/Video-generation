import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Sfx, StoryPlan } from "../types.js";

/** Un bruitage prêt pour le rendu : chemin relatif au dossier du run, et avance (s) pour ceux qui doivent finir sur l'image (riser). */
export type SfxFile = { file: string; lead: number };

type Manifest = Record<string, { file: string; duration: number; lead: boolean; credit: string; license: string }>;

/**
 * Bruitages libres de droits (CC0), tirés de la bibliothèque du skill sound-effects et rangés dans assets/sfx.
 * Copie dans le dossier du run ceux que le plan utilise (le dossier du run sert de publicDir à Remotion).
 */
export async function prepareSfx(plan: StoryPlan, dir: string): Promise<Partial<Record<Sfx, SfxFile>>> {
  const lib = path.resolve("assets/sfx");
  const manifestFile = path.join(lib, "manifest.json");
  if (!existsSync(manifestFile)) return {};
  const manifest: Manifest = JSON.parse(await readFile(manifestFile, "utf8"));
  const used = new Set(plan.shots.map((s) => s.sfx).filter((s) => s !== "none"));
  const out: Partial<Record<Sfx, SfxFile>> = {};
  if (!used.size) return out;
  await mkdir(path.join(dir, "sfx"), { recursive: true });
  for (const name of used) {
    const entry = manifest[name];
    if (!entry) continue;
    const src = path.join(path.resolve("assets"), entry.file);
    if (!existsSync(src)) continue;
    await copyFile(src, path.join(dir, entry.file));
    out[name as Sfx] = { file: entry.file, lead: entry.lead ? entry.duration : 0 };
  }
  return out;
}

/** Crédits des bruitages réellement utilisés, à coller dans la description si on le souhaite (CC0 : crédit facultatif). */
export async function sfxCredits(names: string[]): Promise<string[]> {
  const manifestFile = path.resolve("assets/sfx/manifest.json");
  if (!existsSync(manifestFile)) return [];
  const manifest: Manifest = JSON.parse(await readFile(manifestFile, "utf8"));
  return [...new Set(names)].map((n) => manifest[n]?.credit).filter((c): c is string => !!c);
}
