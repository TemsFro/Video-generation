import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { FORMATS, FORMAT_SPECS, STYLES, parseFormat, parseStyle, type Format } from "./formats.js";
import { generate } from "./generate.js";

const HELP = `Usage : npm run generate -- [options]

  --format <f>      ${FORMATS.join(" | ")} (défaut fantastique)
  --style <s>       ${STYLES.join(" | ")} (défaut : celui du format)
  --brief "..."     Consigne libre : une idée, une blague à adapter, un sujet, un lien vers un article
  --seconds 60      Durée de la voix off (défaut : celle du format)
  --demo            Tout en mode démo, sans aucune clé API
  --resume <dossier> Reprend un run existant : réutilise plan.json et les fichiers déjà générés
  --no-render       S'arrête avant le rendu vidéo (utile pour relire plan.json)

Formats :
${FORMATS.map((f) => `  ${f.padEnd(18)} ${FORMAT_SPECS[f].label}, ~${FORMAT_SPECS[f].seconds} s, style ${FORMAT_SPECS[f].style}${FORMAT_SPECS[f].research ? ", faits vérifiés sur le web" : ""}`).join("\n")}

Le fournisseur de chaque étape se choisit dans .env :
  STORY_PROVIDER  claude-api | claude-code | ollama | demo
  IMAGE_PROVIDER  gemini | comfyui | demo
  VOICE_PROVIDER  elevenlabs | local | demo
  MUSIC_PROVIDER  library | acestep | heygen | none

Une semaine de vidéos d'un coup : npm run week
`;

async function main() {
  const { values } = parseArgs({
    options: {
      format: { type: "string" },
      style: { type: "string" },
      brief: { type: "string" },
      topic: { type: "string" }, // ancien nom de --brief
      seconds: { type: "string" },
      demo: { type: "boolean", default: false },
      resume: { type: "string" },
      "no-render": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) return console.log(HELP);

  let format: Format | null = parseFormat(values.format);
  if (values.format && !format) throw new Error(`Format inconnu : ${values.format}. Choix : ${FORMATS.join(", ")}`);
  if (!format && values.resume) {
    const plan = JSON.parse(await readFile(path.join(path.resolve(values.resume), "plan.json"), "utf8"));
    format = parseFormat(plan.format);
  }
  const style = parseStyle(values.style);
  if (values.style && !style) throw new Error(`Style inconnu : ${values.style}. Choix : ${STYLES.join(", ")}`);

  await generate({
    format: format ?? "fantastique",
    style: style ?? undefined,
    brief: values.brief ?? values.topic,
    seconds: values.seconds ? Number(values.seconds) : undefined,
    demo: values.demo,
    resume: values.resume,
    noRender: values["no-render"],
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
