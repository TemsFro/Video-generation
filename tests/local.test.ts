import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { splitSentences, wordsFromChunks, narrationText, voiceLines } from "../src/pipeline/voice.js";
import { StoryPlan } from "../src/types.js";
import { fillWorkflow } from "../src/pipeline/comfyui.js";
import { extractJson, loadDemoStory, storyJsonSchema } from "../src/pipeline/story.js";

test("splitSentences coupe aux fins de phrase sans perdre ni couper de mot", async () => {
  const text = "Il disait : « Ne prends pas le bus. » Puis rien. Pourquoi moi ? J'ai attendu…";
  const sentences = splitSentences(text);
  // Les phrases de moins de 3 mots sont collées à leur voisine (Chatterbox bute sur les textes trop courts).
  assert.deepEqual(sentences, ["Il disait : « Ne prends pas le bus. »", "Puis rien. Pourquoi moi ? J'ai attendu…"]);
  const plan = await loadDemoStory();
  const full = narrationText(plan.shots.map((s) => s.narration));
  assert.equal(splitSentences(full).join(" "), full.split(/\s+/).join(" "));
});

test("wordsFromChunks garde un timing par mot et comble les mots non alignés", () => {
  const words = wordsFromChunks([
    {
      text: "J'ai 3 chats.",
      start: 0,
      end: 2,
      words: [
        { word: "J'ai", start: 0.1, end: 0.4 },
        { word: "3", start: null, end: null },
        { word: "chats.", start: 1.0, end: 1.6 },
      ],
    },
    // Nombre de mots différent : répartition régulière sur la phrase.
    { text: "Puis rien.", start: 2.5, end: 3.5, words: [{ word: "Puisrien.", start: 2.6, end: 3.4 }] },
  ]);
  assert.deepEqual(words.map((w) => w.word), ["J'ai", "3", "chats.", "Puis", "rien."]);
  assert.ok(Math.abs(words[1].start - 0.4) < 1e-9 && Math.abs(words[1].end - 1.0) < 1e-9);
  assert.ok(Math.abs(words[3].start - 2.5) < 1e-9 && Math.abs(words[4].end - 3.5) < 1e-9);
  for (let i = 1; i < words.length; i++) assert.ok(words[i].start >= words[i - 1].start);
});

test("fillWorkflow remplace les balises et garde les nombres", async () => {
  for (const f of ["flux-kontext-text2img", "ace-step-music"]) {
    const wf: any = JSON.parse(await readFile(`workflows/${f}.json`, "utf8"));
    const filled = JSON.stringify(
      fillWorkflow(wf, { PROMPT: "a cat", SEED: 42, STEPS: 20, WIDTH: 768, HEIGHT: 1344, IMAGE1: "a.png", IMAGE2: "b.png", TAGS: "piano", SECONDS: 90 }),
    );
    assert.ok(!filled.includes("{{"), `${f} : balise non remplacée`);
  }
  const out: any = fillWorkflow({ a: { inputs: { seed: "{{SEED}}", text: "x {{PROMPT}} y" } } }, { SEED: 7, PROMPT: "chat" });
  assert.equal(out.a.inputs.seed, 7);
  assert.equal(out.a.inputs.text, "x chat y");
});

test("extractJson lit un JSON entouré de texte, et le schéma du plan est exportable", () => {
  assert.deepEqual(extractJson('Voici :\n```json\n{"a": {"b": 1}}\n```\nBonne vidéo'), { a: { b: 1 } });
  const schema: any = storyJsonSchema();
  assert.equal(schema.type, "object");
  assert.ok(schema.required.includes("shots"));
});

test("voiceLines : narration par la voix du héros, répliques par la voix de qui parle, sans perdre de mot", async () => {
  const demo = await loadDemoStory();
  const look = demo.characters[0].look;
  const plan = StoryPlan.parse({
    ...demo,
    characters: [
      { id: "lea", name: "Léa", look, voice: "woman" },
      { id: "papy", name: "Papy", look, voice: "old_man" },
    ],
    shots: [
      { ...demo.shots[0], cast: [], speaker_id: null, narration: "Mon grand-père m'a regardée. Il a dit :" },
      { ...demo.shots[0], cast: [{ id: "papy", position: "center", action: "talk", emotion: "angry", facing: "front", prop: "none" }], speaker_id: "papy", narration: "« Ne touche pas à ce parapluie ! »" },
      { ...demo.shots[0], cast: [], speaker_id: null, narration: "Je l'ai ouvert quand même. « Oups. »" },
    ],
  });
  const lines = voiceLines(plan);
  assert.equal(lines.map((l) => l.text).join(" "), narrationText(plan.shots.map((s) => s.narration)));
  const papy = lines.find((l) => l.text.includes("parapluie"))!;
  assert.equal(papy.voice, "old_man");
  assert.ok(papy.exaggeration > 0.6, "réplique en colère : plus expressive");
  assert.equal(lines[0].voice, "woman");
  // « Oups. » sans speaker_id : lue par le héros, et collée à la phrase d'avant (trop courte seule).
  assert.ok(lines.every((l) => l.voice !== "man"));
});
