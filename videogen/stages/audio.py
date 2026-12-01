"""Stage 4: audio (music and mix).

Input: ``ctx.voice_audio``. Output: ``ctx.final_audio`` (narration mixed with
a music bed, same length as the narration).
Future providers: AI music (Suno, MusicGen), a royalty-free library, ducking, SFX.
"""

from __future__ import annotations

from pathlib import Path

from videogen import ffmpeg
from videogen.context import RunContext
from videogen.registry import register
from videogen.stages.base import Provider


@register("audio", "ffmpeg_mix")
class FFmpegMix(Provider):
    """Mixes the voice with a music bed.

    options.music: ``none``, ``synth`` (a soft generated chord) or a file path.
    options.music_volume: gain applied to the music (default 0.15).
    """

    def run(self, ctx: RunContext) -> None:
        if ctx.voice_audio is None:
            raise RuntimeError("audio stage needs voice audio")
        voice = ctx.path(ctx.voice_audio)
        out = "audio.wav"
        music = self.opt("music", "synth")
        volume = float(self.opt("music_volume", 0.15))
        length = ffmpeg.duration(voice)

        if music == "none":
            ffmpeg.run(["-i", str(voice), "-ar", "44100", "-ac", "2", str(ctx.path(out))])
        else:
            if music == "synth":
                notes = (220.0, 277.18, 329.63)  # A major chord
                music_args: list[str] = []
                for f in notes:
                    music_args += ["-f", "lavfi", "-t", f"{length}", "-i", f"sine=frequency={f}:sample_rate=44100"]
                n = len(notes)
                pad = "".join(f"[{i + 1}:a]" for i in range(n))
                music_chain = f"{pad}amix=inputs={n}[m0];[m0]volume={volume},afade=t=in:d=1[music]"
            else:
                music_args = ["-stream_loop", "-1", "-i", str(Path(music).resolve())]
                music_chain = f"[1:a]volume={volume}[music]"
            graph = (
                f"{music_chain};[0:a]aformat=channel_layouts=stereo:sample_rates=44100[v];"
                "[v][music]amix=inputs=2:duration=first:normalize=0[out]"
            )
            ffmpeg.run(["-i", str(voice), *music_args, "-filter_complex", graph,
                        "-map", "[out]", "-t", f"{length}", str(ctx.path(out))])
        ctx.final_audio = out
