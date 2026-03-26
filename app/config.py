from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
STATIC_DIR = BASE_DIR / "static"


@dataclass(frozen=True)
class Settings:
    app_name: str = "FlowForge"
    host: str = "127.0.0.1"
    port: int = 8080
    base_dir: Path = BASE_DIR
    data_dir: Path = DATA_DIR
    static_dir: Path = STATIC_DIR
    db_path: Path = DATA_DIR / "flowforge.db"


def get_settings() -> Settings:
    return Settings()
