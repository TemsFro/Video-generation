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


def trim_silence(wav, sr, threshold_db=-45.0, margin=0.15):
    """Coupe le silence et les traînes très faibles au début et à la fin d'une phrase synthétisée.

    Chatterbox ajoute souvent une demi-seconde à plusieurs secondes de quasi-silence après la phrase,
    ce qui ralentit tout le récit. On garde une petite marge pour ne pas couper les consonnes finales.
    """
    mono = wav.abs().mean(dim=0)
    if mono.numel() == 0:
        return wav
    win = max(1, int(0.02 * sr))
    frames = mono[: (mono.numel() // win) * win].reshape(-1, win).pow(2).mean(dim=1).sqrt()
    if frames.numel() == 0:
        return wav
    peak = frames.max().clamp(min=1e-8)
    loud = (20 * torch.log10(frames / peak + 1e-12)) > threshold_db
    idx = torch.nonzero(loud).flatten()
    if idx.numel() == 0:
        return wav
    start = max(0, int(idx[0]) * win - int(margin * sr))
    end = min(wav.shape[-1], (int(idx[-1]) + 1) * win + int(margin * sr))
    return wav[:, start:end]


def synthesize(lines, voice_sample, device):
    """lines : liste de phrases, chacune une chaîne ou {text, voice (fichier de référence), exaggeration}."""
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    model = ChatterboxMultilingualTTS.from_pretrained(device=device)
    pieces, segments, t = [], [], 0.0
    for i, line in enumerate(lines):
        if isinstance(line, str):
            line = {"text": line}
        sentence = line["text"]
        prompt = line.get("voice") or voice_sample
        exaggeration = float(line.get("exaggeration", 0.5))
        print(f"  voix {i + 1}/{len(lines)}", flush=True)
        # Plus d'expressivité demande moins de guidage, sinon Chatterbox accélère (conseil de ses auteurs).
        cfg0 = 0.5 if exaggeration <= 0.55 else 0.35
        kwargs = {"language_id": "fr", "exaggeration": exaggeration}
        if prompt:
            kwargs["audio_prompt_path"] = prompt
        wav = None
        # Chatterbox échoue parfois sur une phrase (bug de son analyseur d'alignement) : on réessaie
        # avec un guidage différent, puis avec une ponctuation qui allonge un peu la phrase.
        for attempt, (text, cfg) in enumerate([(sentence, cfg0), (sentence, 0.3), (sentence.rstrip(".") + "…", 0.4)]):
            try:
                torch.manual_seed(1234 + attempt)
                wav = model.generate(text, **{**kwargs, "cfg_weight": cfg}).cpu()
                break
            except (IndexError, RuntimeError) as err:
                print(f"    essai {attempt + 1} raté ({err.__class__.__name__}), nouvel essai", flush=True)
        if wav is None:
            raise RuntimeError(f"Chatterbox n'arrive pas à dire : {sentence!r}")
        if wav.dim() == 1:
            wav = wav.unsqueeze(0)
        wav = trim_silence(wav, model.sr)
        duration = wav.shape[-1] / model.sr
        segments.append({"text": sentence, "start": t, "end": t + duration})
        pause = pause_after(sentence)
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
    out = []
    # Une phrase à la fois : WhisperX redécoupe lui-même les segments sur la ponctuation (« M. »),
    # ce qui décalait tout le reste quand on appariait ses résultats aux phrases d'origine.
    for seg in segments:
        result = whisperx.align([seg], model, metadata, audio, device, return_char_alignments=False)
        words = [w for aligned in result["segments"] for w in aligned.get("words", [])]
        out.append(
            {
                "text": seg["text"],
                "start": seg["start"],
                "end": seg["end"],
                "words": [{"word": w.get("word", ""), "start": w.get("start"), "end": w.get("end")} for w in words],
            }
        )
    return out


def _frames_db(audio, sr, win_s=0.02):
    """Niveau (dB, relatif au pic de la phrase) de chaque fenêtre de 20 ms."""
    mono = audio.abs().mean(dim=0)
    win = max(1, int(win_s * sr))
    n = mono.numel() // win
    if n == 0:
        return torch.zeros(0), win
    rms = mono[: n * win].reshape(n, win).pow(2).mean(dim=1).sqrt()
    peak = rms.max().clamp(min=1e-8)
    return 20 * torch.log10(rms / peak + 1e-12), win


def speech_end(audio, sr, seg_start, seg_end, approx_end, max_extend=1.2, silence=0.2, floor_db=-42.0, min_tail=0.22, margin=0.12):
    """Fin réelle de la parole : premier vrai silence (>= 200 ms) après approx_end.

    WhisperX place souvent la fin du dernier mot trop tôt (dernière syllabe, consonne finale) :
    couper juste après faisait manger la fin des phrases. On avance jusqu'au silence suivant ; si
    aucun silence n'arrive vite (babillage collé à la phrase), on garde une marge confortable.
    """
    a, b = int(seg_start * sr), int(seg_end * sr)
    db, win = _frames_db(audio[:, a:b], sr)
    if db.numel() == 0:
        return seg_end
    win_s = win / sr
    first = max(0, int((approx_end - seg_start) / win_s))
    last = min(db.numel(), int((approx_end + max_extend - seg_start) / win_s) + 1)
    need = max(1, int(silence / win_s))
    run = 0
    for i in range(first, last):
        run = run + 1 if db[i] < floor_db else 0
        if run >= need:
            # Jamais plus court qu'une marge minimale après le mot : la détente de la dernière
            # syllabe est souvent sous le seuil sans être du silence.
            return min(seg_end, max(approx_end + min_tail, seg_start + (i - run + 1) * win_s + margin))
    if last >= db.numel():
        return seg_end  # la phrase se termine avant la fenêtre : on garde tout
    return min(seg_end, approx_end + 0.4)


def pause_after(text):
    """Respiration après une phrase : plus longue sur un point, courte sur une virgule."""
    t = text.rstrip()
    if t.endswith(("?", "!", "…", "...")):
        return 0.5
    if t.endswith((".", "»")):
        return 0.42
    return 0.18


def fade(piece, sr, fade_in=0.01, fade_out=0.03):
    """Fondus très courts pour éviter un clic à la coupe."""
    n = piece.shape[-1]
    piece = piece.clone()
    fi, fo = min(n, int(fade_in * sr)), min(n, int(fade_out * sr))
    if fi > 1:
        piece[:, :fi] *= torch.linspace(0, 1, fi)
    if fo > 1:
        piece[:, n - fo :] *= torch.linspace(1, 0, fo)
    return piece


def tighten(audio, sr, chunks, head=0.1):
    """Recoupe chaque phrase entre le début de sa parole et la fin réelle de sa parole.

    Chatterbox « babille » parfois après la fin de la phrase (avertissement « forcing EOS ») : ces
    traînes ne correspondent à aucun mot du texte, on les coupe. La fin est cherchée dans l'audio
    (premier silence après le dernier mot aligné) pour ne jamais manger la dernière syllabe.
    Renvoie le nouvel audio et les phrases avec des timings décalés en conséquence.
    """
    pieces, out, t = [], [], 0.0
    for c in chunks:
        known = [w for w in c["words"] if w["start"] is not None and w["end"] is not None]
        n_words = max(1, sum(1 for tok in c["text"].split() if any(ch.isalnum() for ch in tok)))
        aligned = bool(known) and len(known) >= max(1, n_words // 2)
        begin = max(c["start"], known[0]["start"] - head) if aligned else c["start"]
        # Fin approximative : dernier mot aligné, sinon débit moyen d'un narrateur (~2,6 mots/s).
        approx = known[-1]["end"] if aligned else begin + 0.38 * n_words
        end = speech_end(audio, sr, c["start"], c["end"], max(begin, approx), max_extend=1.2 if aligned else 1.6)
        if end - begin < 0.12 * n_words:  # garde-fou : jamais plus court qu'une parole plausible
            end = c["end"]
        a, b = int(begin * sr), max(int(begin * sr) + 1, int(end * sr))
        pieces.append(fade(audio[:, a:b], sr))
        shift = t - begin
        dur = (b - a) / sr
        words = [
            {
                "word": w["word"],
                "start": None if w["start"] is None else min(dur, max(0.0, w["start"] - begin)) + t,
                "end": None if w["end"] is None else min(dur, max(0.0, w["end"] - begin)) + t,
            }
            for w in c["words"]
        ]
        out.append({"text": c["text"], "start": t, "end": t + dur, "words": words})
        pause = pause_after(c["text"])
        pieces.append(torch.zeros(audio.shape[0], int(pause * sr)))
        t += dur + pause
    return torch.cat(pieces, dim=-1), out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--text-file", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--json", required=True)
    parser.add_argument("--voice", default="")
    parser.add_argument("--retighten", action="store_true", help="recoupe sans resynthétiser (audio brut du run précédent)")
    args = parser.parse_args()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    with open(args.text_file, encoding="utf-8") as f:
        sentences = [s for s in json.load(f) if (s if isinstance(s, str) else s.get("text", "")).strip()]

    raw_wav = args.out.rsplit(".", 1)[0] + "-raw.wav"
    raw_json = args.json.rsplit(".", 1)[0] + "-aligned.json"
    if args.retighten:
        # Recoupe seulement, à partir de l'audio brut et de l'alignement d'un run précédent.
        audio, sr = torchaudio.load(raw_wav)
        with open(raw_json, encoding="utf-8") as f:
            chunks = json.load(f)["chunks"]
    else:
        audio, sr, segments = synthesize(sentences, args.voice or None, device)
        print("  alignement des mots (WhisperX)…", flush=True)
        chunks = align(audio, sr, segments, device)
        torchaudio.save(raw_wav, audio, sr)
        with open(raw_json, "w", encoding="utf-8") as f:
            json.dump({"chunks": chunks}, f, ensure_ascii=False, indent=1)
    before = audio.shape[-1] / sr
    audio, chunks = tighten(audio, sr, chunks)
    print(f"  traînes coupées : {before:.1f} s → {audio.shape[-1] / sr:.1f} s", flush=True)
    torchaudio.save(args.out, audio, sr)
    with open(args.json, "w", encoding="utf-8") as f:
        json.dump({"chunks": chunks}, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
