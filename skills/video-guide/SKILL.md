---
name: video-guide
description: Build a narrated how-to video of a website from a script - local voice, live screen capture with zoom and blur, subtitles, checks. Apply when making a video guide or training clip, or rebuilding one after a UI change.
---

# video-guide

A script table becomes a 1080p clip: live recording of the page, zoom to the field the voice names, the
rest dimmed, subtitles. Change a line or the UI → rebuild with the same commands.

## Quick start

`S` = this skill's `scripts/`, `W` = `<system temp>/video-guide/<material id>`:

```bash
python3 $S/install.py --check                       # tools on this machine
python3 $S/voice.py <material> kokoro:af_heart      # prints the report path
node $S/capture.mjs <material> $W/voice-report.json --base http://localhost:3000
python3 $S/render.py $W/capture/timeline.json --keys   # look at the sheets first
python3 $S/render.py $W/capture/timeline.json          # video.mp4 + video.srt
python3 $S/check.py $W/capture/timeline.json
```

## Workflow

1. **Tools** — `install.py --check`. Something missing → tell the user what and how big, then run
   `install.py` on their yes. It installs into the user's folder, never into the repo
   (`references/setup.md`).
2. **Script** — give a model `references/scriptwriter.md`; files and columns → `references/formats.md`.
   Stop for the owner's approval of the text.
3. **Voice** — before the capture: the audio sets the pace. Only changed lines are synthesised again.
4. **Capture** — a clean browser, local site, test data. Sign-in and fixtures are the project's own setup
   module (`references/formats.md`). Run it from a project that has Playwright, or with the skill's own.
5. **Look** — `render.py --keys`, read every sheet: right field, right screen, everything personal
   blurred. Then look at the raw frames around each page load in `$W/capture/frames`.
6. **Build**, then `check.py` (`--forbid terms.txt` for a closed subject).
7. **Verify** — a model that did not build it runs `references/verifier.md`. Rejected → fix, rebuild.
8. **Owner** watches and listens; hand over the words from `stress_check`.
9. **Publish** — the project's own step, on the owner's command.

## Reference

- `references/formats.md` — material folder, script table, `capture.json`, setup module, choreography.
- `references/scriptwriter.md`, `references/verifier.md` — prompts.
- `references/setup.md` — tools, versions, checksums, voices.

## Quality rules

- [CRITICAL] The page is not painted until the mask is on; a page without it stops the capture, and a mask
  selector that matched nothing deletes the recording. Fix the selector, do not remove it.
- Exit 0 is not acceptance: every build passes steps 7 and 8.
- A signed-in capture works on localhost only. A public page without personal data is captured signed out.
  Someone else's signed-in dashboard is out of scope: say so and ask the owner.

## Notes

- The submit event is blocked; a button that sends by script is not. For a final button use `hover`, then
  `goto` to a page seeded with the result.
- Speech-to-text (Whisper) is optional and not installed by the skill; its text goes to
  `check.py --transcript`.
- The full render takes about 2.5 times the clip's length: run it in the background.
