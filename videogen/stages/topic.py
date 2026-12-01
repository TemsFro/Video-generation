"""Stage 1: topic.

Output: ``ctx.topic`` (title, angle, optional key points).
Future providers: trend scraping, an LLM brainstorming ideas for a niche, a queue.
"""

from __future__ import annotations

from videogen.context import RunContext, Topic
from videogen.registry import register
from videogen.stages.base import Provider


@register("topic", "static")
class StaticTopic(Provider):
    """Picks a topic from a list in the config (random, reproducible with ``seed``)."""

    def run(self, ctx: RunContext) -> None:
        topics = self.opt("topics") or []
        if not topics:
            raise ValueError("topic/static needs options.topics")
        choice = self.rng.choice(topics)
        ctx.topic = Topic.model_validate(choice if isinstance(choice, dict) else {"title": choice})
