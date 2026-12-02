import { test } from "node:test";
import assert from "node:assert/strict";
import { charsToWords, estimateTimings, narrationText } from "../src/pipeline/voice.js";
import { buildTimeline, chunkWords, sanitizePlan, voiceSpans } from "../src/pipeline/timeline.js";
import { StoryPlan } from "../src/types.js";
import { loadDemoStory } from "../src/pipeline/story.js";

test("charsToWords regroupe l'alignement ElevenLabs en mots", () => {
  const text = "Il est là.";
  const chars = [...text];
  const starts = chars.map((_, i) => i * 0.1);
  const ends = chars.map((_, i) => i * 0.1 + 0.08);
  const words = charsToWords(chars, starts, ends);
  assert.deepEqual(words.map((w) => w.word), ["Il", "est", "là."]);
  assert.ok(Math.abs(words[2].start - 0.7) < 1e-9);
  assert.ok(Math.abs(words[2].end - 0.98) < 1e-9);
});

test("les sous-titres font 1 à 3 mots et coupent sur la ponctuation", () => {
  const chunks = chunkWords(estimateTimings("J'ai reçu un SMS envoyé depuis mon propre numéro. Il disait : « Ne prends pas le bus. » Puis rien."));
  for (const c of chunks) assert.ok(c.text.split(" ").length <= 3, c.text);
  const texts = chunks.map((c) => c.text);
  assert.ok(texts.some((t) => t.endsWith("numéro.")));
  // La ponctuation française isolée reste collée à son mot.
  assert.ok(!texts.some((t) => /^[»:]/.test(t)), texts.join(" | "));
  assert.ok(texts.some((t) => t.includes("« Ne")));
  assert.ok(texts.some((t) => t.endsWith("bus. »")));
});

test("chaque plan démarre sur le premier mot de sa narration", async () => {
  const plan = await loadDemoStory();
  const words = estimateTimings(narrationText(plan.shots.map((s) => s.narration)));
  const props = buildTimeline({ plan, words, backgrounds: new Map(), fps: 30, width: 1080, height: 1920, voice: null, music: null });
  assert.equal(props.shots.length, plan.shots.length);
  assert.equal(props.shots[0].from, 0);
  // Les plans se suivent sans trou ni chevauchement et couvrent toute la vidéo.
  for (let i = 1; i < props.shots.length; i++) {
    const prev = props.shots[i - 1];
    assert.equal(prev.from + prev.durationInFrames, props.shots[i].from);
  }
  const last = props.shots[props.shots.length - 1];
  assert.equal(last.from + last.durationInFrames, props.durationInFrames);
  // Le 3e plan commence au mot « J'ai » de « J'ai cru à une blague. »
  const firstTwo = plan.shots.slice(0, 2).map((s) => s.narration).join(" ").split(/\s+/).length;
  assert.equal(props.shots[2].from, Math.round(words[firstTwo].start * 30));
});

test("l'histoire de démo respecte le schéma : chute, morale, lieux et personnages connus", async () => {
  const plan = await loadDemoStory();
  assert.ok(StoryPlan.safeParse(plan).success);
  assert.ok(plan.twist.length > 10 && plan.moral.length > 10);
  const chars = new Set(plan.characters.map((c) => c.id));
  const locs = new Set(plan.locations.map((l) => l.id));
  for (const s of plan.shots) {
    for (const c of s.cast) assert.ok(chars.has(c.id), c.id);
    if (s.location_id) assert.ok(locs.has(s.location_id), s.location_id);
    if (s.insert) assert.equal(s.cast.length, 0);
  }
});

test("sanitizePlan retire les personnages inconnus et l'orateur absent", async () => {
  const plan = await loadDemoStory();
  const broken = structuredClone(plan);
  broken.shots[0].cast.push({ id: "fantome", position: "left", action: "idle", emotion: "neutral", facing: "front", prop: "none" });
  broken.shots[0].speaker_id = "fantome";
  broken.shots[0].location_id = "nulle-part";
  const fixed = sanitizePlan(broken);
  assert.ok(!fixed.shots[0].cast.some((c) => c.id === "fantome"));
  assert.equal(fixed.shots[0].speaker_id, null);
  assert.equal(fixed.shots[0].location_id, plan.locations[0].id);
});

test("la bouche ne bouge que pendant les mots de l'orateur, la musique baisse sous la voix", async () => {
  const plan = await loadDemoStory();
  const words = estimateTimings(narrationText(plan.shots.map((s) => s.narration)));
  const props = buildTimeline({ plan, words, backgrounds: new Map(), fps: 30, width: 1080, height: 1920, voice: null, music: null });
  const talking = props.shots.filter((s) => s.speakerId);
  assert.ok(talking.length > 0);
  for (const s of talking) {
    assert.ok(s.speech.length > 0);
    for (const [a, b] of s.speech) assert.ok(a >= -1 && b <= s.durationInFrames + 1 && a <= b);
  }
  assert.ok(props.shots.filter((s) => !s.speakerId).every((s) => s.speech.length === 0));
  const spans = voiceSpans(words, 30);
  assert.ok(spans.length > 1 && spans.every(([a, b]) => b >= a));
});

test("un riser démarre avant le plan pour culminer sur la coupe", async () => {
  const plan = await loadDemoStory();
  const words = estimateTimings(narrationText(plan.shots.map((s) => s.narration)));
  const i = plan.shots.findIndex((s) => s.sfx === "riser");
  const props = buildTimeline({
    plan, words, backgrounds: new Map(), fps: 30, width: 1080, height: 1920, voice: null, music: null,
    sfxFiles: { riser: { file: "sfx/riser.ogg", lead: 2 } },
  });
  const cue = props.sfx.find((c) => c.file === "sfx/riser.ogg")!;
  assert.equal(cue.from, props.shots[i].from - 1 - 60);
});

test("les phrases trop courtes pour la voix locale sont collées à leur voisine, sans perdre de mot", async () => {
  const { splitSentences } = await import("../src/pipeline/voice.js");
  const text = "Payé d'avance. M. » M. Comme Marion. Mon ex. J'ai appelé direct.";
  const parts = splitSentences(text);
  assert.ok(parts.every((p) => p.split(/\s+/).length >= 3), parts.join(" | "));
  assert.equal(parts.join(" "), text);
});
