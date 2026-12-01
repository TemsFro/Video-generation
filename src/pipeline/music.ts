import { existsSync } from "node:fs";
import { copyFile, readdir } from "node:fs/promises";
import path from "node:path";

/**
 * Musique de fond : prend un fichier libre de droits dans assets/music/.
 * Si un nom de fichier contient un mot de l'ambiance demandée (ex. « piano »), il est préféré.
 */
export async function pickMusic(mood: string, dir: string): Promise<string | null> {
  const lib = path.resolve("assets/music");
  if (!existsSync(lib)) return null;
  const files = (await readdir(lib)).filter((f) => /\.(mp3|wav|m4a|ogg)$/i.test(f));
  if (!files.length) return null;
  const words = mood.toLowerCase().split(/[^a-zà-ÿ]+/).filter((x) => x.length > 3);
  const match = files.find((f) => words.some((w) => f.toLowerCase().includes(w)));
  const chosen = match ?? files[Math.floor(Math.random() * files.length)];
  const target = `music${path.extname(chosen)}`;
  await copyFile(path.join(lib, chosen), path.join(dir, target));
  return target;
}
