import os
from pathlib import Path

from ..settings import DEFAULT_DATA_DIR


def data_dir() -> Path:
    return Path(os.environ.get("APP_DATA_DIR") or DEFAULT_DATA_DIR)
