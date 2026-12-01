import { readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { local } from "../config.js";

/**
 * Petit client pour l'API HTTP de ComfyUI (https://docs.comfy.org).
 * Les workflows sont des fichiers JSON au « format API » (Workflow > Export (API) dans ComfyUI)
 * où certaines valeurs sont des balises : "{{PROMPT}}", "{{IMAGE1}}", "{{SEED}}"…
 */

type Vars = Record<string, string | number>;

/** Remplace les balises {{NOM}} du workflow. Une valeur qui est exactement une balise garde le type (nombre). */
export function fillWorkflow(workflow: unknown, vars: Vars): unknown {
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      const whole = v.match(/^\{\{(\w+)\}\}$/);
      if (whole && whole[1] in vars) return vars[whole[1]];
      return v.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(workflow);
}

async function call(pathname: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${local.comfyUrl}${pathname}`, init).catch((e) => {
    throw new Error(`ComfyUI injoignable sur ${local.comfyUrl} (${e.message}). Lance ComfyUI ou règle COMFYUI_URL.`);
  });
  if (!res.ok) throw new Error(`ComfyUI ${pathname} ${res.status} : ${(await res.text()).slice(0, 500)}`);
  return res;
}

/** Envoie une image locale dans le dossier input/ de ComfyUI et renvoie le nom à utiliser dans LoadImage. */
export async function uploadImage(file: string): Promise<string> {
  const form = new FormData();
  form.append("image", new Blob([await readFile(file)], { type: "image/png" }), path.basename(file));
  form.append("overwrite", "true");
  const json: any = await (await call("/upload/image", { method: "POST", body: form })).json();
  return json.subfolder ? `${json.subfolder}/${json.name}` : json.name;
}

/** Lance un workflow, attend la fin et renvoie le premier fichier produit (image ou audio). */
export async function runWorkflow(workflowFile: string, vars: Vars, timeoutMs = 30 * 60_000): Promise<{ data: Buffer; filename: string }> {
  const template = JSON.parse(await readFile(path.resolve(workflowFile), "utf8"));
  const prompt = fillWorkflow(template, vars);
  const clientId = randomUUID();
  const queued: any = await (
    await call("/prompt", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt, client_id: clientId }),
    })
  ).json();
  const id: string = queued.prompt_id;

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1500));
    const history: any = await (await call(`/history/${id}`)).json();
    const entry = history[id];
    if (!entry) continue;
    if (entry.status?.status_str === "error") {
      const msg = entry.status.messages?.find((m: any) => m[0] === "execution_error")?.[1];
      throw new Error(`ComfyUI : le workflow ${workflowFile} a échoué${msg ? ` (${msg.node_type} : ${msg.exception_message})` : ""}`);
    }
    for (const output of Object.values<any>(entry.outputs ?? {})) {
      const file = output.images?.[0] ?? output.audio?.[0];
      if (!file) continue;
      const qs = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder ?? "", type: file.type ?? "output" });
      const data = Buffer.from(await (await call(`/view?${qs}`)).arrayBuffer());
      return { data, filename: file.filename };
    }
    if (entry.status?.completed) throw new Error(`ComfyUI : le workflow ${workflowFile} n'a produit aucun fichier`);
  }
  throw new Error(`ComfyUI : délai dépassé pour ${workflowFile}`);
}

/** Décharge les modèles de la VRAM (utile entre les images et la musique). */
export async function freeMemory() {
  await call("/free", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ unload_models: true, free_memory: true }),
  }).catch(() => undefined);
}
