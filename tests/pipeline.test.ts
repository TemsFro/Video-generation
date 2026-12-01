import { test } from "node:test";
import assert from "node:assert/strict";
import { charsToWords, estimateTimings, narrationText } from "../src/pipeline/voice.js";
import { buildTimeline, chunkWords } from "../src/pipeline/timeline.js";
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
  const props = buildTimeline({ plan, words, images: plan.shots.map(() => null), fps: 30, width: 1080, height: 1920, voice: null, music: null });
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
