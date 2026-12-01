"""Stage 7: render (9:16).

Input: segment visuals and timings, ``ctx.final_audio``, ``ctx.subtitles``.
Output: ``ctx.video``, an H.264/AAC MP4 at the configured vertical resolution.
Future providers: Remotion, MoviePy, transitions, overlays, branding.
"""

from __future__ import annotations

from videogen import ffmpeg
from videogen.context import RunContext
from videogen.registry import register
from videogen.stages.base import Provider


@register("render", "ffmpeg")
class FFmpegRender(Provider):
    """One shot per segment with an optional slow zoom, captions burned in."""

    def run(self, ctx: RunContext) -> None:
        if ctx.script is None or ctx.final_audio is None:
            raise RuntimeError("render stage needs a script and final audio")
        v = self.config.video
        w, h, fps = v.width, v.height, v.fps
        ken_burns = bool(self.opt("ken_burns", True))
        crf = str(self.opt("crf", 20))
        preset = self.opt("preset", "veryfast")

        inputs: list[str] = []
        chains: list[str] = []
        segs = ctx.script.segments
        for i, seg in enumerate(segs):
            if not seg.visual:
                raise RuntimeError(f"segment {i} has no visual")
            frames = max(1, round(seg.duration * fps))
            cover = f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}"
            if ken_burns:
                inputs += ["-i", seg.visual]
                chains.append(
                    f"[{i}:v]{cover},scale={w * 2}:{h * 2},"
                    f"zoompan=z='min(zoom+0.0007,1.12)':d={frames}"
                    f":x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={w}x{h}:fps={fps},"
                    f"setsar=1[s{i}]"
                )
            else:
                inputs += ["-loop", "1", "-t", f"{frames / fps}", "-i", seg.visual]
                chains.append(f"[{i}:v]{cover},fps={fps},setsar=1[s{i}]")

        concat = "".join(f"[s{i}]" for i in range(len(segs)))
        graph = ";".join(chains) + f";{concat}concat=n={len(segs)}:v=1:a=0[base]"
        if ctx.subtitles:
            graph += f";[base]ass={ctx.subtitles}[vout]"
        else:
            graph += ";[base]null[vout]"

        out = "video.mp4"
        audio_idx = len(segs)
        # cwd=run_dir keeps file names relative, avoiding filter-path escaping.
        ffmpeg.run(
            [*inputs, "-i", ctx.final_audio, "-filter_complex", graph,
             "-map", "[vout]", "-map", f"{audio_idx}:a",
             "-c:v", "libx264", "-preset", preset, "-crf", crf, "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out],
            cwd=ctx.run_dir,
        )
        ctx.video = out
