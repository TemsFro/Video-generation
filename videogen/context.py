"""State shared between stages. Saved to ``manifest.json`` after every stage
so a run can be inspected, resumed, or partially re-run."""

from __future__ import annotations

from pathlib import Path

from pydantic import BaseModel, Field

MANIFEST = "manifest.json"


class Topic(BaseModel):
    title: str
    angle: str = ""
    points: list[str] = Field(default_factory=list)


class Segment(BaseModel):
    """One beat of the video: a line of narration and its visual."""

    text: str
    visual_prompt: str = ""
    start: float = 0.0  # seconds, filled by the voice stage
    duration: float = 0.0  # seconds, filled by the voice stage
    visual: str | None = None  # path relative to the run dir, filled by visuals


class Script(BaseModel):
    title: str
    segments: list[Segment]
    hashtags: list[str] = Field(default_factory=list)

    @property
    def total_duration(self) -> float:
        return sum(s.duration for s in self.segments)


class RunContext(BaseModel):
    run_id: str
    run_dir: Path
    completed: list[str] = Field(default_factory=list)
    topic: Topic | None = None
    script: Script | None = None
    voice_audio: str | None = None  # relative paths inside run_dir
    final_audio: str | None = None
    subtitles: str | None = None
    video: str | None = None

    def path(self, name: str) -> Path:
        """Absolute path for a file inside the run directory."""
        return self.run_dir / name

    def save(self) -> None:
        self.run_dir.mkdir(parents=True, exist_ok=True)
        self.path(MANIFEST).write_text(self.model_dump_json(indent=2), encoding="utf-8")

    @classmethod
    def load(cls, run_dir: Path) -> "RunContext":
        return cls.model_validate_json((run_dir / MANIFEST).read_text(encoding="utf-8"))
