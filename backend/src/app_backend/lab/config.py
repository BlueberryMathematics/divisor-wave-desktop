"""Lab settings, from the environment with a JSON file under the data dir for what the UI changes."""

import json
import os
import socket
from dataclasses import asdict, dataclass, field
from pathlib import Path

DEFAULT_REMOTE = "https://github.com/BlueberryMathematics/divisor-wave-lab.git"
DEFAULT_MODEL = "unsloth/Qwen3.8-27B-GGUF"


@dataclass
class LabConfig:
    data_dir: Path
    machine: str = field(default_factory=lambda: socket.gethostname().split(".")[0].lower())
    # Only the writer (tester) changes lab.sql; everyone else mirrors it and runs locally in a scratch db.
    writer: bool = False
    remote: str = DEFAULT_REMOTE
    unsloth_url: str = "http://127.0.0.1:8888"
    unsloth_model: str = DEFAULT_MODEL
    claude_model: str = ""
    # an OEIS entry whose author, name or comments mention one of these is marked as Leo's own
    oeis_authors: list[str] = field(default_factory=lambda: ["Borcherding"])

    @property
    def repo(self) -> Path:
        return Path(os.environ.get("DIVISOR_LAB_REPO") or self.data_dir / "lab-repo")

    @property
    def mirror_db(self) -> Path:
        return self.data_dir / "lab" / "mirror.db"

    @property
    def scratch_db(self) -> Path:
        return self.data_dir / "lab" / "scratch.db"

    @property
    def main_db(self) -> Path:
        """Where results land: the shared lab on the writer, the scratch copy elsewhere."""
        return self.mirror_db if self.writer else self.scratch_db

    @property
    def log_dir(self) -> Path:
        return self.data_dir / "lab" / "llm-log"

    def unsloth_key(self) -> str:
        if key := os.environ.get("UNSLOTH_API_KEY"):
            return key.strip()
        for p in (
            self.data_dir / "lab" / "unsloth-key",
            Path.home() / ".divisor-wave" / "lab" / "unsloth-key",  # the dev/headless data dir
            Path.home() / ".night-research" / "key",
        ):
            if p.exists():
                return p.read_text().strip()
        return ""

    def save(self) -> None:
        keep = {k: v for k, v in asdict(self).items() if k in EDITABLE}
        path = self.data_dir / "lab" / "config.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(keep, indent=2))


EDITABLE = ("unsloth_url", "unsloth_model", "claude_model", "oeis_authors")


def load(data_dir: Path) -> LabConfig:
    cfg = LabConfig(data_dir=data_dir)
    path = data_dir / "lab" / "config.json"
    if path.exists():
        for k, v in json.loads(path.read_text()).items():
            if k in EDITABLE:
                setattr(cfg, k, v)
    env = {
        "machine": "DIVISOR_MACHINE",
        "remote": "DIVISOR_LAB_REMOTE",
        "unsloth_url": "UNSLOTH_URL",
        "unsloth_model": "UNSLOTH_MODEL",
        "claude_model": "DIVISOR_CLAUDE_MODEL",
    }
    for attr, var in env.items():
        if val := os.environ.get(var):
            setattr(cfg, attr, val)
    cfg.writer = os.environ.get("DIVISOR_LAB_WRITER", "") in {"1", "true", "yes"}
    return cfg
