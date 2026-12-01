import { writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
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

/** Voix off ElevenLabs + timestamps. Écrit voice.mp3 dans le dossier du run. */
export async function synthesizeVoice(text: string, dir: string): Promise<WordTiming[]> {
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
