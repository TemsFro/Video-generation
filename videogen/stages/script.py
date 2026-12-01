"""Stage 2: script.

Input: ``ctx.topic``. Output: ``ctx.script`` (segments with narration text and
a visual prompt each; timings are filled later by the voice stage).
Future providers: an LLM writing hook / body / call to action.
"""

from __future__ import annotations

from videogen.context import RunContext, Script, Segment
from videogen.registry import register
from videogen.stages.base import Provider


@register("script", "template")
class TemplateScript(Provider):
    """Hook, one segment per key point, call to action. No model needed."""

    def run(self, ctx: RunContext) -> None:
        if ctx.topic is None:
            raise RuntimeError("script stage needs a topic")
        topic = ctx.topic
        hook = self.opt("hook", "Tu ne savais sûrement pas ça : {title}.").format(title=topic.title)
        cta = self.opt("cta", "Abonne-toi pour en apprendre plus chaque jour !")
        points = topic.points or [topic.angle or topic.title]

        segments = [Segment(text=hook, visual_prompt=topic.title)]
        segments += [Segment(text=p, visual_prompt=p) for p in points]
        segments.append(Segment(text=cta, visual_prompt="call to action"))
        ctx.script = Script(
            title=topic.title,
            segments=segments,
            hashtags=self.opt("hashtags", ["#shorts", "#apprendre"]),
        )
