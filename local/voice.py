"""Voix off française en local : Chatterbox Multilingual (synthèse) + WhisperX (timings mot par mot).

Appelé par la pipeline Node (src/pipeline/voice.ts) :
    python local/voice.py --text-file narration.json --out voice.wav --json words-raw.json [--voice sample.wav]

narration.json est une liste de phrases. Chaque phrase est synthétisée séparément (Chatterbox est
plus stable sur des textes courts), puis les morceaux sont collés avec une courte pause. Comme on
connaît le texte et la position exacte de chaque phrase, WhisperX n'a pas besoin de transcrire :
il aligne seulement le texte connu sur l'audio, ce qui donne des timings fiables.
"""

import argparse
import gc
import json

import torch
import torchaudio


def synthesize(sentences, voice_sample, device):
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    model = ChatterboxMultilingualTTS.from_pretrained(device=device)
    pieces, segments, t = [], [], 0.0
    for i, sentence in enumerate(sentences):
        print(f"  voix {i + 1}/{len(sentences)}", flush=True)
        kwargs = {"language_id": "fr", "exaggeration": 0.5, "cfg_weight": 0.5}
        if voice_sample:
            kwargs["audio_prompt_path"] = voice_sample
        wav = model.generate(sentence, **kwargs).cpu()
        if wav.dim() == 1:
            wav = wav.unsqueeze(0)
        duration = wav.shape[-1] / model.sr
        segments.append({"text": sentence, "start": t, "end": t + duration})
        pause = 0.35 if sentence.rstrip().endswith((".", "!", "?", "…")) else 0.12
        pieces.append(wav)
        pieces.append(torch.zeros(1, int(pause * model.sr)))
        t += duration + pause
    audio = torch.cat(pieces, dim=-1)
    sr = model.sr
    del model
    gc.collect()
    if device == "cuda":
        torch.cuda.empty_cache()
    return audio, sr, segments


def align(audio, sr, segments, device):
    import whisperx

    # whisperx.load_audio passe par ffmpeg (souvent absent sous Windows) : on lui donne
    # directement l'audio déjà en mémoire, en mono 16 kHz comme il l'attend.
    audio = torchaudio.functional.resample(audio.mean(dim=0), sr, 16000).numpy().astype("float32")
    model, metadata = whisperx.load_align_model(language_code="fr", device=device)
    result = whisperx.align(segments, model, metadata, audio, device, return_char_alignments=False)
    out = []
    for seg, aligned in zip(segments, result["segments"]):
        out.append(
            {
                "text": seg["text"],
                "start": seg["start"],
                "end": seg["end"],
                "words": [
                    {"word": w.get("word", ""), "start": w.get("start"), "end": w.get("end")}
                    for w in aligned.get("words", [])
                ],
            }
        )
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--text-file", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--json", required=True)
    parser.add_argument("--voice", default="")
    args = parser.parse_args()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    with open(args.text_file, encoding="utf-8") as f:
        sentences = [s for s in json.load(f) if s.strip()]

    audio, sr, segments = synthesize(sentences, args.voice or None, device)
    torchaudio.save(args.out, audio, sr)
    print("  alignement des mots (WhisperX)…", flush=True)
    chunks = align(audio, sr, segments, device)
    with open(args.json, "w", encoding="utf-8") as f:
        json.dump({"chunks": chunks}, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
