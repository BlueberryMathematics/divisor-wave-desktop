import os
import platform
import sys

from pydantic import BaseModel

from . import __version__


class SystemInfo(BaseModel):
    version: str
    python: str
    platform: str
    machine: str
    cpu_count: int
    memory_total: int | None


def total_memory() -> int | None:
    try:
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    except (AttributeError, ValueError, OSError):
        pass
    if sys.platform == "win32":
        import ctypes

        class MemoryStatus(ctypes.Structure):
            _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong)] + [
                (name, ctypes.c_ulonglong)
                for name in ("total", "avail", "pagefile", "availpage", "virtual", "availvirt", "ext")
            ]

        status = MemoryStatus(dwLength=ctypes.sizeof(MemoryStatus))
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            return int(status.total)
    return None


def system_info() -> SystemInfo:
    return SystemInfo(
        version=__version__,
        python=platform.python_version(),
        platform=platform.system(),
        machine=platform.machine(),
        cpu_count=os.cpu_count() or 1,
        memory_total=total_memory(),
    )
