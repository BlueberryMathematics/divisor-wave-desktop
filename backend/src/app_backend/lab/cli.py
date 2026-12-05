"""`lab <tool> [--arg value ...]`: the lab tools for Claude Code (and for a shell). Prints JSON.

The db and config come from DIVISOR_LAB_DB and APP_DATA_DIR, which the app sets before spawning claude."""

import argparse
import os
import sys
from pathlib import Path

from . import tools
from .config import load
from .settings_dir import data_dir


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="lab", description=__doc__)
    sub = ap.add_subparsers(dest="tool", required=True)
    for name, (_, desc, params, required) in tools.TOOLS.items():
        p = sub.add_parser(name.replace("_", "-"), help=desc, description=desc)
        for k, (t, d) in params.items():
            if k in required:
                p.add_argument(k, type=int if t == "integer" else str, help=d)
            else:
                p.add_argument(
                    f"--{k.replace('_', '-')}", dest=k, type=int if t == "integer" else str, help=d
                )
    a = vars(ap.parse_args(argv))
    name = a.pop("tool").replace("-", "_")
    cfg = load(data_dir())
    db = Path(os.environ.get("DIVISOR_LAB_DB") or cfg.main_db)
    print(tools.call(cfg, db, name, {k: v for k, v in a.items() if v is not None}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
