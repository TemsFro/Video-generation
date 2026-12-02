import "dotenv/config";
import os from "node:os";
import path from "node:path";

const env = (name: string, fallback = "") => process.env[name]?.trim() || fallback;

/**
 * Fournisseur de chaque étape. « auto » garde le comportement d'origine :
 * l'API payante si sa clé est présente, sinon le mode démo.
 */
export const STORY_PROVIDERS = ["auto", "claude-api", "claude-code", "ollama", "demo"] as const;
export const IMAGE_PROVIDERS = ["auto", "gemini", "comfyui", "demo"] as const;
export const VOICE_PROVIDERS = ["auto", "elevenlabs", "local", "demo"] as const;
export const MUSIC_PROVIDERS = ["auto", "library", "acestep", "heygen", "none"] as const;

function pick<T extends readonly string[]>(name: string, allowed: T): T[number] {
  const value = env(name, "auto");
  if (!allowed.includes(value)) {
    throw new Error(`${name}=${value} inconnu. Valeurs possibles : ${allowed.join(", ")}`);
  }
  return value as T[number];
}

export const readProviders = () => ({
  story: pick("STORY_PROVIDER", STORY_PROVIDERS),
  images: pick("IMAGE_PROVIDER", IMAGE_PROVIDERS),
  voice: pick("VOICE_PROVIDER", VOICE_PROVIDERS),
  music: pick("MUSIC_PROVIDER", MUSIC_PROVIDERS),
});

export const local = {
  /** Claude Code (`claude -p`) : utilise l'abonnement Claude Pro/Max au lieu de l'API. */
  claudeBin: env("CLAUDE_CODE_BIN", "claude"),
  claudeCodeModel: env("CLAUDE_CODE_MODEL", "opus"),
  ollamaUrl: env("OLLAMA_URL", "http://127.0.0.1:11434"),
  ollamaModel: env("OLLAMA_MODEL", "qwen3:30b-a3b"),
  comfyUrl: env("COMFYUI_URL", "http://127.0.0.1:8188"),
  /** Workflows ComfyUI au format API, avec des balises {{PROMPT}}, {{IMAGE1}}… remplacées par la pipeline. */
  /** Décors vides (texte → image). COMFYUI_SHEET_WORKFLOW reste accepté pour les anciens .env. */
  comfyBackgroundWorkflow: env("COMFYUI_BACKGROUND_WORKFLOW", env("COMFYUI_SHEET_WORKFLOW", "workflows/flux-kontext-text2img.json")),
  comfyMusicWorkflow: env("COMFYUI_MUSIC_WORKFLOW", "workflows/ace-step-music.json"),
  python: env("LOCAL_PYTHON", process.platform === "win32" ? "python" : "python3"),
  /** Optionnel : un extrait audio (wav, 10 s environ) de la voix à cloner avec Chatterbox. */
  voiceSample: env("LOCAL_VOICE_SAMPLE"),
  /** Lanceur du CLI HyperFrames (skill hyperframes) : sert à chercher une musique dans le catalogue HeyGen (MUSIC_PROVIDER=heygen). */
  hyperframesCli: env("HYPERFRAMES_CLI", path.join(os.homedir(), ".agents", "skills", "hyperframes", "scripts", "plugin-cli.mjs")),
};

export const config = {
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",
  claudeModel: process.env.CLAUDE_MODEL || "claude-opus-5-5",
  elevenKey: process.env.ELEVENLABS_API_KEY || "",
  elevenVoice: process.env.ELEVENLABS_VOICE_ID || "",
  elevenModel: process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2",
  geminiKey: process.env.GEMINI_API_KEY || "",
  geminiImageModel: process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image",
  browserExecutable: process.env.REMOTION_BROWSER_EXECUTABLE || null,
  video: { width: 1080, height: 1920, fps: 30 },
  /** Débit de parole utilisé pour estimer la longueur du script et les timings en mode démo. */
  wordsPerSecond: 2.6,
  /** Débit mesuré des voix locales (Chatterbox + références LibriVox), plus posé qu'ElevenLabs. */
  localWordsPerSecond: 2.3,
};

/**
 * Style des décors générés par IA. Les décors sont VIDES : les personnages sont des rigs vectoriels
 * animés par Remotion, posés par-dessus, ce qui garantit le même héros dans tous les plans.
 */
export const BACKGROUND_STYLE = [
  "Vertical 9:16 background plate for a 2D cartoon animation.",
  "Semi-realistic 3D-rendered environment that looks like a modern game engine scene:",
  "soft global illumination, slightly low-poly furniture and buildings, clean surfaces, believable French everyday place.",
  "Eye-level camera at the height of a standing child, the floor clearly visible in the lower third of the frame,",
  "open empty floor space in the middle of the frame where characters will stand.",
  "Absolutely no people, no characters, no animals, no text, no letters, no logos, no watermark.",
].join(" ");
