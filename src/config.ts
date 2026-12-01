import "dotenv/config";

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
