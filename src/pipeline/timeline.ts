import type { CaptionChunk, SfxCue, Sfx, StoryPlan, TimelineCast, TimelineShot, VideoProps, WordTiming } from "../types.js";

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

/** Regroupe les mots en plages de parole continues (un silence de plus de 0,35 s coupe la plage). */
export function voiceSpans(words: WordTiming[], fps: number): [number, number][] {
  const spans: [number, number][] = [];
  for (const w of words) {
    const a = Math.round(w.start * fps);
    const b = Math.round(w.end * fps);
    const last = spans[spans.length - 1];
    if (last && a - last[1] <= Math.round(0.35 * fps)) last[1] = Math.max(last[1], b);
    else spans.push([a, b]);
  }
  return spans;
}

/**
 * Remet le plan d'aplomb avant le rendu : personnages, orateurs et lieux inconnus retirés. Un orateur hors champ
 * (insert, personnage absent du plan) est gardé : sa voix dit la réplique, seule sa bouche ne bouge pas.
 * Un modèle de langage se trompe parfois d'identifiant ; mieux vaut un plan un peu moins riche qu'un rendu cassé.
 */
export function sanitizePlan(plan: StoryPlan): StoryPlan {
  const chars = new Set(plan.characters.map((c) => c.id));
  const locs = new Set(plan.locations.map((l) => l.id));
  return {
    ...plan,
    shots: plan.shots.map((shot) => {
      const cast = shot.insert ? [] : shot.cast.filter((c) => chars.has(c.id)).slice(0, 3);
      const speaker = shot.speaker_id && chars.has(shot.speaker_id) ? shot.speaker_id : null;
      const insert = shot.insert ? { ...shot.insert, photo_of: shot.insert.photo_of && chars.has(shot.insert.photo_of) ? shot.insert.photo_of : null } : null;
      return {
        ...shot,
        cast,
        speaker_id: speaker,
        insert,
        location_id: shot.location_id && locs.has(shot.location_id) ? shot.location_id : (plan.locations[0]?.id ?? null),
      };
    }),
  };
}

export function buildTimeline(opts: {
  plan: StoryPlan;
  words: WordTiming[];
  backgrounds: Map<string, string>;
  fps: number;
  width: number;
  height: number;
  voice: string | null;
  music: string | null;
  /** Fichier (relatif au dossier du run) de chaque bruitage disponible. */
  sfxFiles?: Partial<Record<Sfx, { file: string; lead: number }>>;
  style?: "cartoon" | "cutout";
}): VideoProps {
  const plan = sanitizePlan(opts.plan);
  const { words, fps } = opts;
  const toFrame = (s: number) => Math.round(s * fps);
  const lastWord = words[words.length - 1];
  const total = toFrame((lastWord?.end ?? 1) + 1.2);
  const looks = new Map(plan.characters.map((c) => [c.id, c]));
  const locs = new Map(plan.locations.map((l) => [l.id, l]));

  // Chaque plan commence au premier mot de sa narration.
  let w = 0;
  const ranges = plan.shots.map((shot) => {
    const first = w;
    w += countWords(shot.narration);
    return { first, last: w - 1 };
  });
  const starts = ranges.map((r, i) => (i === 0 ? 0 : toFrame(words[Math.min(r.first, words.length - 1)].start)));

  const shots: TimelineShot[] = plan.shots.map((shot, i) => {
    const from = starts[i];
    const to = i + 1 < starts.length ? starts[i + 1] : total;
    const { first, last } = ranges[i];
    const speech: [number, number][] = shot.speaker_id
      ? words.slice(first, last + 1).map((wd) => [toFrame(wd.start) - from, toFrame(wd.end) - from] as [number, number])
      : [];
    const cast: TimelineCast[] = shot.cast.map((c) => {
      const ch = looks.get(c.id)!;
      return { ...c, look: ch.look, name: ch.name };
    });
    const loc = shot.location_id ? locs.get(shot.location_id) : undefined;
    return {
      from,
      durationInFrames: Math.max(1, to - from),
      background: shot.location_id ? (opts.backgrounds.get(shot.location_id) ?? null) : null,
      locationId: shot.location_id,
      locationLabel: loc?.description ?? "",
      framing: shot.framing,
      camera: shot.camera,
      cast,
      speakerId: shot.speaker_id,
      speech,
      insert: shot.insert ? { ...shot.insert, photoLook: shot.insert.photo_of ? (looks.get(shot.insert.photo_of)?.look ?? null) : null } : null,
      fx: shot.fx ?? "none",
      heroId: plan.characters[0]?.id ?? null,
    };
  });

  // Accroche à l'écran : du début jusqu'à la fin de sa lecture (au moins 2,2 s), pour ceux qui regardent sans le son.
  const hookWords = countWords(plan.hook ?? "");
  const hookEnd = hookWords && words[hookWords - 1] ? words[hookWords - 1].end + 0.35 : 0;
  const hook = plan.hook?.trim() && hookWords <= 16 ? { text: plan.hook.trim().replace(/^[«"“\s]+|[»"”\s]+$/g, ""), until: toFrame(Math.max(2.2, hookEnd)) } : null;

  const raw = chunkWords(words);
  const captions: CaptionChunk[] = raw
    .map((c, i) => {
      const from = toFrame(c.start);
      const to = i + 1 < raw.length ? toFrame(raw[i + 1].start) : total;
      return { text: c.text, from, durationInFrames: Math.max(1, to - from) };
    })
    // Pendant l'accroche, le titre suffit : pas de sous-titre en double.
    .filter((c) => !hook || c.from >= hook.until - 2);

  const sfx: SfxCue[] = [];
  plan.shots.forEach((shot, i) => {
    const f = shot.sfx !== "none" ? opts.sfxFiles?.[shot.sfx] : undefined;
    // Le son arrive une image avant le plan ; un riser démarre plus tôt pour culminer sur la coupe.
    if (f) sfx.push({ file: f.file, from: Math.max(0, starts[i] - 1 - toFrame(f.lead)), volume: SFX_VOLUME[shot.sfx] ?? 0.6 });
  });

  // Musique coupée : de chaque plan en « stop » jusqu'au prochain plan en « play ».
  const musicMutes: [number, number][] = [];
  plan.shots.forEach((shot, i) => {
    if (shot.music !== "stop" || plan.shots[i - 1]?.music === "stop") return;
    let j = i;
    while (j + 1 < plan.shots.length && plan.shots[j + 1].music === "stop") j++;
    musicMutes.push([starts[i], j + 1 < starts.length ? starts[j + 1] : total]);
  });

  return {
    style: opts.style ?? (plan.style === "cutout" ? "cutout" : "cartoon"),
    keywords: plan.keywords ?? [],
    hook,
    musicMutes,
    fps,
    width: opts.width,
    height: opts.height,
    durationInFrames: total,
    shots,
    captions,
    voice: opts.voice,
    music: opts.music,
    musicVolume: 0.16,
    voiceSpans: voiceSpans(words, fps),
    sfx,
  };
}

/** Niveau de chaque bruitage sous la voix : les gros impacts plus forts, les petits clics discrets. */
const SFX_VOLUME: Partial<Record<Sfx, number>> = {
  impact: 0.8,
  scratch: 0.75,
  beep: 0.45,
  magic: 0.7,
  riser: 0.55,
  whoosh: 0.5,
  swoosh: 0.5,
  pop: 0.5,
  ding: 0.5,
  click: 0.5,
  typing: 0.35,
  glitch: 0.45,
  tick: 0.4,
  knock: 0.8,
  thud: 0.6,
};
