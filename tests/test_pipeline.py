import shutil
from pathlib import Path

import pytest

from videogen import ffmpeg
from videogen.config import load_config
from videogen.pipeline import Pipeline
from videogen.stages.subtitles import _ts_ass, _ts_srt

DEMO = Path(__file__).resolve().parents[1] / "config" / "demo.yaml"
needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")


def small_config(tmp_path, *extra):
    # Small frame and no zoom keep the end-to-end test fast.
    return load_config(DEMO, [
        f"output_dir={tmp_path}", "video.width=270", "video.height=480", "video.fps=15",
        "stages.render.options.ken_burns=false", "stages.subtitles.options.font_size=24", *extra,
    ])


def test_demo_config_loads():
    cfg = load_config(DEMO)
    assert cfg.video.width == 1080 and cfg.video.height == 1920


def test_missing_stage_is_rejected(tmp_path):
    cfg = tmp_path / "bad.yaml"
    cfg.write_text("stages:\n  topic:\n    provider: static\n")
    with pytest.raises(ValueError, match="missing stages"):
        load_config(cfg)


def test_unknown_provider_fails_fast(tmp_path):
    with pytest.raises(KeyError, match="no provider 'nope'"):
        Pipeline(small_config(tmp_path, "stages.voice.provider=nope"))


def test_timestamps():
    assert _ts_ass(62.5) == "0:01:02.50"
    assert _ts_srt(3661.042) == "01:01:01,042"


@needs_ffmpeg
def test_demo_end_to_end_and_resume(tmp_path):
    pipe = Pipeline(small_config(tmp_path))
    ctx = pipe.run("t")
    video = ctx.path(ctx.video)
    assert video.exists()
    assert abs(ffmpeg.duration(video) - ctx.script.total_duration) < 0.5
    assert ctx.completed == ["topic", "script", "voice", "audio", "visuals", "subtitles", "render"]

    mtime = video.stat().st_mtime_ns
    pipe.run("t")  # resume: nothing to do
    assert video.stat().st_mtime_ns == mtime

    pipe.run("t", from_stage="render")  # forced re-render
    assert video.stat().st_mtime_ns != mtime


def test_until_stage_stops_early(tmp_path):
    ctx = Pipeline(small_config(tmp_path)).run("t", until_stage="script")
    assert ctx.completed == ["topic", "script"]
    assert ctx.script and len(ctx.script.segments) == 5
