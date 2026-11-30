"""Where a formula came from, kept apart from what formula_db records about it.

  generated  proposed in the lab (Qwen, Claude, enumeration, mutation, chat)
  mine       Leo's own results (his papers, the known catalogue)
  paper      extracted from someone else's paper (ref = paper id)
  oeis       imported from an OEIS entry (ref = A-number)

OEIS entries themselves live in their own table, apart from formulas. Both tables are created here
(CREATE TABLE IF NOT EXISTS) and travel in lab.sql like the rest of the db.
"""

import sqlite3
import time
from pathlib import Path

ORIGINS = ("generated", "mine", "paper", "oeis")

SCHEMA = """
CREATE TABLE IF NOT EXISTS formula_origins (
  formula_id INTEGER PRIMARY KEY REFERENCES formulas(id), origin TEXT NOT NULL, ref TEXT DEFAULT '',
  created TEXT);
CREATE TABLE IF NOT EXISTS oeis_entries (
  anum TEXT PRIMARY KEY, name TEXT, data TEXT, formula TEXT, keywords TEXT, author TEXT,
  mine INTEGER DEFAULT 0, formula_ids TEXT DEFAULT '', fetched TEXT);
"""

# Rows from before origins existed: Leo's catalogue is status 'known' or from his tetrahedral paper.
BACKFILL = """
INSERT OR IGNORE INTO formula_origins (formula_id, origin, ref, created)
SELECT id,
  CASE WHEN status = 'known' OR family = 'tetrahedral' OR source LIKE '%Borcherding%' THEN 'mine'
       ELSE 'generated' END,
  '', ?
FROM formulas WHERE id NOT IN (SELECT formula_id FROM formula_origins)
"""


def ensure(db: Path) -> None:
    """Create the tables and give every formula without an origin one. Writer only."""
    con = sqlite3.connect(db)
    try:
        con.executescript(SCHEMA)
        con.execute(BACKFILL, (time.strftime("%Y-%m-%dT%H:%M:%S"),))
        con.commit()
    finally:
        con.close()


def set_origin(db: Path, formula_id: int, origin: str, ref: str = "") -> None:
    con = sqlite3.connect(db)
    try:
        con.executescript(SCHEMA)
        con.execute(
            "INSERT OR REPLACE INTO formula_origins (formula_id, origin, ref, created) VALUES (?, ?, ?, ?)",
            (formula_id, origin, ref, time.strftime("%Y-%m-%dT%H:%M:%S")),
        )
        con.commit()
    finally:
        con.close()


# Read side: a formula with no row (a mirror from before the writer backfilled) counts as generated.
ORIGIN_JOIN = "LEFT JOIN formula_origins o ON o.formula_id = f.id"
ORIGIN_COL = "COALESCE(o.origin, 'generated')"
