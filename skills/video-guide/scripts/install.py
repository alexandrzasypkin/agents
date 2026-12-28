#!/usr/bin/env python3
"""Local tools of the video-guide skill: check them, install what is missing.

  install.py --check     what is there and what is missing, with sizes; changes nothing; exit 1 = missing
  install.py             install the missing part

Everything runs on this machine: no cloud voice, no API key. Everything lands in the user's tools folder
(~/.local/share/video-guide, or VIDEO_GUIDE_TOOLS), never in a repository.
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

from voice import PINS, TOOLS, tool

RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
MODELS = {"kokoro/kokoro-v1.0.onnx": 310, "kokoro/voices-v1.0.bin": 27}
PACKAGES = ["kokoro-onnx==0.7.0", "onnxruntime==1.32.0", "soundfile==0.14.0", "pillow"]
PLAYWRIGHT = "playwright@1.60.0"


def digest(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()[:16]


def run(cmd: list[str], cwd: Path | None = None) -> None:
    print("+", " ".join(cmd), flush=True)
    subprocess.run([shutil.which(cmd[0]) or cmd[0], *cmd[1:]], cwd=cwd, check=True)


def python_ok() -> bool:
    py = tool("kokoro-venv", "python")
    if not Path(py).exists():
        return False
    code = "import importlib.metadata as m, kokoro_onnx, soundfile; print(m.version('kokoro-onnx'))"
    r = subprocess.run([py, "-c", code], capture_output=True, text=True, check=False)
    return r.stdout.strip() == "0.7.0" and (importlib.util.find_spec("PIL") is not None or subprocess.run([py, "-c", "import PIL"], capture_output=True, check=False).returncode == 0)


def browser_ok() -> bool:
    if not shutil.which("node"):
        return False
    r = subprocess.run(["node", str(Path(__file__).with_name("capture.mjs")), "--check"], capture_output=True, text=True, check=False)
    return r.returncode == 0


def fetch(rel: str) -> None:
    path = TOOLS / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(".part")
    print("+ download", RELEASE + path.name, flush=True)
    with urllib.request.urlopen(RELEASE + path.name) as src, part.open("wb") as dst:  # noqa: S310
        shutil.copyfileobj(src, dst, 1 << 20)
    if digest(part) != PINS[rel]:
        part.unlink()
        sys.exit(f"checksum mismatch, deleted: {path.name}")
    part.replace(path)


def missing() -> dict[str, str]:
    out: dict[str, str] = {}
    for name in ("ffmpeg", "ffprobe", "node"):
        if not shutil.which(name):
            out[name] = "install with the system package manager"
    if not python_ok():
        out["python packages"] = "~250 MB"
    for rel, mb in MODELS.items():
        if not (TOOLS / rel).exists():
            out[rel] = f"{mb} MB"
        elif digest(TOOLS / rel) != PINS[rel]:
            out[rel] = "wrong checksum: move the file away, then install"
    if not browser_ok():
        out["playwright + chromium"] = "~15 MB; Chromium, up to ~650 MB, only if the machine has none"
    return out


def main() -> None:
    todo = missing()
    if "--check" in sys.argv:
        print(json.dumps({"tools": str(TOOLS), "missing": todo}, ensure_ascii=False, indent=1))
        sys.exit(1 if todo else 0)
    if any(v.startswith("wrong") for v in todo.values()):
        sys.exit(json.dumps(todo))
    TOOLS.mkdir(parents=True, exist_ok=True)
    if "python packages" in todo:
        if not Path(tool("kokoro-venv", "python")).exists():
            run([sys.executable, "-m", "venv", str(TOOLS / "kokoro-venv")])
        run([tool("kokoro-venv", "python"), "-m", "pip", "install", "-q", *PACKAGES])
    for rel in MODELS:
        if rel in todo:
            fetch(rel)
    if "playwright + chromium" in todo and shutil.which("node"):
        folder = TOOLS / "node"
        folder.mkdir(exist_ok=True)
        run(["npm", "install", "--prefix", str(folder), "--no-audit", "--no-fund", PLAYWRIGHT])
        if not browser_ok():  # any Chromium already in the shared browser folder is good enough
            run(["node", str(folder / "node_modules/playwright/cli.js"), "install", "chromium"])
    left = missing()
    print(json.dumps({"tools": str(TOOLS), "missing": left}, ensure_ascii=False, indent=1))
    sys.exit(1 if left else 0)


if __name__ == "__main__":
    main()
