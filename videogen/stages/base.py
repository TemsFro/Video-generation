"""Base class for every stage provider."""

from __future__ import annotations

import random
from abc import ABC, abstractmethod
from typing import Any, ClassVar

from videogen.config import PipelineConfig
from videogen.context import RunContext


class Provider(ABC):
    """A pluggable implementation of one pipeline stage.

    Subclasses read what earlier stages put in the :class:`RunContext`, write
    their outputs (files go in ``ctx.run_dir``), and set the matching context
    fields. Each stage module documents its input/output contract.
    """

    stage: ClassVar[str] = ""
    name: ClassVar[str] = ""

    def __init__(self, config: PipelineConfig, options: dict[str, Any] | None = None):
        self.config = config
        self.options = options or {}
        self.rng = random.Random(config.seed)

    def opt(self, key: str, default: Any = None) -> Any:
        return self.options.get(key, default)

    @abstractmethod
    def run(self, ctx: RunContext) -> None:
        ...
