#!/usr/bin/env python3
"""Voice the narrator lines of a guide: one WAV per script row.

  voice.py <material dir> <engine:voice> [...]     kokoro:af_heart | piper:en_US-lessac-medium | ...

A row is synthesised again only when its spoken text, the voice or the engine version changes: the file
name is a hash of the three. Audio is rebuilt, not stored: <tmp>/video-guide/<id>/voice/<voice>/.

Writes <tmp>/video-guide/<id>/voice-report.json (the input of capture.mjs) and prints its
path, the length and the stressed words a human must check by ear.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

WORK = Path(tempfile.gettempdir()) / "video-guide"
SHARE = Path.home() / ".local/share"
# make-tutorial: the folder of older installs
TOOLS = next((p for p in (Path(os.environ.get("VIDEO_GUIDE_TOOLS") or SHARE / "video-guide"), SHARE / "make-tutorial") if p.is_dir()), SHARE / "video-guide")

# First 16 hex of sha256 (references/setup.md). A mismatch stops the build: a rebuild must sound the same.
PINS = {
    "voices/en_US-lessac-medium.onnx": "5efe09e699021878",
    "voices/en_US-ryan-high.onnx": "b3990d7606e183ec",
    "voices/ru_RU-irina-medium.onnx": "8ff38212d23da300",
    "kokoro/kokoro-v1.0.onnx": "7d5df8ecf7d4b187",
    "kokoro/voices-v1.0.bin": "bca610b8308e8d99",
}
ENGINE_PIN = {"piper": "piper-tts 1.8.0", "kokoro": "kokoro-onnx 0.7.0"}
# The first letter of a Kokoro voice is its language
KOKORO_LANG = {"a": "en-us", "b": "en-gb", "e": "es", "f": "fr-fr", "h": "hi", "i": "it", "p": "pt-br"}
KOKORO_SNIPPET = """
import sys, soundfile as sf
from kokoro_onnx import Kokoro
model, voices, voice, lang, out = sys.argv[1:6]
samples, rate = Kokoro(model, voices).create(sys.stdin.read(), voice=voice, lang=lang)
sf.write(out, samples, rate)
"""
STRESS = re.compile(r"(?<=[a-z])[AEIOUY]+(?=[a-z])")


def tool(venv: str, name: str) -> str:
    folder = TOOLS / venv
    return str(folder / "Scripts" / f"{name}.exe" if os.name == "nt" else folder / "bin" / name)


def check_pins(files: list[str]) -> None:
    for rel in files:
        path = TOOLS / rel
        if not path.exists():
            sys.exit(f"missing: {path} — run install.py --check")
        h = hashlib.sha256()
        with path.open("rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        if rel in PINS and h.hexdigest()[:16] != PINS[rel]:
            sys.exit(f"checksum mismatch: {path} — see references/setup.md")


def rows(material: Path) -> list[tuple[int, str, float]]:
    """(#, line, pause) of each table row of script.<lang>.md; the last two columns are line and pause."""
    scripts = sorted(material.glob("script.*.md"))
    if len(scripts) != 1:
        sys.exit(f"{material}: {len(scripts)} files script.<lang>.md, expected one")
    out: list[tuple[int, str, float]] = []
    for raw in scripts[0].read_text(encoding="utf-8").splitlines():
        if re.match(r"^\|\s*\d+\s*\|", raw):
            cells = [c.strip() for c in raw.strip().strip("|").split("|")]
            out.append((int(cells[0]), cells[-2], float(cells[-1])))
    if not out:
        sys.exit(f"{scripts[0]}: no rows")
    return out


def shown(line: str) -> tuple[str, list[str]]:
    """The line as text (no `^`, no stress marks) and the words that carried a stress mark."""
    stressed: list[str] = []

    def word(m: re.Match[str]) -> str:
        w = m.group(0)
        if w.isupper() or not STRESS.search(w):
            return w
        stressed.append(w)
        return STRESS.sub(lambda s: s.group(0).lower(), w)

    return re.sub(r"[A-Za-z]+", word, line.replace("^", "")), stressed


def spoken(text: str, say: dict[str, str]) -> str:
    """Spoken forms (`say` in capture.json): the subtitle keeps "API", the voice gets "A P I"."""
    for word, form in say.items():
        text = re.sub(rf"(?<!\w){re.escape(word)}(?!\w)", lambda _, f=form: f, text)
    return text


def synth(engine: str, voice: str, text: str, out: Path) -> None:
    tmp = out.with_suffix(".tmp.wav")
    if engine == "piper":
        cmd = [tool("venv", "piper"), "-m", str(TOOLS / f"voices/{voice}.onnx"), "-f", str(tmp)]
    else:
        lang = KOKORO_LANG.get(voice[0])
        if not lang:
            sys.exit(f"kokoro:{voice}: language not supported here")
        cmd = [tool("kokoro-venv", "python"), "-c", KOKORO_SNIPPET, str(TOOLS / "kokoro/kokoro-v1.0.onnx"), str(TOOLS / "kokoro/voices-v1.0.bin"), voice, lang, str(tmp)]
    r = subprocess.run(cmd, input=text, text=True, encoding="utf-8", capture_output=True, check=False)
    if r.returncode != 0:
        sys.exit(f"{engine} failed: {r.stderr.strip()[-400:]}")
    tmp.replace(out)


def duration(path: Path) -> float:
    with wave.open(str(path)) as w:
        return w.getnframes() / w.getframerate()


def join(parts: list[tuple[Path, float]], out: Path) -> None:
    """All rows in order, each followed by its pause: the sound track."""
    with wave.open(str(parts[0][0])) as first:
        params = first.getparams()
    with wave.open(str(out), "wb") as dst:
        dst.setparams(params)
        for path, pause in parts:
            with wave.open(str(path)) as src:
                dst.writeframes(src.readframes(src.getnframes()))
            dst.writeframes(b"\x00" * int(pause * params.framerate) * params.sampwidth * params.nchannels)


def main() -> None:
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    material = Path(sys.argv[1]).resolve()
    found = re.search(r"^id:\s*([\w./-]+)", (material / "material.yaml").read_text(encoding="utf-8"), re.M)
    if not found or ".." in found.group(1) or found.group(1).startswith("/"):
        sys.exit("material.yaml: no usable id")
    work = WORK / found.group(1)
    say: dict[str, str] = json.loads((material / "capture.json").read_text(encoding="utf-8")).get("say", {})
    voices: dict[str, object] = {}
    stress: dict[int, list[str]] = {}
    seconds = 0.0
    for spec in sys.argv[2:]:
        engine, _, voice = spec.partition(":")
        if engine not in ENGINE_PIN or not re.fullmatch(r"[\w-]+", voice):
            sys.exit(f"unknown voice: {spec}")
        check_pins(["kokoro/kokoro-v1.0.onnx", "kokoro/voices-v1.0.bin"] if engine == "kokoro" else [f"voices/{voice}.onnx"])
        folder = work / "voice" / spec.replace(":", "_")
        folder.mkdir(parents=True, exist_ok=True)
        lines: list[dict[str, object]] = []
        parts: list[tuple[Path, float]] = []
        for num, line, pause in rows(material):
            text, stressed = shown(line)
            if stressed:
                stress[num] = stressed
            say_text = spoken(text, say)
            key = hashlib.sha256(f"{ENGINE_PIN[engine]}\n{spec}\n{say_text}".encode()).hexdigest()[:16]
            out = folder / f"{num:02d}-{key}.wav"
            reused = out.exists()
            if not reused:
                for stale in folder.glob(f"{num:02d}-*.wav"):
                    stale.unlink()
                synth(engine, voice, say_text, out)
            parts.append((out, pause))
            lines.append({"row": num, "file": str(out), "seconds": round(duration(out), 2), "reused": reused, "text": text, "pause": pause, "zoom_share": max(line.find("^"), 0) / len(line)})
        track = folder / "track.wav"
        join(parts, track)
        seconds = round(duration(track), 1)
        voices[spec] = {"rows": lines, "preview": str(track), "total_seconds": seconds}
    report = work / "voice-report.json"
    report.write_text(json.dumps({"material": found.group(1), "voices": voices}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({"report": str(report), "seconds": seconds, "stress_check": stress}, ensure_ascii=False))


if __name__ == "__main__":
    main()
