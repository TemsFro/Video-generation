"""Stage 6: subtitles.

Input: ``ctx.script`` with timings. Output: ``ctx.subtitles`` (an ASS file with
short, punchy captions) plus an SRT copy.
Future providers: word-level timestamps from Whisper / the TTS engine, karaoke
highlighting, emojis.
"""

from __future__ import annotations

from videogen.context import RunContext
from videogen.registry import register
from videogen.stages.base import Provider


def _ts_ass(t: float) -> str:
    cs = int(round(t * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def _ts_srt(t: float) -> str:
    ms = int(round(t * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


@register("subtitles", "script_timing")
class ScriptTimingSubtitles(Provider):
    """Splits each segment into chunks of a few words spread evenly over its duration."""

    def run(self, ctx: RunContext) -> None:
        if ctx.script is None:
            raise RuntimeError("subtitles stage needs a script")
        n_words = int(self.opt("words_per_chunk", 3))
        font = self.opt("font", "DejaVu Sans")
        size = int(self.opt("font_size", 90))
        upper = bool(self.opt("uppercase", True))
        w, h = self.config.video.width, self.config.video.height

        cues: list[tuple[float, float, str]] = []
        for seg in ctx.script.segments:
            words = seg.text.split()
            chunks = [" ".join(words[i:i + n_words]) for i in range(0, len(words), n_words)] or [""]
            step = seg.duration / len(chunks)
            for j, chunk in enumerate(chunks):
                start = seg.start + j * step
                cues.append((start, start + step, chunk.upper() if upper else chunk))

        header = (
            "[Script Info]\nScriptType: v4.00+\n"
            f"PlayResX: {w}\nPlayResY: {h}\nWrapStyle: 0\n\n"
            "[V4+ Styles]\n"
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, "
            "BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, "
            "BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
            f"Style: Default,{font},{size},&H00FFFFFF,&H0000FFFF,&H00000000,&H64000000,"
            f"-1,0,0,0,100,100,0,0,1,6,2,2,80,80,{int(h * 0.28)},1\n\n"
            "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
        )
        events = "".join(
            f"Dialogue: 0,{_ts_ass(s)},{_ts_ass(e)},Default,,0,0,0,,{{\\fad(60,0)}}{text}\n"
            for s, e, text in cues
        )
        ctx.path("subtitles.ass").write_text(header + events, encoding="utf-8")
        srt = "\n".join(
            f"{i}\n{_ts_srt(s)} --> {_ts_srt(e)}\n{text}\n" for i, (s, e, text) in enumerate(cues, 1)
        )
        ctx.path("subtitles.srt").write_text(srt, encoding="utf-8")
        ctx.subtitles = "subtitles.ass"
