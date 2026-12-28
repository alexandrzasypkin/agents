# Scriptwriter prompt

Fill `<…>` and give it to the model.

> Prepare the script of a short <language> video guide for <audience> of <product>: «<task>».
>
> Source: `<guide or spec>`. Check every step against the code of the interface (read-only): take button
> and field labels word for word from the interface, not from the guide. Where they disagree, list the
> mismatches separately and do not choose yourself.
>
> Script: 3–7 steps in the table of `references/formats.md`, up to <45 | 60> s in all at about 140 words a
> minute, pauses included. Each line is 1–2 sentences: where to click, what to type, what the user sees
> next. Put `^` before the word that names the target. Mark a stressed vowel in CAPS only where a voice
> may misread a word. Leave out numbers that change; say where the user sees them.
>
> Not for this audience: <terms file or "nothing">.
>
> Also write the article: the same steps as a short text.
>
> Return the script, the article and the mismatch list. Do not capture, voice or build anything.
