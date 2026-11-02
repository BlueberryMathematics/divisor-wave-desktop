import os
from dataclasses import dataclass, field

# Origins the webview can load from: Tauri on macOS/Linux, Tauri on Windows, and the Vite dev server.
DEFAULT_ORIGINS = (
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
    "http://localhost:1420",
    "http://127.0.0.1:1420",
)


@dataclass(frozen=True)
class Settings:
    token: str
    allowed_origins: tuple[str, ...] = field(default=DEFAULT_ORIGINS)

    @classmethod
    def from_env(cls, token: str | None = None) -> "Settings":
        token = token or os.environ.get("APP_TOKEN")
        if not token:
            raise SystemExit("No auth token: set APP_TOKEN or pass --token.")
        extra = tuple(o for o in os.environ.get("APP_ALLOWED_ORIGINS", "").split(",") if o)
        return cls(token=token, allowed_origins=DEFAULT_ORIGINS + extra)
