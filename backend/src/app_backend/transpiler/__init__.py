"""The math transpiler: LaTeX, Python/NumPy, pseudolang, Lean 4 and SymPy through one SymPy IR.

See docs/TRANSPILER.md for the design and docs/pseudolang.md for the pseudolang grammar.
"""

from .ir import equivalent, evaluate
from .registry import LANGS, TranspileError, emit, parse, transpile

__all__ = ["LANGS", "TranspileError", "emit", "equivalent", "evaluate", "parse", "transpile"]
