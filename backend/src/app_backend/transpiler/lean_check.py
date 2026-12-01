"""Optional: elaborate generated Lean with a real toolchain.

Mathlib output needs a Lake project with Mathlib built (`lake exe cache get`), named by
DIVISOR_LEAN_PROJECT. Without one this reports that only a syntactic check was possible.
"""

import os
import shutil
import subprocess
import tempfile
from pathlib import Path


def _lake() -> Path | None:
    found = shutil.which("lake") or str(Path.home() / ".elan/bin/lake")
    return Path(found) if Path(found).exists() else None


def available() -> dict:
    proj = os.environ.get("DIVISOR_LEAN_PROJECT", "")
    has_project = bool(proj) and any(Path(proj, f).exists() for f in ("lakefile.lean", "lakefile.toml"))
    ok = has_project and _lake() is not None
    reason = "" if ok else "no Lean + Mathlib project (set DIVISOR_LEAN_PROJECT); output is syntactic only"
    return {"available": ok, "project": proj or None, "reason": reason}


def check(source: str, timeout: int = 300) -> dict:
    st = available()
    if not st["available"]:
        return {"ran": False, "ok": None, "message": st["reason"]}
    lake = str(_lake())
    with tempfile.NamedTemporaryFile("w", suffix=".lean", delete=False, encoding="utf-8") as f:
        f.write("import Mathlib\nopen Classical\n\n" + source)
        path = f.name
    try:
        p = subprocess.run(
            [lake, "env", "lean", path],
            cwd=st["project"],
            capture_output=True,
            text=True,
            timeout=timeout,
            stdin=subprocess.DEVNULL,
        )
    except subprocess.TimeoutExpired:
        return {"ran": True, "ok": False, "message": f"timed out after {timeout} s"}
    finally:
        os.unlink(path)
    out = (p.stdout + p.stderr).replace(path, "<generated>.lean").strip()
    return {"ran": True, "ok": p.returncode == 0, "message": out[-4000:] or "elaborated with no errors"}
