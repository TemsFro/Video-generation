"""Stage 3: voice (text to speech).

Input: ``ctx.script``. Output: ``ctx.voice_audio`` (a WAV of the whole
narration) and ``start`` / ``duration`` on every segment.
Future providers: ElevenLabs, OpenAI TTS, Piper, XTTS...
"""

from __future__ import annotations

import wave
from pathlib import Path

from videogen.context import RunContext
from videogen.registry import register
from videogen.stages.base import Provider

SAMPLE_RATE = 24_000


def write_silence(path: Path, seconds: float, rate: int = SAMPLE_RATE) -> None:
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes(b"\x00\x00" * int(seconds * rate))


@register("voice", "mock")
class MockVoice(Provider):
    """Writes silence sized like real speech so timings downstream are realistic."""

    def run(self, ctx: RunContext) -> None:
        if ctx.script is None:
            raise RuntimeError("voice stage needs a script")
        wps = float(self.opt("words_per_second", 2.6))
        pause = float(self.opt("pause", 0.25))
        min_seg = float(self.opt("min_segment", 1.5))

        t = 0.0
        for seg in ctx.script.segments:
            seg.start = round(t, 3)
            seg.duration = round(max(min_seg, len(seg.text.split()) / wps) + pause, 3)
            t += seg.duration

        out = "voice.wav"
        write_silence(ctx.path(out), t)
        ctx.voice_audio = out
