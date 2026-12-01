import type { CaptionChunk, StoryPlan, TimelineShot, VideoProps, WordTiming } from "../types.js";

const countWords = (s: string) => s.split(/\s+/).filter(Boolean).length;

/**
 * En français, la ponctuation double est précédée d'une espace (« Bonjour ! »).
 * On recolle ces signes isolés au mot voisin pour qu'ils ne forment pas un sous-titre à eux seuls.
 */
export function mergePunctuation(words: WordTiming[]): WordTiming[] {
  const out: WordTiming[] = [];
  let pendingOpen: WordTiming | null = null;
  for (const w of words) {
    if (/^[«“(]+$/.test(w.word)) {
      pendingOpen = w;
    } else if (/^[»”):;!?…,.—–-]+$/.test(w.word) && out.length) {
      const prev = out[out.length - 1];
      out[out.length - 1] = { ...prev, word: `${prev.word}\u00a0${w.word}`, end: w.end };
    } else if (pendingOpen) {
      out.push({ word: `${pendingOpen.word}\u00a0${w.word}`, start: pendingOpen.start, end: w.end });
      pendingOpen = null;
    } else {
      out.push(w);
    }
  }
  return out;
}

/** Coupe les sous-titres en morceaux de 1 à 3 mots, comme la vidéo de référence. */
export function chunkWords(words: WordTiming[], maxWords = 3, maxChars = 16): { text: string; start: number }[] {
  const chunks: { text: string; start: number }[] = [];
  let cur: WordTiming[] = [];
  const flush = () => {
    if (cur.length) chunks.push({ text: cur.map((w) => w.word).join(" "), start: cur[0].start });
    cur = [];
  };
  for (const w of mergePunctuation(words)) {
    const text = [...cur, w].map((x) => x.word).join(" ");
    if (cur.length && (cur.length >= maxWords || text.length > maxChars)) flush();
    cur.push(w);
    if (/[.!?…,;:»]$/.test(w.word)) flush();
  }
  flush();
  return chunks;
}

export function buildTimeline(opts: {
  plan: StoryPlan;
  words: WordTiming[];
  images: (string | null)[];
  fps: number;
  width: number;
  height: number;
  voice: string | null;
  music: string | null;
}): VideoProps {
  const { plan, words, fps } = opts;
  const toFrame = (s: number) => Math.round(s * fps);
  const lastWord = words[words.length - 1];
  const total = toFrame((lastWord?.end ?? 1) + 0.8);

  // Chaque plan commence au premier mot de sa narration.
  let w = 0;
  const starts = plan.shots.map((shot) => {
    const start = w === 0 ? 0 : words[Math.min(w, words.length - 1)].start;
    w += countWords(shot.narration);
    return toFrame(start);
  });
  const shots: TimelineShot[] = plan.shots.map((shot, i) => {
    const from = starts[i];
    const to = i + 1 < starts.length ? starts[i + 1] : total;
    return {
      image: opts.images[i],
      label: shot.image_prompt,
      camera: shot.camera,
      from,
      durationInFrames: Math.max(1, to - from),
    };
  });

  const raw = chunkWords(words);
  const captions: CaptionChunk[] = raw.map((c, i) => {
    const from = toFrame(c.start);
    const to = i + 1 < raw.length ? toFrame(raw[i + 1].start) : total;
    return { text: c.text, from, durationInFrames: Math.max(1, to - from) };
  });

  return {
    fps,
    width: opts.width,
    height: opts.height,
    durationInFrames: total,
    shots,
    captions,
    voice: opts.voice,
    music: opts.music,
    musicVolume: 0.12,
  };
}
