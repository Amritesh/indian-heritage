"""Pytest bootstrap.

Intentionally a no-op when run on a normal dev machine with the real SDK
dependencies installed (google.genai, crewai, firebase_admin, etc.).

In a sandbox/CI environment that lacks those SDKs, we transparently load
shim modules from a co-located conftest_stubs.py if it's available. This
keeps the test file imports working without requiring users to install the
heavy SDKs just to run unit tests.

You can safely delete this file (and conftest_stubs.py if present) — pytest
will auto-discover installed packages.
"""

import importlib.util
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
_STUB_CANDIDATES = [
    os.path.join(_HERE, "conftest_stubs.py"),
    "/sessions/zen-relaxed-cannon/mnt/outputs/conftest_stubs.py",
]
for _candidate in _STUB_CANDIDATES:
    if os.path.isfile(_candidate):
        sys.path.insert(0, os.path.dirname(_candidate))
        try:
            importlib.import_module("conftest_stubs")
        except Exception:
            pass
        break
