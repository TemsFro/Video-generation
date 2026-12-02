import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import { copyFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { local } from "../config.js";
import { freeMemory, runWorkflow } from "./comfyui.js";

/**
 * Musique générée en local par ACE-Step, via ComfyUI (support natif).
 * ACE-Step comprend mieux des étiquettes en anglais : on ajoute un socle instrumental à l'ambiance proposée.
 */
export async function generateMusic(mood: string, seconds: number, dir: string): Promise<string> {
  const tags = `${mood}, instrumental, cinematic background music for a storytelling video, no vocals`;
  const { data, filename } = await runWorkflow(local.comfyMusicWorkflow, {
    TAGS: tags,
    SECONDS: Math.min(240, Math.ceil(seconds)), // au-delà, Remotion boucle la musique
    SEED: Math.floor(Math.random() * 2 ** 31),
  });
  await freeMemory();
  const target = `music${path.extname(filename) || ".flac"}`;
  await writeFile(path.join(dir, target), data);
  return target;
}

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

/**
 * Musique tirée du catalogue HeyGen (gratuit avec un compte), via le skill media-use de HyperFrames.
 * Prérequis : le CLI heygen installé (dans ~/.local/bin sous Windows) et « npx hyperframes auth login » fait une fois.
 */
export async function heygenMusic(mood: string, dir: string): Promise<string | null> {
  if (!existsSync(local.hyperframesCli)) {
    console.log(`  skill hyperframes introuvable (${local.hyperframesCli}) : pas de musique HeyGen`);
    return null;
  }
  const intent = `${mood}, instrumental background for a narrated animated story`;
  const env = { ...process.env, PATH: `${path.join(os.homedir(), ".local", "bin")}${path.delimiter}${process.env.PATH ?? ""}`, HEYGEN_NO_ANALYTICS: "1" };
  const out = await new Promise<string>((resolve, reject) => {
    const child = spawn(process.execPath, [local.hyperframesCli, "media-use", "resolve", "--type", "bgm", "--intent", intent, "--project", dir, "--json"], { env, cwd: dir });
    let so = "";
    let se = "";
    child.stdout.on("data", (d) => (so += d));
    child.stderr.on("data", (d) => (se += d));
    child.on("error", reject);
    child.on("close", () => resolve(so || se));
  });
  const line = out.split(/\r?\n/).reverse().find((l) => l.trim().startsWith('{"ok"'));
  const json = line ? JSON.parse(line) : null;
  if (!json?.ok || !json.path) {
    console.log(`  musique HeyGen indisponible : ${json?.error ?? json?.code ?? out.slice(0, 200)}`);
    return null;
  }
  const src = path.resolve(dir, json.path);
  const target = `music${path.extname(src) || ".wav"}`;
  await copyFile(src, path.join(dir, target));
  console.log(`  musique HeyGen : ${json.description ?? json.id}`);
  return target;
}
