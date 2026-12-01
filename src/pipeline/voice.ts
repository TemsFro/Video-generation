import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { config, local } from "../config.js";
import type { WordTiming } from "../types.js";

export const narrationText = (narrations: string[]) => narrations.map((n) => n.trim()).join(" ");

/** Regroupe l'alignement caractère par caractère d'ElevenLabs en mots. */
export function charsToWords(chars: string[], starts: number[], ends: number[]): WordTiming[] {
  const words: WordTiming[] = [];
  let cur: WordTiming | null = null;
  chars.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      if (cur) words.push(cur);
      cur = null;
    } else if (!cur) {
      cur = { word: ch, start: starts[i], end: ends[i] };
    } else {
      cur.word += ch;
      cur.end = ends[i];
    }
  });
  if (cur) words.push(cur);
  return words;
}

export type VoiceProvider = "elevenlabs" | "local";

/** Génère la voix off et renvoie le nom du fichier audio (dans le dossier du run) et les timings mot par mot. */
export async function synthesizeVoice(provider: VoiceProvider, text: string, dir: string): Promise<{ file: string; words: WordTiming[] }> {
  if (provider === "elevenlabs") return { file: "voice.mp3", words: await synthesizeElevenLabs(text, dir) };
  return { file: "voice.wav", words: await synthesizeLocal(text, dir) };
}

/** Voix off ElevenLabs + timestamps. Écrit voice.mp3 dans le dossier du run. */
async function synthesizeElevenLabs(text: string, dir: string): Promise<WordTiming[]> {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${config.elevenVoice}/with-timestamps?output_format=mp3_44100_128`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "xi-api-key": config.elevenKey },
    body: JSON.stringify({
      text,
      model_id: config.elevenModel,
      voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.25, use_speaker_boost: true },
    }),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status} : ${(await res.text()).slice(0, 300)}`);
  const json: any = await res.json();
  await writeFile(path.join(dir, "voice.mp3"), Buffer.from(json.audio_base64, "base64"));
  const a = json.alignment;
  return charsToWords(a.characters, a.character_start_times_seconds, a.character_end_times_seconds);
}

/** Mode démo : timings estimés à débit constant, avec une pause après la ponctuation. */
export function estimateTimings(text: string, wordsPerSecond = config.wordsPerSecond): WordTiming[] {
  const per = 1 / wordsPerSecond;
  let t = 0.2;
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const w = { word, start: t, end: t + per * 0.9 };
      t += per + (/[.!?…]$/.test(word) ? 0.35 : /[,;:]$/.test(word) ? 0.15 : 0);
      return w;
    });
}

/**
 * Coupe la narration en phrases sans jamais couper un mot : chaque mot de `text` (séparé par des espaces)
 * se retrouve dans exactement une phrase, ce qui garde l'alignement avec le découpage en plans.
 */
export function splitSentences(text: string): string[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur: string[] = [];
  tokens.forEach((tok, i) => {
    cur.push(tok);
    const next = tokens[i + 1];
    const closing = /^[»”)]+[.,!?…]*$/;
    const ends = /[.!?…]["»”)]*$/.test(tok) || (closing.test(tok) && i > 0 && /[.!?…]$/.test(tokens[i - 1]));
    if (ends && !(next && closing.test(next))) {
      out.push(cur.join(" "));
      cur = [];
    }
  });
  if (cur.length) out.push(cur.join(" "));
  return out;
}

type AlignedChunk = { text: string; start: number; end: number; words: { word: string; start: number | null; end: number | null }[] };

/**
 * Convertit la sortie de WhisperX en un timing par mot du texte d'origine.
 * Les mots que WhisperX n'a pas su placer (chiffres, ponctuation isolée) sont répartis entre leurs voisins.
 */
export function wordsFromChunks(chunks: AlignedChunk[]): WordTiming[] {
  const all: WordTiming[] = [];
  for (const chunk of chunks) {
    const tokens = chunk.text.split(/\s+/).filter(Boolean);
    const known: (number | null)[][] = tokens.map((_, i) => {
      const w = chunk.words.length === tokens.length ? chunk.words[i] : undefined;
      return [w?.start ?? null, w?.end ?? null];
    });
    // Comble les trous : chaque série de mots sans timing se partage l'intervalle entre ses voisins connus.
    let i = 0;
    while (i < tokens.length) {
      if (known[i][0] !== null && known[i][1] !== null) {
        i++;
        continue;
      }
      let j = i;
      while (j < tokens.length && (known[j][0] === null || known[j][1] === null)) j++;
      const from = i > 0 ? (known[i - 1][1] as number) : chunk.start;
      const to = j < tokens.length ? (known[j][0] as number) : chunk.end;
      const step = Math.max(0, to - from) / (j - i);
      for (let k = i; k < j; k++) known[k] = [from + step * (k - i), from + step * (k - i + 1)];
      i = j;
    }
    tokens.forEach((word, k) => all.push({ word, start: known[k][0] as number, end: known[k][1] as number }));
  }
  return all;
}

/** Voix off locale : Chatterbox Multilingual + alignement WhisperX, via local/voice.py. */
async function synthesizeLocal(text: string, dir: string): Promise<WordTiming[]> {
  const sentencesFile = path.join(dir, "narration.json");
  const rawFile = path.join(dir, "words-raw.json");
  await writeFile(sentencesFile, JSON.stringify(splitSentences(text), null, 1));
  const args = [path.resolve("local/voice.py"), "--text-file", sentencesFile, "--out", path.join(dir, "voice.wav"), "--json", rawFile];
  if (local.voiceSample) args.push("--voice", path.resolve(local.voiceSample));
  await new Promise<void>((resolve, reject) => {
    const child = spawn(local.python, args, { stdio: "inherit", env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
    child.on("error", (e) => reject(new Error(`Impossible de lancer ${local.python} (${e.message}). Règle LOCAL_PYTHON vers le Python de ton environnement.`)));
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`local/voice.py a échoué (code ${code}). Voir les messages ci-dessus.`))));
  });
  const { chunks } = JSON.parse(await readFile(rawFile, "utf8"));
  return wordsFromChunks(chunks);
}
