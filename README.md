# Video generation

Pipeline qui fabrique automatiquement des vidéos verticales **« story time »** (TikTok, Reels, Shorts) : un narrateur raconte une histoire à la première personne, illustrée par des personnages 2D en dessin plat posés dans des décors 3D, avec des sous-titres mot par mot.

Le sujet, le script, le découpage en plans, les images et la voix sont générés par IA. Le montage est fait par code avec [Remotion](https://www.remotion.dev/).

## Comment ça marche

| Étape | Outil | Ce qui sort |
|---|---|---|
| 1. Histoire | Claude | `plan.json` : titre, accroche, personnages, ~1 plan toutes les 3 s (narration, prompt image, mouvement de caméra), légende de publication |
| 2. Images | Nano Banana (Gemini) | une fiche de référence par personnage, puis une image 9:16 par plan avec les fiches en référence pour garder le même héros |
| 3. Voix | ElevenLabs | `voice.mp3` + `words.json` (timing de chaque mot) |
| 4. Musique | fichiers de `assets/music/` | musique de fond mixée sous la voix |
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

Chaque étape passe en mode démo si sa clé manque, ce qui permet de tester l'histoire avec Claude seul, par exemple.

## Coût indicatif

Pour une vidéo de 90 s (~30 plans) : environ 1 à 1,50 $ (Claude ~0,15 $, ~32 images Nano Banana ~1,20 $, voix ElevenLabs selon l'abonnement). Pour 3 min, compter 2 à 3 $.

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
