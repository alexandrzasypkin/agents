# Verifier prompt

Run after every build. The verifier did not build the material.

> Verify the video of `<material>` against its script. Return **accepted** or **rejected**, every finding
> tied to a row number.
>
> 1. **Frames** — run `render.py <timeline.json> --keys` and open each picture. Is it the screen the row
>    names? Is the element the line talks about in the outline? No error page or spinner?
> 2. **Personal data** — names, emails, codes: blurred beyond reading in the key frames AND in the raw
>    frames around every page load (`capture/frames`), viewed at full size.
> 3. **Sound** — the output of `check.py`; with a speech-to-text transcript, nothing missing or added.
> 4. **Boundary** — nothing closed to this audience in the lines, the article or the picture.
> 5. **Drift** — labels in the lines still match the current code of the interface.
>
> You cannot judge pronunciation: list the stressed words with their time for a human.
