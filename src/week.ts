import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { local } from "./config.js";
import { FORMAT_SPECS, parseFormat, parseStyle, type Format, type Style } from "./formats.js";
import { generate, slug } from "./generate.js";

/**
 * Génère d'un coup les vidéos de la semaine (une par jour) et les range dans a-poster/, prêtes à publier :
 * la vidéo, la légende à copier, et une fiche avec les sources et les rappels de publication.
 *
 * Le programme de la semaine vient de planning.json s'il existe (voir planning.example.json), sinon de la
 * rotation par défaut ci-dessous. Les titres déjà publiés (a-poster/historique.json) sont donnés à Claude
 * pour éviter les doublons.
 */

type Slot = { format: Format; style?: Style; brief?: string; seconds?: number };

const DEFAULT_WEEK: Slot[] = [
  { format: "blague" },
  { format: "histoire_vraie" },
  { format: "fantastique" },
  { format: "anecdote" },
  { format: "blague", style: "cartoon" },
  { format: "histoire_inventee" },
  { format: "histoire_vraie", style: "cutout" },
];

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const POST_DIR = path.resolve("a-poster");
const HISTORY = path.join(POST_DIR, "historique.json");

type HistoryEntry = { date: string; format: string; title: string; topic: string; folder: string };

/** Lundi prochain (ou aujourd'hui si on est lundi). */
function nextMonday(from = new Date()): Date {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const add = (8 - d.getDay()) % 7;
  d.setDate(d.getDate() + add);
  return d;
}

const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

async function loadPlanning(file: string | undefined): Promise<Slot[]> {
  const f = path.resolve(file ?? "planning.json");
  if (!existsSync(f)) return DEFAULT_WEEK;
  const raw: any[] = JSON.parse(await readFile(f, "utf8"));
  return raw.map((r, i) => {
    const format = parseFormat(r.format);
    if (!format) throw new Error(`${path.basename(f)}, jour ${i + 1} : format inconnu « ${r.format} »`);
    return { format, style: parseStyle(r.style) ?? undefined, brief: r.brief || undefined, seconds: r.seconds ? Number(r.seconds) : undefined };
  });
}

/**
 * ComfyUI éteint : décors vectoriels et musique du catalogue HeyGen plutôt qu'un échec
 * (la pipeline ne lance jamais ComfyUI elle-même).
 */
async function checkComfy() {
  const usesComfy = process.env.IMAGE_PROVIDER === "comfyui" || process.env.MUSIC_PROVIDER === "acestep";
  if (!usesComfy) return;
  const ok = await fetch(`${local.comfyUrl}/system_stats`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok).catch(() => false);
  if (ok) return;
  if (process.env.IMAGE_PROVIDER === "comfyui") {
    console.log("ComfyUI injoignable : décors vectoriels pour toute la semaine.");
    process.env.IMAGE_PROVIDER = "demo";
  }
  if (process.env.MUSIC_PROVIDER === "acestep") {
    const heygen = existsSync(local.hyperframesCli);
    console.log(`ComfyUI injoignable : musique ${heygen ? "du catalogue HeyGen" : "de assets/music/"} à la place d'ACE-Step.`);
    process.env.MUSIC_PROVIDER = heygen ? "heygen" : "library";
  }
}

function postText(caption: string, sources: { title: string; url: string }[]): string {
  return sources.length ? `${caption}\n\nSources : ${sources.map((s) => s.url).join(" ")}` : caption;
}

async function main() {
  const { values } = parseArgs({
    options: {
      start: { type: "string" },
      days: { type: "string" },
      planning: { type: "string" },
      demo: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    return console.log(`Usage : npm run week -- [--start 2026-12-07] [--days 7] [--planning planning.json] [--demo]

Génère une vidéo par jour à partir de --start (défaut : lundi prochain) et range tout dans a-poster/.
Le programme vient de planning.json s'il existe (copie planning.example.json), sinon d'une rotation par défaut.`);
  }

  await checkComfy();
  const planning = await loadPlanning(values.planning);
  const days = Number(values.days ?? planning.length);
  const start = values.start ? new Date(`${values.start}T12:00:00`) : nextMonday();
  await mkdir(POST_DIR, { recursive: true });
  const history: HistoryEntry[] = existsSync(HISTORY) ? JSON.parse(await readFile(HISTORY, "utf8")) : [];

  const summary: string[] = [`# Semaine du ${isoDate(start)}`, ""];
  const failures: string[] = [];
  for (let i = 0; i < days; i++) {
    const slot = planning[i % planning.length];
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    const day = `${isoDate(date)}-${DAYS[date.getDay()]}`;
    const spec = FORMAT_SPECS[slot.format];
    console.log(`\n══ ${day} : ${spec.label}${slot.brief ? ` (consigne : ${slot.brief.slice(0, 60)})` : ""} ══`);

    let result;
    for (let attempt = 1; attempt <= 2 && !result; attempt++) {
      try {
        result = await generate({
          format: slot.format,
          style: slot.style,
          brief: slot.brief,
          seconds: slot.seconds,
          demo: values.demo,
          avoid: history.slice(-40).map((h) => `${h.title} (${h.topic})`),
        });
      } catch (err) {
        console.error(`  échec (essai ${attempt}/2) : ${err instanceof Error ? err.message : err}`);
      }
    }
    if (!result?.video) {
      failures.push(day);
      summary.push(`## ${day} — ${spec.label}`, "", "**Échec** : relance ce jour avec `npm run generate -- --format " + slot.format + "`.", "");
      continue;
    }

    const { plan, dir, video } = result;
    const folder = path.join(POST_DIR, `${day}-${slot.format}-${slug(plan.title)}`);
    await mkdir(folder, { recursive: true });
    await copyFile(video, path.join(folder, "video.mp4"));
    const text = postText(plan.caption, plan.sources);
    await writeFile(path.join(folder, "legende.txt"), text + "\n");
    const fiche = [
      `Titre : ${plan.title}`,
      `Format : ${spec.label} · style ${plan.style || "cartoon"}`,
      `Accroche : ${plan.hook}`,
      `Chute : ${plan.twist}`,
      plan.moral ? `Morale : ${plan.moral}` : "",
      plan.sources.length ? `\nSources (à vérifier avant de publier) :\n${plan.sources.map((s) => `- ${s.title} — ${s.url}`).join("\n")}` : "",
      `\nAvant de publier :`,
      `- Active « Contenu généré par l'IA » dans les paramètres de la publication (obligatoire sur TikTok pour ce type de vidéo).`,
      spec.research ? `- Vérifie rapidement les faits avec les sources ci-dessus.` : `- C'est une fiction : la légende doit le laisser comprendre.`,
      `- Run complet (plan, voix, crédits) : ${dir}`,
    ]
      .filter((l) => l !== "")
      .join("\n");
    await writeFile(path.join(folder, "fiche.txt"), fiche + "\n");
    if (existsSync(path.join(dir, "credits.txt"))) await copyFile(path.join(dir, "credits.txt"), path.join(folder, "credits.txt"));

    history.push({ date: isoDate(date), format: slot.format, title: plan.title, topic: plan.topic, folder: path.basename(folder) });
    await writeFile(HISTORY, JSON.stringify(history, null, 1));
    summary.push(`## ${day} — ${spec.label} : ${plan.title}`, "", "```", text, "```", "", `Dossier : \`${path.basename(folder)}\``, "");
    console.log(`  → ${folder}`);
  }

  const summaryFile = path.join(POST_DIR, `semaine-${isoDate(start)}.md`);
  await writeFile(summaryFile, summary.join("\n"));
  console.log(`\nSemaine prête : ${summaryFile}${failures.length ? `\nÉchecs : ${failures.join(", ")}` : ""}`);
  if (failures.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
