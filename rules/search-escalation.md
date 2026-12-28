---
name: search-escalation
description: Source-retrieval ladder for research. Apply when searching the web for information.
---

# search-escalation

Search is a ladder, not a flat attempt. Escalate — do not stop at level 1:

1. **websearch** — open results, first pass.
2. **fetch the page** — when websearch returned only a snippet, pull the full URL.
3. **full browser** (`playwright`, a separate one, no accounts) — JS render, pagination, soft-paywall, sites closed to fetch. A
   **403 / anti-bot block / challenge page / empty body** from fetch IS "closed to fetch": the browser
   runs JS with real headers and usually gets through. It is a rung to CLIMB, not a wall.
   - **The page needs a sign-in** → the owner's Chrome, by the table in `browser-use`: open in one profile → work
     there; in several → ask which; in none → ask through which profile.
   - **Closed by country** → say so and propose `geo-browse` (paid); start it only with the owner's consent.

[CRITICAL] A fetch that **403s / errors / returns a block** is a FETCH failure, not a "couldn't read"
verdict — climb to the browser (level 3) before reporting anything. "Not found" / "couldn't read" is
allowed only after the ladder is exhausted, not at level 1 or 2. Report which level produced the result
(fallback-with-disclosure).

## Video / audio / voice sources (YouTube, Vimeo, podcasts, live/recorded streams — retrieval)
Use **yt-dlp** (CLI, no API key, 1000+ sites) plus local **whisper** for speech. Reading/hearing a
source ≠ watching it — pull the text, cheapest tier first:

- **subtitles / captions (cheapest):** prefer real uploaded subs, fall back to auto-ASR.
  `yt-dlp --list-subs <url>` shows what exists; `--write-sub --sub-lang <lang> --skip-download`
  grabs human subtitles, `--write-auto-sub` the auto-generated ones. Read the `.vtt`/`.srt` as the
  transcript. `--sub-format srt/best` and `--convert-subs srt` normalize the format.
- **no subtitles → speech-to-text:** for uncaptioned video, **podcasts, or streams**, or when only
  an audio stream is reachable — get the audio (`yt-dlp -x --audio-format mp3 <url>`, or `ffmpeg` to
  capture a stream URL / a live `yt-dlp` recording), then transcribe **locally with whisper**
  (whisper.cpp / faster-whisper — no API key). A cloud S2T (Whisper API / Deepgram / AssemblyAI) →
  **project-bound MCP** only if local whisper can't keep up (scale, diarization, real-time).
- **metadata:** `yt-dlp --dump-json <url>` — title, description, chapters, duration, channel, views.
- **search:** `yt-dlp "ytsearch10:<query>" --dump-json`.

Escalate to the full browser (Playwright, level 3) only for interactive/authed video pages yt-dlp
can't reach. The official YouTube Data API (structured search at scale, comments, analytics) → a
**project-bound MCP** (OAuth/key, REGISTRY) — not needed to read/transcribe. `yt-dlp` is a
standalone CLI, installed when needed (see `env-setup`).
