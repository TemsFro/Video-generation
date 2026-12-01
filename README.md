# Video generation

Pipeline qui fabrique automatiquement des vidéos verticales **« story time »** (TikTok, Reels, Shorts) : un narrateur raconte une histoire à la première personne, illustrée par des personnages 2D en dessin plat posés dans des décors 3D, avec des sous-titres mot par mot.

Le sujet, le script, le découpage en plans, les images et la voix sont générés par IA. Le montage est fait par code avec [Remotion](https://www.remotion.dev/).

## Comment ça marche

| Étape | Outil | Ce qui sort |
|---|---|---|
| 1. Histoire | Claude (API ou Claude Code), ou Ollama | `plan.json` : titre, accroche, personnages, ~1 plan toutes les 3 s (narration, prompt image, mouvement de caméra), légende de publication |
| 2. Images | Nano Banana (Gemini), ou FLUX Kontext dans ComfyUI | une fiche de référence par personnage, puis une image 9:16 par plan avec les fiches en référence pour garder le même héros |
| 3. Voix | ElevenLabs, ou Chatterbox + WhisperX | `voice.mp3`/`voice.wav` + `words.json` (timing de chaque mot) |
| 4. Musique | fichiers de `assets/music/`, ou ACE-Step dans ComfyUI | musique de fond mixée sous la voix |
| 5. Rendu | Remotion | `video.mp4` en 1080×1920, 30 fps : zoom ou panoramique lent sur chaque image, coupe franche au rythme de la voix, sous-titres de 1 à 3 mots |

Chaque run écrit tout dans `output/<date>-<titre>/`. Un run peut être repris (`--resume`) : les images et la voix déjà générées ne sont pas refaites.

## Installation

```bash
npm install
cp .env.example .env   # puis remplis les clés
```

Il faut Node 20 ou plus. Remotion télécharge son propre Chrome au premier rendu. Si le réseau l'en empêche, indique un Chrome déjà installé avec `REMOTION_BROWSER_EXECUTABLE`.

## Utilisation

```bash
# Démo sans aucune clé : histoire d'exemple, images de remplacement, pas de voix
npm run demo

# Vraie vidéo, sujet choisi par Claude
npm run generate

# Sujet imposé et durée de la voix off (la vidéo de référence fait ~180 s)
npm run generate -- --topic "une lettre arrivée avec 30 ans de retard" --seconds 120

# Relire le plan avant de payer les images et la voix, puis reprendre
npm run generate -- --no-render
npm run generate -- --resume output/<dossier>

# Prévisualiser et ajuster la composition dans le navigateur
npm run studio
```

Chaque étape passe en mode démo si sa clé manque, ce qui permet de tester l'histoire avec Claude seul, par exemple. Le fournisseur de chaque étape se choisit dans `.env` (`STORY_PROVIDER`, `IMAGE_PROVIDER`, `VOICE_PROVIDER`, `MUSIC_PROVIDER`) : voir la section suivante.

## Tout en local (gratuit)

Chaque étape peut tourner sans API payante. Réglages prévus pour une carte NVIDIA de 12 Go de VRAM (RTX 3080 Ti) et 32 Go de RAM. Les modèles passent **l'un après l'autre** : Ollama se décharge après l'histoire, ComfyUI vide la VRAM après les images et après la musique.

```env
STORY_PROVIDER=claude-code   # ou ollama
IMAGE_PROVIDER=comfyui
VOICE_PROVIDER=local
MUSIC_PROVIDER=acestep       # ou library
```

### 1. Histoire

- **Claude Code** (`claude-code`, recommandé) : la pipeline lance `claude -p` avec le schéma du plan. L'usage compte dans ton abonnement Claude Pro/Max, sans crédits API. Installe [Claude Code](https://code.claude.com/docs) et connecte-toi une fois avec `claude`. La pipeline retire `ANTHROPIC_API_KEY` de l'environnement de Claude Code pour qu'il n'utilise pas l'API facturée.
- **Ollama** (`ollama`) : installe [Ollama](https://ollama.com), puis `ollama pull qwen3:30b-a3b`. Ce modèle MoE déborde un peu sur la RAM mais reste rapide. Plus léger et entièrement sur le GPU : `OLLAMA_MODEL=qwen3:14b`. La sortie est contrainte par le schéma JSON du plan. L'écriture est correcte mais un cran en dessous de Claude.

### 2. Images : FLUX.1 Kontext [dev] dans ComfyUI

1. Installe [ComfyUI](https://github.com/comfyanonymous/ComfyUI) (version récente) et le nœud [ComfyUI-GGUF](https://github.com/city96/ComfyUI-GGUF).
2. Télécharge les modèles :
   - `models/unet/flux1-kontext-dev-Q5_K_M.gguf` (dépôt Hugging Face `QuantStack/FLUX.1-Kontext-dev-GGUF` ; prends `Q4_K_M` si la VRAM sature)
   - `models/text_encoders/clip_l.safetensors` et `models/text_encoders/t5xxl_fp8_e4m3fn_scaled.safetensors` (dépôt `comfyanonymous/flux_text_encoders`)
   - `models/vae/ae.safetensors` (VAE de FLUX)
3. Lance ComfyUI (`python main.py`), il écoute sur `http://127.0.0.1:8188`.

La pipeline génère d'abord une fiche de référence par personnage, puis chaque plan en donnant à Kontext la fiche des personnages présents (2 au maximum par plan). Compte environ 30 à 90 s par image selon le nombre d'étapes (`COMFYUI_STEPS`, 20 par défaut). Les fichiers de `workflows/` sont des workflows ComfyUI au format API : tu peux les ouvrir, les modifier (noms de modèles, LoRA, taille) ou en exporter d'autres (*Workflow > Export (API)*) en gardant les balises `{{PROMPT}}`, `{{IMAGE1}}`, `{{IMAGE2}}`, `{{SEED}}`, `{{STEPS}}`, `{{WIDTH}}`, `{{HEIGHT}}`.

La cohérence des personnages est bonne mais moins fiable qu'avec Nano Banana : relis les images après `--no-render`, supprime celles qui ne vont pas et relance avec `--resume`, seules les images manquantes sont refaites.

### 3. Voix : Chatterbox Multilingual + WhisperX

Dans un environnement Python 3.11 séparé, avec PyTorch CUDA :

```bash
python -m venv venv
venv\Scripts\activate            # Windows (source venv/bin/activate sous Linux/macOS)
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124
pip install -r local/requirements.txt
```

Puis indique ce Python dans `.env` avec `LOCAL_PYTHON`. Le script `local/voice.py` synthétise la narration phrase par phrase avec [Chatterbox](https://github.com/resemble-ai/chatterbox) (licence MIT, français), puis [WhisperX](https://github.com/m-bain/whisperX) aligne le texte connu sur l'audio pour obtenir le timing de chaque mot. Pour cloner une voix, mets un extrait wav propre d'environ 10 s dans `LOCAL_VOICE_SAMPLE`.

### 4. Musique : ACE-Step dans ComfyUI

Télécharge `ace_step_v1_3.5b.safetensors` (dépôt `Comfy-Org/ACE-Step_ComfyUI_repackaged`) dans `models/checkpoints/`. La pipeline génère un morceau instrumental de la durée de la voix (240 s au maximum, puis il boucle) à partir de l'ambiance choisie dans le plan.

## Coût indicatif

Avec les APIs, pour une vidéo de 90 s (~30 plans) : environ 1 à 1,50 $ (Claude ~0,15 $, ~32 images Nano Banana ~1,20 $, voix ElevenLabs selon l'abonnement). Pour 3 min, compter 2 à 3 $. En local, c'est gratuit, mais plus lent : de l'ordre d'une heure de calcul pour une vidéo de 3 min sur une RTX 3080 Ti, surtout pour les images.

## Personnaliser

- **Style visuel** : `VISUAL_STYLE` dans `src/config.ts`.
- **Règles d'écriture et de découpage** : le prompt système dans `src/pipeline/story.ts`.
- **Mouvements de caméra** : `MOVES` dans `remotion/KenBurnsShot.tsx`.
- **Sous-titres** (taille, position, police) : `remotion/Caption.tsx`, et le découpage en morceaux dans `src/pipeline/timeline.ts`.
- **Voix** : `ELEVENLABS_VOICE_ID` (choisis une voix française jeune et posée) et les `voice_settings` dans `src/pipeline/voice.ts`.
- **Musique** : dépose des fichiers libres de droits dans `assets/music/`. Un fichier dont le nom contient un mot de l'ambiance choisie par Claude (ex. `piano-sombre.mp3`) est préféré.

## Tests

```bash
npm test
npm run typecheck
```

## Squelette Python (`videogen/`)

Le dépôt contient aussi le premier squelette en Python + FFmpeg (7 étapes interchangeables, config YAML, démo sans clé). Il n'est pas utilisé par la pipeline TypeScript ci-dessus.

```bash
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
videogen run -c config/demo.yaml --run-id demo   # vidéo dans runs/demo/video.mp4
pytest
```
