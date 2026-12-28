# video-guide — formats

## Material folder (in git)

```
<material>/
  material.yaml     passport: id (required), audience, lang, version, source_doc, status
  script.<lang>.md  shots + narrator lines
  capture.json      the machine form of the rows
  setup.mjs         optional: sign-in and test data (or one shared by several materials)
  article.<lang>.md optional: the same steps as text
```

`id` names the work folder: `<system temp>/video-guide/<id>/`.

## Script table

One row per shot. The first column is the number, the **last two** are `line` and `pause` (seconds); the
columns between are for people.

| # | url | target | actions | result | mask | line | pause |
|---|---|---|---|---|---|---|---|
| 1 | `/account` | «Invite» button | click | panel opens | email, name | Open your account and click ^Invite. | 0.5 |

- `line` — 1–2 sentences: where to click, what to type, what appears. Labels exactly as on screen.
- `^` before a word: the zoom starts there.
- Stressed vowel in CAPS (`RefErrals`) where a voice may misread a word: removed before synthesis, the
  word goes to the list a human checks by ear.

## capture.json

```json
{
  "base": "http://localhost:3000",
  "start": "/account",
  "setup": "setup.mjs",
  "browser_locale": "en-US", "timezone": "UTC", "accent": "#e8a33d",
  "say": {"API": "A P I"},
  "mask": ["#people td:nth-child(1)"],
  "hide": [".cookie-banner"],
  "seed": [{"name": "code", "find": "DEMO-CODE", "hidden_before_row": 3}],
  "rows": {
    "1": {"prepare": [{"scroll": "#invite"}], "target": ["#invite button"],
          "actions": [{"click": "#invite button", "wait": ".panel"}], "result": [".panel"]}
  }
}
```

- `mask` — blurred on every page; emails are blurred always. `hide` — removed from view.
- `say` — spoken form; the subtitle keeps the original.
- `actions`: `click` | `hover` | `type` + `text` (letter by letter) | `fill` + `text` | `goto`; each may
  add `wait` (a selector).
- `seed` — `setup` creates it; its table row stays hidden until the shot that "creates" it.
  `{seed.<name>}` in `start` and `goto` is replaced by the value `setup` returned.

## Setup module

```js
export default async function setup({ base, plan, material }) {
  // create a short LOCAL session and the fixtures of plan.seed; if something fails, undo and throw
  return { cookies: [/* Playwright cookies */], vars: { code: '42' }, teardown: async () => { /* undo */ } };
}
```

A session row in the local database, no password. `teardown` runs after a failed capture too.

## Choreography of a row

1. wide shot until the `^` word;
2. eased 1 s zoom to `target`, the rest dimmed, the target outlined;
3. the action in close-up, with the program's own cursor;
4. move to `result`, zoom out at the end of the line. A row too short for it holds the close-up and the
   next row moves on from there.

A page load inside a row becomes a cut. Date pickers follow `browser_locale`, not the site.
