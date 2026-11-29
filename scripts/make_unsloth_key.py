"""Mint an inference-only Unsloth Studio API key for the Divisor Wave app and write it to the app's data
dir. Run with Unsloth Studio's own python. Never prints the key."""
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import importlib.util

# Studio's backend imports its siblings as top-level modules (utils, auth, ...).
_backend = Path(importlib.util.find_spec("studio").submodule_search_locations[0]) / "backend"
sys.path.insert(0, str(_backend))
from auth import storage as s  # noqa: E402

out = Path(sys.argv[1]).expanduser()
conn = s.get_connection()
try:
    users = [r[0] for r in conn.execute("SELECT username FROM auth_user ORDER BY rowid").fetchall()]
finally:
    conn.close()
if not users:
    sys.exit("no Unsloth Studio user yet: open Unsloth Studio once and sign in")
expires = (datetime.now(timezone.utc) + timedelta(days=365)).isoformat()
key, _ = s.create_api_key(users[0], "divisor-wave-app", expires_at=expires, access=s.API_KEY_ACCESS_INFERENCE)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(key)
if os.name != "nt":
    out.chmod(0o600)
print(f"wrote an inference key for {users[0]!r} to {out}, expires {expires[:10]}")
