---
name: video-guide
description: Narrated how-to videos of a website or app (screen recording, voice, subtitles). Apply when creating, rebuilding, checking or publishing a video guide, tutorial or training clip.
---

# video-guide

Procedure → skill `video-guide`.

- **Order:** script (model) → the owner approves the text → voice, capture, build (programs) → check
  (program), verify (a model that did not build it, every build) → the owner watches → publish only on
  the owner's command.
- **Length first:** an explanation up to 45 s, a procedure up to 60 s; longer → split into clips.
- **Tools run on the machine:** installed by the skill's `install.py` into the user's folder when the skill
  is first used. No cloud voice, no API key; nothing of them in git.
- **Sources live in git, results do not:** script, passport and capture plan are committed; voice, frames
  and video are rebuilt in the system temp folder.
- [CRITICAL] **Personal data never reaches a frame.** Record a local site with test data; blur names,
  emails and codes. Never go around the capture's mask guard.
- [CRITICAL] The capture never submits a form, never signs in to a live site.
- Several audiences → one folder each; list what is closed to an audience in a terms file and check every
  build against it (text, voice and picture).
