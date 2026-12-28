#!/usr/bin/env python3
"""Checks a program can make on the finished video. Passing is not acceptance (references/verifier.md).

  check.py <timeline.json> [--video out.mp4] [--forbid terms.txt] [--transcript heard.txt]

- every line is heard, nothing sounds outside the lines; the video is as long as the timeline;
- --forbid: terms that must not appear in the lines (one per line; ALL CAPS = case-sensitive);
- --transcript: text a speech-to-text tool heard in the video; reports the script words it did not hear.
Exit 1 when something is wrong.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path


def words(text: str) -> list[str]:
    return re.findall(r"\w+", text.lower())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("timeline")
    for name in ("--video", "--forbid", "--transcript"):
        ap.add_argument(name)
    a = ap.parse_args()
    tl_path = Path(a.timeline).resolve()
    rows = json.loads(tl_path.read_text(encoding="utf-8"))["rows"]
    video = Path(a.video) if a.video else tl_path.parent.parent / "video.mp4"
    bad: list[str] = []
    if not video.exists():
        sys.exit(f"no video {video}: run render.py first")
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)], capture_output=True, text=True, check=True)
    length = float(probe.stdout)
    if abs(length - rows[-1]["end"]) > 0.3:
        bad.append(f"video {length:.2f} s, timeline {rows[-1]['end']:.2f} s")

    log = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(video), "-vn", "-af", "silencedetect=noise=-45dB:d=0.2", "-f", "null", "-"], capture_output=True, text=True, check=True).stderr
    marks = [(k, float(t)) for k, t in re.findall(r"silence_(start|end): (-?[\d.]+)", log)]
    sound: list[tuple[float, float]] = []
    on: float | None = 0.0
    for kind, t in marks:
        if kind == "start" and on is not None:
            if t - on > 0.02:
                sound.append((on, t))
            on = None
        elif kind == "end":
            on = t
    if on is not None and length - on > 0.05:
        sound.append((on, length))
    for r in rows:
        lo, hi = r["start"], r["start"] + r["seconds"]
        heard = sum(max(0.0, min(e, hi) - max(s, lo)) for s, e in sound)
        if heard < 0.5 * r["seconds"]:
            bad.append(f"row {r['row']}: {heard:.1f} s of sound in a {r['seconds']:.1f} s line")
    for s, e in sound:
        if not any(s >= r["start"] - 0.15 and e <= r["start"] + r["seconds"] + 0.15 for r in rows):
            bad.append(f"sound outside the lines: {s:.2f}-{e:.2f} s")

    text = "\n".join(r["text"] for r in rows)
    if a.forbid:
        for raw in Path(a.forbid).read_text(encoding="utf-8").splitlines():
            term = raw.strip()
            if term and not term.startswith("#") and re.search(rf"(?<!\w){re.escape(term)}(?!\w)", text, 0 if term.isupper() else re.I):
                bad.append(f"forbidden term: {term}")
    if a.transcript:
        heard_words = set(words(Path(a.transcript).read_text(encoding="utf-8")))
        for r in rows:
            missed = [w for w in words(r["text"]) if w not in heard_words and not w.isdigit()]
            if missed:
                bad.append(f"row {r['row']} not heard: {', '.join(missed)}")

    print(json.dumps({"video": str(video), "seconds": round(length, 2), "mb": round(video.stat().st_size / 1e6, 2), "lines": len(rows), "problems": bad}, ensure_ascii=False, indent=1))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
