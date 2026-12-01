import "dotenv/config";

const env = (name: string, fallback = "") => process.env[name]?.trim() || fallback;

/**
 * Fournisseur de chaque étape. « auto » garde le comportement d'origine :
 * l'API payante si sa clé est présente, sinon le mode démo.
 */
export const STORY_PROVIDERS = ["auto", "claude-api", "claude-code", "ollama", "demo"] as const;
export const IMAGE_PROVIDERS = ["auto", "gemini", "comfyui", "demo"] as const;
export const VOICE_PROVIDERS = ["auto", "elevenlabs", "local", "demo"] as const;
export const MUSIC_PROVIDERS = ["auto", "library", "acestep", "none"] as const;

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
  comfySheetWorkflow: env("COMFYUI_SHEET_WORKFLOW", "workflows/flux-kontext-text2img.json"),
  comfyShotWorkflow: env("COMFYUI_SHOT_WORKFLOW", "workflows/flux-kontext-ref.json"),
  comfyShot2Workflow: env("COMFYUI_SHOT2_WORKFLOW", "workflows/flux-kontext-ref2.json"),
  comfyMusicWorkflow: env("COMFYUI_MUSIC_WORKFLOW", "workflows/ace-step-music.json"),
  python: env("LOCAL_PYTHON", process.platform === "win32" ? "python" : "python3"),
  /** Optionnel : un extrait audio (wav, 10 s environ) de la voix à cloner avec Chatterbox. */
  voiceSample: env("LOCAL_VOICE_SAMPLE"),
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
};

/** Style visuel commun à toutes les images : la « technique » de la vidéo de référence. */
export const VISUAL_STYLE = [
  "Vertical 9:16 frame for a TikTok story video.",
  "Characters are flat 2D cartoon drawings: thick dark-purple outlines, round heads, big round white eyes with small pupils,",
  "rosy freckled cheeks, simple tube limbs, minimal shading, expressive faces.",
  "They are composited into a semi-realistic 3D-rendered environment that looks like a modern game engine scene:",
  "soft global illumination, slightly low-poly furniture and buildings, believable French everyday places.",
  "Cinematic framing, shallow depth of field, no borders, no watermark, no subtitles.",
  "Any visible text must be in French and spelled exactly as given.",
].join(" ");
