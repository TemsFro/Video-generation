# Video generation

Pipeline qui fabrique automatiquement des vidéos verticales **animées** (TikTok, Reels, Shorts) dans plusieurs formats : blagues en mini-sketch, histoires vraies vérifiées sur le web, anecdotes, histoires inventées, contes fantastiques. Chaque histoire a une vraie chute, jouée par des personnages 2D animés (ils marchent, parlent, clignent des yeux, pleurent, montrent du doigt) posés dans des décors. Sous-titres mot par mot, bruitages et musique qui baisse sous la voix.

Le sujet, le script, la mise en scène, les décors et la voix sont générés par IA. L'animation et le montage sont faits par code avec [Remotion](https://www.remotion.dev/).

## Comment ça marche

| Étape | Outil | Ce qui sort |
|---|---|---|
| 1. Histoire | Claude (API ou Claude Code), ou Ollama | `plan.json` : accroche, chute, morale, personnages (apparence paramétrée), lieux, et un plan toutes les 1,5 à 3 s avec cadrage, caméra, et pour chaque personnage sa position, son action, son émotion, son regard et l'objet qu'il tient |
| 2. Décors | Nano Banana (Gemini), ou FLUX dans ComfyUI, ou décors vectoriels | une image **vide** par lieu (3 à 6 par vidéo), réutilisée par tous les plans qui s'y passent |
| 3. Voix | ElevenLabs, ou Chatterbox + WhisperX | `voice.mp3`/`voice.wav` + `words.json` (timing de chaque mot) |
| 4. Musique | fichiers de `assets/music/`, ACE-Step dans ComfyUI, ou catalogue HeyGen | musique de fond, baissée automatiquement sous la voix |
| 5. Rendu | Remotion | `video.mp4` en 1080×1920, 30 fps |

### Pourquoi ce n'est plus un diaporama

- **Personnages = rigs vectoriels** (`remotion/Character.tsx`) : le même héros dans tous les plans, animé image par image. Marche, respiration, clignements, lip-sync calé sur les mots des répliques, 9 émotions (larmes, sueur, sourcils), gestes (montrer, saluer, mains sur le visage, haussement d'épaules, saut, hochement de tête), objet tenu en main.
- **Caméra virtuelle** (`remotion/Scene.tsx`) : cadrages large, moyen et gros plan avec flou d'arrière-plan, travellings avant et arrière, panoramiques, secousse, léger effet de profondeur.
- **Inserts vectoriels** (`remotion/Insert.tsx`) : affiche, téléphone, lettre, mot, journal, panneau, calendrier, photo, écran. Le texte est net et bien orthographié, le portrait est celui du vrai personnage.
- **Décors vides** : le générateur d'images ne dessine plus les personnages, il ne peut donc plus les déformer. Sans générateur, des décors vectoriels de secours sont choisis d'après la description du lieu (`remotion/Backdrop.tsx`).
- **Fantastique visible** (`remotion/Fx.tsx`) : paillettes, lumière surnaturelle, lévitation, temps figé (seul le héros bouge), réalité qui ondule, éclair d'apparition ; personnages fantômes, lumineux ou minuscules (`look.magic`).
- **Une voix par personnage** : la voix du héros lit la narration, chaque réplique entre guillemets est dite par la voix du personnage qui parle, plus ou moins expressive selon son émotion.
- **Histoires plus variées** : à chaque run, un objet du quotidien, un type de magie et un thème de morale sont tirés au hasard (`src/pipeline/story.ts`), et les clichés (rêve, boucle temporelle, fantôme qui était mort…) sont interdits.
- **Bruitages** : bibliothèque CC0 dans `assets/sfx/` (tirée du skill sound-effects), placés par le plan quand une cause est visible ; les crédits du run sont écrits dans `credits.txt`.

Chaque run écrit tout dans `output/<date>-<titre>/`. Un run peut être repris (`--resume`) : les décors et la voix déjà générés ne sont pas refaits.

## Installation

```bash
npm install
cp .env.example .env   # puis remplis les clés
```

Il faut Node 20 ou plus. Remotion télécharge son propre Chrome au premier rendu. Si le réseau l'en empêche, indique un Chrome déjà installé avec `REMOTION_BROWSER_EXECUTABLE`.

## Utilisation

```bash
# Démo sans aucune clé : histoire d'exemple, décors vectoriels, pas de voix
npm run demo

# Une vidéo : format, style et consigne libre au choix
npm run generate -- --format blague
npm run generate -- --format histoire_vraie --style cutout
npm run generate -- --format blague --brief "un client essaie de rendre un article à la caisse automatique"
npm run generate -- --format anecdote --brief "https://fr.wikipedia.org/wiki/Grande_émeu"

# Relire le plan avant la voix et le rendu, puis reprendre
npm run generate -- --format fantastique --no-render
npm run generate -- --resume output/<dossier>

# Toutes les options et les formats
npm run generate -- --help

# Prévisualiser et ajuster la composition dans le navigateur
npm run studio
```

### Formats

| `--format` | Contenu | Durée | Style par défaut |
|---|---|---|---|
| `blague` | Mini-sketch du quotidien avec une punchline, surtout des dialogues | ~35 s | `cutout` |
| `histoire_vraie` | Histoire réelle peu connue, **cherchée et vérifiée sur le web**, sources dans les crédits et la légende | ~75 s | `cartoon` |
| `anecdote` | « Le saviez-vous » réel et vérifié, raconté comme une mini-histoire | ~40 s | `cartoon` |
| `histoire_inventee` | Fiction réaliste à la première personne, chute et morale ; la légende dit que c'est une fiction | ~75 s | `cartoon` |
| `fantastique` | Conte moderne avec une seule règle magique, effets visibles | ~80 s | `cartoon` |

`--brief` accepte n'importe quelle consigne : une idée, une blague à adapter, un sujet, un lien vers un article (Claude le lit). Sans consigne, des ingrédients propres au format sont tirés au hasard. Les formats à faits réels demandent `STORY_PROVIDER=claude-code` (Claude y a accès à la recherche web, et à rien d'autre) ; un plan « vrai » sans aucune source est refusé.

Styles : `cartoon` (contours, animation fluide) et `cutout` (papier découpé : bord blanc de découpe, ombre de papier, grain, personnages animés par à-coups comme en stop-motion, caméra fluide).

### Une semaine de vidéos d'un coup

```bash
npm run week                         # 7 vidéos, à partir de lundi prochain
npm run week -- --start 2026-12-14   # autre semaine
npm run week -- --days 3             # seulement les 3 premiers jours
```

Le programme vient de `planning.json` s'il existe (copie `planning.example.json` et adapte : un objet par jour avec `format`, `style` et `brief` facultatifs), sinon d'une rotation par défaut (blague, histoire vraie, fantastique, anecdote, blague, histoire inventée, histoire vraie).

Tout arrive dans `a-poster/` : un dossier par jour avec `video.mp4`, `legende.txt` (à copier dans TikTok), `fiche.txt` (accroche, chute, sources à vérifier, rappels) et `credits.txt`, plus un récapitulatif `semaine-<date>.md`. Les titres publiés sont gardés dans `a-poster/historique.json` et donnés à Claude pour éviter les doublons. Un jour qui échoue deux fois n'arrête pas la semaine : il est signalé dans le récapitulatif.

Si ComfyUI est éteint, la semaine passe en décors vectoriels et prend la musique du catalogue HeyGen au lieu d'ACE-Step ; la pipeline ne lance jamais ComfyUI elle-même.

Pour publier : dans TikTok Studio (tiktok.com/tiktokstudio), importe chaque vidéo, colle la légende, active « Contenu généré par l'IA » et programme la date. Une semaine se programme en une seule fois.

Chaque étape passe en mode démo si sa clé manque. Le fournisseur de chaque étape se choisit dans `.env` (`STORY_PROVIDER`, `IMAGE_PROVIDER`, `VOICE_PROVIDER`, `MUSIC_PROVIDER`) : voir la section suivante.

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

### 2. Décors : FLUX.1 Kontext [dev] dans ComfyUI

1. Installe [ComfyUI](https://github.com/comfyanonymous/ComfyUI) (version récente) et le nœud [ComfyUI-GGUF](https://github.com/city96/ComfyUI-GGUF).
2. Télécharge les modèles :
   - `models/unet/flux1-kontext-dev-Q5_K_M.gguf` (dépôt Hugging Face `QuantStack/FLUX.1-Kontext-dev-GGUF` ; prends `Q4_K_M` si la VRAM sature)
   - `models/text_encoders/clip_l.safetensors` et `models/text_encoders/t5xxl_fp8_e4m3fn_scaled.safetensors` (dépôt `comfyanonymous/flux_text_encoders`)
   - `models/vae/ae.safetensors` (VAE de FLUX)
3. Lance ComfyUI (`python main.py`), il écoute sur `http://127.0.0.1:8188`.

La pipeline génère un décor vide par lieu (3 à 6 images par vidéo), avec le workflow `COMFYUI_BACKGROUND_WORKFLOW` (texte → image, `workflows/flux-kontext-text2img.json` par défaut). Compte environ 30 à 90 s par image selon le nombre d'étapes (`COMFYUI_STEPS`, 20 par défaut). Les fichiers de `workflows/` sont des workflows ComfyUI au format API : tu peux les modifier (noms de modèles, LoRA, taille) ou en exporter d'autres (*Workflow > Export (API)*) en gardant les balises `{{PROMPT}}`, `{{SEED}}`, `{{STEPS}}`, `{{WIDTH}}`, `{{HEIGHT}}`.

Relis les décors après `--no-render` (dossier `backgrounds/`), supprime ceux qui ne vont pas (une personne dessinée par erreur, du texte) et relance avec `--resume` : seuls les décors manquants sont refaits. ComfyUI éteint ou `IMAGE_PROVIDER=demo` : décors vectoriels.

### 3. Voix : Chatterbox + WhisperX

Sans voix de référence, Chatterbox parle français avec un accent étrange. `assets/voices/` contient une voix de référence par type de personnage (`man`, `woman`, `old_man`, `old_woman`, `boy`, `girl`, `creature`) : des extraits de 12 s de lecteurs LibriVox français (domaine public, détails dans `manifest.json`). Les voix d'enfant et de créature sont la voix « woman » montée de quelques demi-tons. Pour changer une voix, remplace le fichier par 10 à 15 s de parole propre (wav, une seule personne) ; les crédits sont écrits dans `credits.txt`.

La voix brute est gardée (`voice-raw.wav`) : supprimer `voice.wav` et `words.json` puis relancer avec `--resume` recoupe la voix en quelques secondes sans la resynthétiser.

### 4. Musique : ACE-Step dans ComfyUI, ou catalogue HeyGen

Télécharge `ace_step_v1_3.5b.safetensors` (dépôt `Comfy-Org/ACE-Step_ComfyUI_repackaged`) dans `models/checkpoints/`. La pipeline génère un morceau instrumental de la durée de la voix (240 s au maximum, puis il boucle) à partir de l'ambiance choisie dans le plan.

`MUSIC_PROVIDER=heygen` cherche plutôt un morceau dans le catalogue gratuit de HeyGen, via le skill `media-use` de HyperFrames. Il faut le CLI `heygen` (sous Windows, le binaire `heygen_<version>_windows_amd64.zip` de `https://static.heygen.ai/cli/` décompressé dans `~/.local/bin`) et une connexion faite une fois avec `npx hyperframes auth login`. Le chemin du lanceur se règle avec `HYPERFRAMES_CLI`.

## Coût indicatif

Avec les APIs, pour une vidéo de 90 s : environ 0,40 à 0,60 $ (Claude ~0,15 $, 3 à 6 décors Nano Banana ~0,20 $, voix ElevenLabs selon l'abonnement). En local, c'est gratuit ; les décors ne sont plus qu'une poignée d'images, la voix et le rendu prennent l'essentiel du temps.

## Personnaliser

- **Style des décors** : `BACKGROUND_STYLE` dans `src/config.ts`.
- **Formats** (règles d'écriture, durée, style, ingrédients tirés au hasard) : `src/formats.ts`. **Mise en scène commune** : `STAGING` dans `src/pipeline/story.ts`. **Rotation de la semaine** : `planning.json` ou `DEFAULT_WEEK` dans `src/week.ts`.
- **Style papier découpé** : `remotion/Cutout.tsx`.
- **Personnages** (proportions, coiffures, émotions, gestes, objets) : `remotion/Character.tsx`.
- **Caméra et cadrages** : `remotion/Scene.tsx`. **Inserts** : `remotion/Insert.tsx`. **Décors de secours** : `remotion/Backdrop.tsx`.
- **Bruitages** : fichiers et crédits dans `assets/sfx/` (`manifest.json`), volumes dans `src/pipeline/timeline.ts`.
- **Sous-titres** (taille, position, police) : `remotion/Caption.tsx`, et le découpage en morceaux dans `src/pipeline/timeline.ts`.
- **Effets fantastiques** : `remotion/Fx.tsx`.
- **Voix locales** : fichiers de `assets/voices/`. **Voix ElevenLabs** : `ELEVENLABS_VOICE_ID` (choisis une voix française jeune et posée) et les `voice_settings` dans `src/pipeline/voice.ts`.
- **Musique** : dépose des fichiers libres de droits dans `assets/music/`. Un fichier dont le nom contient un mot de l'ambiance choisie par Claude (ex. `piano-sombre.mp3`) est préféré.

## Tests

```bash
npm test
npm run typecheck
```
