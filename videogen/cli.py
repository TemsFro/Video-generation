"""Command line entry point: ``videogen run -c config/demo.yaml``."""

from __future__ import annotations

import argparse
import logging
import sys

from videogen import ffmpeg
from videogen.config import STAGE_ORDER, load_config


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="videogen", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    run = sub.add_parser("run", help="generate a video")
    run.add_argument("-c", "--config", default="config/demo.yaml")
    run.add_argument("--run-id", help="name of the run folder; an existing one is resumed")
    run.add_argument("--from", dest="from_stage", choices=STAGE_ORDER, help="re-run from this stage")
    run.add_argument("--until", dest="until_stage", choices=STAGE_ORDER, help="stop after this stage")
    run.add_argument("--set", dest="overrides", action="append", default=[], metavar="KEY=VALUE",
                     help="override a config value, e.g. --set stages.audio.options.music=none")

    sub.add_parser("providers", help="list available providers per stage")

    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    if args.command == "providers":
        import videogen.stages  # noqa: F401
        from videogen.registry import available

        providers = available()
        for stage in STAGE_ORDER:
            print(f"{stage:10} {', '.join(providers.get(stage, []))}")
        return 0

    from videogen.pipeline import Pipeline

    ffmpeg.require_ffmpeg()
    config = load_config(args.config, args.overrides)
    ctx = Pipeline(config).run(args.run_id, from_stage=args.from_stage, until_stage=args.until_stage)
    if ctx.video:
        print(f"\nVideo: {ctx.path(ctx.video)}")
    print(f"Run folder: {ctx.run_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
