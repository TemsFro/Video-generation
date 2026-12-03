import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { config, local } from "../config.js";
import type { Emotion, StoryPlan, VoiceType, WordTiming } from "../types.js";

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

/**
 * Une phrase à dire, avec la voix qui la dit et son intensité (exaggeration de Chatterbox).
 * voice = nom d'un fichier de assets/voices/ sans extension : « man », ou « man_2 » pour le 2e homme.
 */
export type VoiceLine = { text: string; voice: string; exaggeration: number };

/**
 * Une voix distincte par personnage : le premier personnage d'un type prend la voix de base (« man »),
 * le suivant du même type la variante (« man_2 »), pour qu'on distingue qui parle dans un dialogue.
 */
export function castVoices(plan: StoryPlan): Map<string, string> {
  const seen = new Map<VoiceType, number>();
  const out = new Map<string, string>();
  for (const c of plan.characters) {
    const n = seen.get(c.voice) ?? 0;
    seen.set(c.voice, n + 1);
    out.set(c.id, n === 0 ? c.voice : `${c.voice}_${Math.min(n + 1, 2)}`);
  }
  return out;
}

/** Intensité de la réplique selon l'émotion du personnage qui parle. */
const EXAGGERATION: Record<Emotion, number> = {
  neutral: 0.5, happy: 0.6, sad: 0.45, scared: 0.7, surprised: 0.65, angry: 0.75, crying: 0.6, tired: 0.35, suspicious: 0.5,
};

/**
 * Répartit le texte entre les voix : la narration est lue par la voix du héros (premier personnage),
 * chaque réplique entre guillemets par la voix du personnage qui la dit (speaker_id du plan).
 * Travaille mot par mot : la concaténation des phrases redonne exactement le texte de la voix off.
 */
export function voiceLines(plan: StoryPlan): VoiceLine[] {
  const voices = castVoices(plan);
  const heroVoice = plan.characters[0] ? voices.get(plan.characters[0].id)! : "man";
  type Tok = { tok: string; voice: string; ex: number };
  const toks: Tok[] = [];
  let quote: { voice: string; ex: number } | null = null;
  for (const shot of plan.shots) {
    const speakerVoice = shot.speaker_id ? voices.get(shot.speaker_id) : undefined;
    const emotion = shot.cast.find((c) => c.id === shot.speaker_id)?.emotion ?? "neutral";
    for (const tok of shot.narration.trim().split(/\s+/).filter(Boolean)) {
      if (!quote && /^[«“]/.test(tok)) quote = { voice: speakerVoice ?? heroVoice, ex: speakerVoice ? EXAGGERATION[emotion] : 0.55 };
      const cur = quote ?? { voice: heroVoice, ex: 0.5 };
      toks.push({ tok, voice: cur.voice, ex: cur.ex });
      if (quote && /[»”][.,!?…]*$/.test(tok)) quote = null;
    }
  }
  // Groupes consécutifs de même voix et même intensité, puis découpage en phrases dans chaque groupe.
  const lines: VoiceLine[] = [];
  let i = 0;
  while (i < toks.length) {
    let j = i;
    while (j < toks.length && toks[j].voice === toks[i].voice && toks[j].ex === toks[i].ex) j++;
    for (const text of splitSentences(toks.slice(i, j).map((t) => t.tok).join(" "))) {
      lines.push({ text, voice: toks[i].voice, exaggeration: toks[i].ex });
    }
    i = j;
  }
  // Une phrase trop courte, dite par la même voix que la suivante, lui est collée (Chatterbox bute dessus).
  const merged: VoiceLine[] = [];
  for (const l of lines) {
    const prev = merged[merged.length - 1];
    const realWords = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    if (prev && prev.voice === l.voice && realWords(prev.text) < 3) {
      prev.text = `${prev.text} ${l.text}`;
      prev.exaggeration = Math.max(prev.exaggeration, l.exaggeration);
    } else merged.push({ ...l });
  }
  return merged;
}

/** Génère la voix off et renvoie le nom du fichier audio (dans le dossier du run) et les timings mot par mot. */
export async function synthesizeVoice(
  provider: VoiceProvider,
  text: string,
  dir: string,
  lines?: VoiceLine[],
): Promise<{ file: string; words: WordTiming[] }> {
  if (provider === "elevenlabs") return { file: "voice.mp3", words: await synthesizeElevenLabs(text, dir) };
  return { file: "voice.wav", words: await synthesizeLocal(lines ?? splitSentences(text).map((t) => ({ text: t, voice: "man", exaggeration: 0.5 })), dir) };
}

/**
 * Voix de référence d'un type : assets/voices/<type>.wav, sinon LOCAL_VOICE_SAMPLE, sinon la voix par défaut de
 * Chatterbox (qui a un accent étrange en français : mieux vaut une référence).
 */
export function voiceReference(voice: string): string | null {
  const own = path.resolve("assets/voices", `${voice}.wav`);
  if (existsSync(own)) return own;
  const base = path.resolve("assets/voices", `${voice.replace(/_\d+$/, "")}.wav`);
  if (existsSync(base)) return base;
  return local.voiceSample ? path.resolve(local.voiceSample) : null;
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
  return mergeShortSentences(out);
}

/**
 * Chatterbox plante ou bafouille sur un texte trop court (« M. », « Non. ») : une phrase de moins de 3 mots
 * est collée à la suivante (ou à la précédente pour la dernière). Les mots et leur ordre ne changent pas.
 */
export function mergeShortSentences(sentences: string[], minWords = 3): string[] {
  const out: string[] = [];
  let carry = "";
  for (const s of sentences) {
    const text = carry ? `${carry} ${s}` : s;
    // Seuls les vrais mots comptent : « Papa ? » fait 1 mot, pas 4.
    if (text.split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).length < minWords) {
      carry = text;
    } else {
      out.push(text);
      carry = "";
    }
  }
  if (carry) {
    if (out.length) out[out.length - 1] = `${out[out.length - 1]} ${carry}`;
    else out.push(carry);
  }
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
async function synthesizeLocal(lines: VoiceLine[], dir: string): Promise<WordTiming[]> {
  const sentencesFile = path.join(dir, "narration.json");
  const rawFile = path.join(dir, "words-raw.json");
  const items = lines.map((l) => ({ text: l.text, voice: voiceReference(l.voice) ?? "", exaggeration: l.exaggeration, type: l.voice }));
  await writeFile(sentencesFile, JSON.stringify(items, null, 1));
  const args = [path.resolve("local/voice.py"), "--text-file", sentencesFile, "--out", path.join(dir, "voice.wav"), "--json", rawFile];
  // Audio brut et alignement d'un run précédent : on recoupe seulement, sans resynthétiser.
  if (existsSync(path.join(dir, "voice-raw.wav")) && existsSync(path.join(dir, "words-raw-aligned.json"))) {
    console.log("  voix brute déjà là : recoupe seulement (supprime voice-raw.wav pour resynthétiser)");
    args.push("--retighten");
  }
  await new Promise<void>((resolve, reject) => {
    const child = spawn(local.python, args, { stdio: "inherit", env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
    child.on("error", (e) => reject(new Error(`Impossible de lancer ${local.python} (${e.message}). Règle LOCAL_PYTHON vers le Python de ton environnement.`)));
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`local/voice.py a échoué (code ${code}). Voir les messages ci-dessus.`))));
  });
  const { chunks } = JSON.parse(await readFile(rawFile, "utf8"));
  return wordsFromChunks(chunks);
}
