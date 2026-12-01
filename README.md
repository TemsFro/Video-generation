# Video-generation

Pipeline modulaire qui fabrique des vidéos courtes verticales (TikTok, Reels, Shorts) de bout en bout : sujet, script, voix, musique, visuels, sous-titres et rendu 9:16. Chaque étape est un **provider** interchangeable, choisi dans un fichier YAML. Le but est de brancher progressivement des modèles IA (ou Claude) à chaque étape sans toucher à l'orchestrateur.

Ce dépôt contient pour l'instant le **squelette** : toutes les étapes existent avec une implémentation de démo qui ne demande aucune clé API.

## Démarrage rapide

Prérequis : Python 3.11+ et [FFmpeg](https://ffmpeg.org/) (avec libass et libx264, c'est le cas des builds usuels).

```bash
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
videogen run -c config/demo.yaml --run-id demo
```

La vidéo sort dans `runs/demo/video.mp4` (1080x1920, 30 fps, H.264/AAC, environ 18 s), en une dizaine de secondes.

## Les étapes

| # | Étape | Entrée | Sortie | Provider de démo | Pistes pour la suite |
|---|-------|--------|--------|------------------|----------------------|
| 1 | `topic` | config | `topic` (titre, angle, points clés) | `static` : liste dans la config | tendances, LLM qui propose des idées par niche |
| 2 | `script` | topic | segments (texte + prompt visuel) | `template` : accroche, points, appel à l'action | LLM (Claude) |
| 3 | `voice` | script | `voice.wav` + timing de chaque segment | `mock` : silence à la durée d'une vraie lecture | ElevenLabs, OpenAI TTS, Piper, XTTS |
| 4 | `audio` | voix | `audio.wav` (voix + musique) | `ffmpeg_mix` : accord synthétique ou fichier | musique IA, banque libre de droits, ducking |
| 5 | `visuals` | script | une image par segment | `placeholder` : dégradés avec texte | modèles d'image ou de vidéo, stock |
| 6 | `subtitles` | script + timings | `subtitles.ass` / `.srt` | `script_timing` : blocs de 3 mots | timestamps mot à mot (Whisper), karaoké |
| 7 | `render` | tout | `video.mp4` 9:16 | `ffmpeg` : zoom lent, sous-titres incrustés | transitions, overlays, Remotion |

## Structure

```
config/demo.yaml        config de la démo (une section par étape)
videogen/
  config.py             schéma de config (pydantic) + chargement YAML
  context.py            état partagé entre étapes, sauvegardé dans manifest.json
  registry.py           registre des providers (@register("voice", "mock"))
  pipeline.py           orchestrateur : ordre des étapes, reprise, relance partielle
  cli.py                commande `videogen`
  ffmpeg.py             helpers ffmpeg/ffprobe
  stages/               une étape par fichier, contrat d'entrée/sortie en tête
tests/                  tests unitaires + démo de bout en bout
```

## Orchestration

Chaque exécution a son dossier `runs/<run-id>/` qui contient tous les fichiers intermédiaires et un `manifest.json` mis à jour après chaque étape.

```bash
videogen run --run-id demo                      # relancer un run existant reprend là où il s'est arrêté
videogen run --run-id demo --from voice         # refaire voix -> rendu (ex. après changement de voix)
videogen run --run-id essai --until script      # s'arrêter après le script pour le relire
videogen run --set stages.audio.options.music=none   # surcharger la config sans l'éditer
videogen providers                              # lister les providers disponibles
```

## Ajouter un provider

1. Dans le fichier de l'étape (par exemple `videogen/stages/voice.py`), créer une classe qui hérite de `Provider`, la décorer avec `@register("voice", "mon_tts")` et implémenter `run(ctx)` en respectant le contrat décrit en tête du fichier.
2. La sélectionner dans la config : `stages.voice.provider: mon_tts`, avec ses réglages dans `options`.
3. Mettre les clés API dans `.env` (voir `.env.example`), jamais dans la config.

Le choix des modèles et services (TTS, images, LLM, rendu) n'est pas encore figé : le squelette reste volontairement neutre pour pouvoir brancher ce qui sera retenu.

## Tests

```bash
pytest
```
