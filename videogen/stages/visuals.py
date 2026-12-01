"""Stage 5: visuals.

Input: ``ctx.script``. Output: one image (or clip) per segment, stored in
``segment.visual``.
Future providers: image models (Flux, SDXL, DALL-E), video models, stock footage.
"""

from __future__ import annotations

import textwrap

from PIL import Image, ImageDraw, ImageFont

from videogen.context import RunContext
from videogen.registry import register
from videogen.stages.base import Provider

FONT_CANDIDATES = (
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/Library/Fonts/Arial Bold.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
)

PALETTES = (
    ((255, 94, 98), (255, 195, 113)),
    ((67, 97, 238), (76, 201, 240)),
    ((114, 9, 183), (247, 37, 133)),
    ((6, 214, 160), (17, 138, 178)),
)


def load_font(size: int) -> ImageFont.ImageFont:
    for path in FONT_CANDIDATES:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


@register("visuals", "placeholder")
class PlaceholderVisuals(Provider):
    """Gradient cards with the visual prompt written on them."""

    def run(self, ctx: RunContext) -> None:
        if ctx.script is None:
            raise RuntimeError("visuals stage needs a script")
        w, h = self.config.video.width, self.config.video.height
        font = load_font(int(w * 0.07))
        (ctx.run_dir / "visuals").mkdir(parents=True, exist_ok=True)

        for i, seg in enumerate(ctx.script.segments):
            top, bottom = PALETTES[i % len(PALETTES)]
            img = Image.new("RGB", (w, h))
            draw = ImageDraw.Draw(img)
            for y in range(h):
                t = y / h
                draw.line([(0, y), (w, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(top, bottom)))
            label = textwrap.fill(seg.visual_prompt or seg.text, width=18)
            # Text sits in the upper third, leaving room for subtitles lower down.
            draw.multiline_text((w / 2, h * 0.3), label, font=font, fill="white",
                                anchor="mm", align="center", spacing=20)
            rel = f"visuals/{i:02d}.png"
            img.save(ctx.path(rel))
            seg.visual = rel
