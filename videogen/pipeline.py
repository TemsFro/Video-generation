"""Orchestration: runs the stages in order and checkpoints after each one."""

from __future__ import annotations

import logging
import time
from datetime import datetime
from pathlib import Path

import videogen.stages  # noqa: F401  (registers built-in providers)
from videogen.config import STAGE_ORDER, PipelineConfig
from videogen.context import MANIFEST, RunContext
from videogen.registry import get_provider

log = logging.getLogger("videogen")


class Pipeline:
    def __init__(self, config: PipelineConfig):
        self.config = config
        # Fail fast on a typo in a provider name, before any work is done.
        self.providers = {
            stage: get_provider(stage, self.config.stages[stage].provider)
            for stage in STAGE_ORDER
        }

    def new_context(self, run_id: str | None = None) -> RunContext:
        run_id = run_id or datetime.now().strftime("%Y%m%d-%H%M%S")
        run_dir = Path(self.config.output_dir).resolve() / run_id
        if (run_dir / MANIFEST).exists():
            return RunContext.load(run_dir)
        return RunContext(run_id=run_id, run_dir=run_dir)

    def run(
        self,
        run_id: str | None = None,
        *,
        from_stage: str | None = None,
        until_stage: str | None = None,
    ) -> RunContext:
        """Run the pipeline.

        Re-using an existing ``run_id`` resumes it: completed stages are skipped.
        ``from_stage`` forces that stage and everything after it to run again
        (e.g. change the voice provider and re-run from ``voice``).
        ``until_stage`` stops after that stage.
        """
        ctx = self.new_context(run_id)
        order = list(STAGE_ORDER)
        if from_stage:
            idx = order.index(from_stage)
            ctx.completed = [s for s in ctx.completed if order.index(s) < idx]
        last = order.index(until_stage) if until_stage else len(order) - 1

        ctx.save()
        for stage in order[: last + 1]:
            if stage in ctx.completed:
                log.info("skip  %-9s (already done)", stage)
                continue
            stage_cfg = self.config.stages[stage]
            provider = self.providers[stage](self.config, stage_cfg.options)
            log.info("run   %-9s with %s", stage, stage_cfg.provider)
            t0 = time.perf_counter()
            provider.run(ctx)
            ctx.completed.append(stage)
            ctx.save()
            log.info("done  %-9s in %.1fs", stage, time.perf_counter() - t0)
        return ctx
