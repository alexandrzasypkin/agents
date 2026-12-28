# video-guide — local tools

Everything runs on the machine; the network is used once, to download. `install.py --check` reports,
`install.py` installs what is missing. Folder: `~/.local/share/video-guide` (`VIDEO_GUIDE_TOOLS`
overrides; an existing `~/.local/share/make-tutorial` is reused). To remove the tools, delete the folder.

| Tool | Installed by | Version / sha256 (first 16) |
|---|---|---|
| ffmpeg, ffprobe, Node ≥ 20, Python ≥ 3.11 | system package manager, by the user | any recent |
| Kokoro engine, Pillow | `install.py` → `kokoro-venv/` | kokoro-onnx 0.7.0, onnxruntime 1.32.0 |
| Kokoro model, 310 MB | `install.py` → `kokoro/kokoro-v1.0.onnx` | `7d5df8ecf7d4b187` |
| Kokoro voices, 27 MB | `install.py` → `kokoro/voices-v1.0.bin` | `bca610b8308e8d99` |
| Playwright | the project's own, else `install.py` → `node/` | 1.60.0 |
| Chromium | the one already in the shared Playwright folder; downloaded only if there is none | any revision |

The checksums are checked before every build: a rebuild sounds like the approved clip.

**Voices.** `kokoro:af_heart` is the tested English one; the first letter is the language: `a` American,
`b` British, `e` Spanish, `f` French, `h` Hindi, `i` Italian, `p` Portuguese. Kokoro has no Russian:
use Piper (`piper:ru_RU-irina-medium`), by hand into `venv/` (`pip install piper-tts==1.8.0`) and
`voices/` (huggingface.co/rhasspy/piper-voices, `.onnx` + `.onnx.json`).

A font that covers the subtitles is taken from the system; `VIDEO_GUIDE_FONT` sets another.
