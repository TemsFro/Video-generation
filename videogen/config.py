"""Pipeline configuration, loaded from YAML and validated with pydantic."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field

STAGE_ORDER: tuple[str, ...] = (
    "topic",
    "script",
    "voice",
    "audio",
    "visuals",
    "subtitles",
    "render",
)


class VideoConfig(BaseModel):
    width: int = 1080
    height: int = 1920
    fps: int = 30


class StageConfig(BaseModel):
    """Which provider implements a stage, plus provider-specific options."""

    provider: str
    options: dict[str, Any] = Field(default_factory=dict)


class PipelineConfig(BaseModel):
    name: str = "videogen"
    language: str = "fr"
    seed: int | None = None
    output_dir: Path = Path("runs")
    video: VideoConfig = Field(default_factory=VideoConfig)
    stages: dict[str, StageConfig]

    def model_post_init(self, __context: Any) -> None:
        missing = [s for s in STAGE_ORDER if s not in self.stages]
        if missing:
            raise ValueError(f"config is missing stages: {', '.join(missing)}")
        unknown = [s for s in self.stages if s not in STAGE_ORDER]
        if unknown:
            raise ValueError(f"config has unknown stages: {', '.join(unknown)}")


def _set_dotted(data: dict[str, Any], dotted: str, value: Any) -> None:
    keys = dotted.split(".")
    node = data
    for key in keys[:-1]:
        node = node.setdefault(key, {})
    node[keys[-1]] = value


def load_config(path: str | Path, overrides: list[str] | None = None) -> PipelineConfig:
    """Load a YAML config. Overrides look like ``stages.voice.provider=mock``."""
    data = yaml.safe_load(Path(path).read_text(encoding="utf-8")) or {}
    for item in overrides or []:
        key, sep, raw = item.partition("=")
        if not sep:
            raise ValueError(f"override must be key=value, got {item!r}")
        _set_dotted(data, key.strip(), yaml.safe_load(raw))
    return PipelineConfig.model_validate(data)
