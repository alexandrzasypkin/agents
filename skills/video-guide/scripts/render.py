#!/usr/bin/env python3
"""Render the captured frames into the video: zoom, dim, outline, subtitles, voice.

  render.py <timeline.json> --keys        key frames and contact sheets only: look before the full build
  render.py <timeline.json> [out.mp4]     the video and its .srt

Per row: wide shot until the `^` word, a 1 s eased zoom to the target with the rest dimmed and the target
outlined, the action in close-up, a move to where the result shows, an eased zoom out, a hold.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path
from typing import TypedDict

from voice import tool

try:
    from PIL import Image, ImageDraw, ImageFont
except ModuleNotFoundError:  # not in this Python: the skill's own environment has it
    own = tool("kokoro-venv", "python")
    if Path(sys.executable) == Path(own) or not Path(own).exists():
        sys.exit("Pillow is missing: run install.py --check")
    sys.exit(subprocess.run([own, *sys.argv], check=False).returncode)

FPS = 30
OUT_W, OUT_H = 1920, 1080
ACCENT = (232, 163, 61)
FONTS = (
    os.environ.get("VIDEO_GUIDE_FONT", ""),
    "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    "C:/Windows/Fonts/arial.ttf",
)
MAX_ZOOM = 2.2
ZOOM_IN, ZOOM_OUT, MOVE, HOLD, WIDE_HOLD = 1.0, 0.8, 0.5, 0.8, 0.6


class Box(TypedDict):
    x: float
    y: float
    w: float
    h: float


class Row(TypedDict):
    row: int
    start: float
    end: float
    zoom: float
    act: list[float]
    cut: float | None
    target: Box | None
    result: Box | None
    text: str
    seconds: float


Rect = tuple[float, float, float, float]  # x, y, w, h in capture pixels


def ease(p: float) -> float:
    p = min(max(p, 0.0), 1.0)
    return p * p * (3 - 2 * p)


def lerp(a: Rect, b: Rect, p: float) -> Rect:
    return (a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p, a[3] + (b[3] - a[3]) * p)


def frame_rect(b: Box | None, vw: float, vh: float) -> Rect:
    """Camera rect around a box: padded, 16:9, not closer than MAX_ZOOM, inside the page."""
    if b is None:
        return (0, 0, vw, vh)
    pad = 80
    w = max(b["w"] + 2 * pad, (b["h"] + 2 * pad) * vw / vh, vw / MAX_ZOOM)
    w = min(w, vw)
    h = w * vh / vw
    cx, cy = b["x"] + b["w"] / 2, b["y"] + b["h"] / 2
    x = min(max(cx - w / 2, 0), vw - w)
    y = min(max(cy - h / 2, 0), vh - h)
    return (x, y, w, h)


def plan(rows: list[Row], vw: float, vh: float) -> list[tuple[Rect, bool]]:
    """Per row: the camera rect it starts from and whether it ends with a zoom out.

    A row too short to zoom out after its action holds the close-up; the next row
    then moves from there to its own target instead of jumping through the wide shot.
    """
    wide: Rect = (0, 0, vw, vh)
    out: list[tuple[Rect, bool]] = []
    start = wide
    for r in rows:
        zooms_out = r["act"][1] + HOLD + ZOOM_OUT <= r["end"]
        out.append((start, zooms_out))
        start = wide if zooms_out else frame_rect(r["result"], vw, vh)
    return out


def camera(r: Row, start: Rect, zooms_out: bool, t: float, vw: float, vh: float) -> tuple[Rect, float, Box | None]:
    """Camera rect, highlight strength 0..1 and the highlighted box at time t of row r."""
    wide: Rect = (0, 0, vw, vh)
    zr, rr = frame_rect(r["target"], vw, vh), frame_rect(r["result"], vw, vh)
    act_end = r["act"][1]
    fade = min(1.0, max(0.0, (r["end"] - t) / 0.3))
    if t < r["zoom"]:
        return start, 0.0, r["target"]
    if t < r["zoom"] + ZOOM_IN:
        p = ease((t - r["zoom"]) / ZOOM_IN)
        return lerp(start, zr, p), p, r["target"]
    if t < act_end:
        return zr, 1.0 if zooms_out else fade, r["target"]
    # After a page load the old target means nothing on the new page: cut to the result.
    p = 1.0 if r.get("cut") is not None else ease((t - act_end) / MOVE)
    at = lerp(zr, rr, p)
    hl = r["result"] if p > 0.5 else r["target"]
    # Hold the close-up while the line speaks; zoom out at its end, then a short wide hold.
    out = max(act_end + HOLD, r["end"] - ZOOM_OUT - WIDE_HOLD)
    if not zooms_out or t < out:
        return at, 1.0 if zooms_out else fade, hl
    q = ease((t - out) / ZOOM_OUT)
    return lerp(rr, wide, q), 1.0 - q, r["result"]


def subtitle(img: Image.Image, text: str, font: ImageFont.FreeTypeFont) -> None:
    draw = ImageDraw.Draw(img, "RGBA")
    words, lines, cur = text.split(), list[str](), ""
    for w in words:
        trial = f"{cur} {w}".strip()
        if draw.textlength(trial, font=font) > OUT_W * 0.78 and cur:
            lines.append(cur)
            cur = w
        else:
            cur = trial
    lines.append(cur)
    lh = int(font.size * 1.35)
    top = OUT_H - 60 - lh * len(lines)
    width = max(draw.textlength(s, font=font) for s in lines)
    draw.rounded_rectangle(((OUT_W - width) / 2 - 28, top - 16, (OUT_W + width) / 2 + 28, OUT_H - 60 + 12), 14, fill=(0, 0, 0, 170))
    for i, s in enumerate(lines):
        draw.text(((OUT_W - draw.textlength(s, font=font)) / 2, top + i * lh), s, font=font, fill=(245, 245, 245))


def compose(src: Image.Image, rect: Rect, strength: float, hl: Box | None, accent: tuple[int, int, int]) -> Image.Image:
    x, y, w, h = rect
    img = src.resize((OUT_W, OUT_H), Image.Resampling.BICUBIC, box=(x, y, x + w, y + h))
    if strength > 0.01 and hl is not None:
        sx, sy = OUT_W / w, OUT_H / h
        pad = 10
        bx0, by0 = (hl["x"] - x) * sx - pad, (hl["y"] - y) * sy - pad
        bx1, by1 = (hl["x"] + hl["w"] - x) * sx + pad, (hl["y"] + hl["h"] - y) * sy + pad
        shade = Image.new("L", (OUT_W, OUT_H), int(150 * strength))
        ImageDraw.Draw(shade).rounded_rectangle((bx0, by0, bx1, by1), 12, fill=0)
        img.paste((0, 0, 0), mask=shade)
        ImageDraw.Draw(img, "RGBA").rounded_rectangle((bx0, by0, bx1, by1), 12, outline=accent + (int(255 * strength),), width=4)
    return img


def stamp(t: float) -> str:
    ms = round(t * 1000)
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def srt(rows: list[Row]) -> str:
    """Cues of up to ~84 characters; inside a line time is shared by length."""
    cues: list[str] = []
    for r in rows:
        parts, cur = list[str](), ""
        for w in r["text"].split():
            if cur and len(cur) + len(w) + 1 > 84:
                parts.append(cur)
                cur = w
            else:
                cur = f"{cur} {w}".strip()
        parts.append(cur)
        t, total = r["start"], sum(len(p) for p in parts)
        for p in parts:
            d = r["seconds"] * len(p) / total
            cues.append(f"{len(cues) + 1}\n{stamp(t)} --> {stamp(t + d)}\n{p}\n")
            t += d
    return "\n".join(cues)


def main() -> None:
    args = [a for a in sys.argv[1:] if a != "--keys"]
    if not args:
        sys.exit(__doc__)
    tl_path = Path(args[0]).resolve()
    tl = json.loads(tl_path.read_text(encoding="utf-8"))
    work = tl_path.parent.parent
    frames_dir = tl_path.parent / "frames"
    t0: float = tl["t0"]
    vw, vh = float(tl["view"]["width"]), float(tl["view"]["height"])
    frames: list[tuple[float, str]] = [(f["t"] - t0, f["file"]) for f in tl["frames"]]
    rows: list[Row] = tl["rows"]
    end = rows[-1]["end"]
    font_file = next((f for f in FONTS if f and Path(f).exists()), None)
    if not font_file:
        sys.exit("no font found: set VIDEO_GUIDE_FONT to a .ttf that covers the subtitles")
    font = ImageFont.truetype(font_file, 38)
    a = tl.get("accent")
    accent = (int(a[1:3], 16), int(a[3:5], 16), int(a[5:7], 16)) if a else ACCENT
    plans = plan(rows, vw, vh)
    cache: tuple[str, Image.Image] | None = None

    def at(t: float) -> Image.Image:
        nonlocal cache
        i = next(j for j, r in enumerate(rows) if r["start"] <= t < r["end"] or j == len(rows) - 1)
        row = rows[i]
        cut = row.get("cut")
        tf = cut if cut is not None and cut <= t < row["act"][1] else t
        fi = 0
        while fi + 1 < len(frames) and frames[fi + 1][0] <= tf:
            fi += 1
        name = frames[fi][1]
        if cache is None or cache[0] != name:
            cache = (name, Image.open(frames_dir / name).convert("RGB"))
        rect, strength, hl = camera(row, plans[i][0], plans[i][1], t, vw, vh)
        img = compose(cache[1], rect, strength, hl, accent)
        subtitle(img, row["text"], font)
        return img

    if "--keys" in sys.argv:
        keys = work / "keys"
        keys.mkdir(exist_ok=True)
        for old in keys.glob("*.png"):
            old.unlink()
        shots: list[tuple[str, Image.Image]] = []
        for r in rows:
            for label, t in (("wide", r["start"] + 0.1), ("target", r["act"][0]), ("result", min(r["act"][1] + MOVE + 0.1, r["end"] - 0.05)), ("end", r["end"] - 0.05)):
                img = at(t)
                img.save(keys / f"{r['row']:02d}-{label}.png")
                shots.append((f"{r['row']} {label} {t:.1f}s", img.resize((640, 360))))
        sheets: list[str] = []
        for s in range(0, len(shots), 12):
            sheet = Image.new("RGB", (640 * 3, 390 * 4))
            draw = ImageDraw.Draw(sheet)
            for k, (label, img) in enumerate(shots[s : s + 12]):
                x, y = k % 3 * 640, k // 3 * 390
                sheet.paste(img, (x, y + 30))
                draw.text((x + 8, y + 2), label, font=ImageFont.truetype(font_file, 20), fill="white")
            path = keys / f"sheet-{s // 12 + 1}.png"
            sheet.save(path)
            sheets.append(str(path))
        print(json.dumps({"sheets": sheets, "frames": len(shots)}))
        return

    out = Path(args[1]) if len(args) > 1 else work / "video.mp4"
    enc = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{OUT_W}x{OUT_H}", "-r", str(FPS),
         "-i", "-", "-i", tl["preview"], "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", str(out)],
        stdin=subprocess.PIPE,
    )
    assert enc.stdin is not None
    for k in range(int(end * FPS)):
        enc.stdin.write(at(k / FPS).tobytes())
    enc.stdin.close()
    if enc.wait() != 0:
        sys.exit("ffmpeg failed")
    out.with_suffix(".srt").write_text(srt(rows), encoding="utf-8")
    print(json.dumps({"video": str(out), "srt": str(out.with_suffix(".srt")), "seconds": round(end, 2), "mb": round(out.stat().st_size / 1e6, 2)}))


if __name__ == "__main__":
    main()
