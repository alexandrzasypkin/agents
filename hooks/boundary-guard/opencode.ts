// boundary-guard: a write to a boundary-sensitive path asks for approval (opencode's native prompt).
// Patterns: .agents/hooks/boundary-guard/patterns.conf (one `<ERE path pattern><TAB><reason>` per line); no conf -> no-op.
// opencode 2.x plugin (measured vs opencode 2.3.0). Install: copy to ./.opencode/plugins/boundary-guard.ts AND register it in the
// project's opencode.json  ->  "plugins": ["./.opencode/plugins/boundary-guard.ts"]  (an unlisted file is NOT loaded).
// NATIVE "ask": ctx.permission.hook("evaluate", ev) with ev.effect = "ask" raises opencode's approval prompt.
// ev = {action, resources, effect, message}; action "shell" -> resources are the command segments;
// action "edit" -> resources are paths RELATIVE to the project dir.
import { readFileSync } from "node:fs"
import * as path from "node:path"

const CONF = ".agents/hooks/boundary-guard/patterns.conf"

// NB: the opencode 2.x service's process.cwd() is NOT the project — use ctx.location.directory.
function loadPatterns(dir: string): Array<[RegExp, string]> {
  try {
    return readFileSync(path.join(dir, CONF), "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"))
      .map((l) => {
        const [pat, ...rest] = l.split("\t")
        return [new RegExp(pat), rest.join("\t").trim() || "boundary-sensitive path"] as [RegExp, string]
      })
  } catch {
    return []
  }
}

export default {
  id: "boundary-guard",
  async setup(ctx: any) {
    const dir: string = ctx.location?.directory ?? process.cwd()
    await ctx.permission.hook("evaluate", async (ev: any) => {
      if (ev.action !== "edit" || ev.effect === "deny") return
      const pats = loadPatterns(dir)
      if (!pats.length) return
      for (const r of ev.resources as string[])
        for (const form of [r, path.resolve(dir, r)])
          for (const [re, reason] of pats)
            if (re.test(form)) {
              ev.effect = "ask"
              ev.message = `boundary-guard: ${reason} — confirm this write is intended.`
              return
            }
    })
  },
}
