// boundary-guard: ADVISORY on opencode — a plugin can only block (throw), and this guard is an approval prompt, not a
// wall, so it warns and lets the write through (Claude gets the real prompt via guard.sh).
// Patterns: .agents/hooks/boundary-guard/patterns.conf (one `<ERE path pattern><TAB><reason>` per line); no conf -> no-op.
// opencode 2.x plugin (measured vs opencode 2.3.0). Install: copy to ./.opencode/plugins/boundary-guard.ts AND register it in the
// project's opencode.json  ->  "plugins": ["./.opencode/plugins/boundary-guard.ts"]  (an unlisted file is NOT loaded).
// 2.x shape: default export { id, setup(ctx) }; hook via ctx.tool.hook("execute.before"|"execute.after", fn);
// event = {tool, input} (edit/write: input.path; patch: input.patchText; shell: input.command); THROW blocks.
import { readFileSync } from "node:fs"

const CONF = ".agents/hooks/boundary-guard/patterns.conf"

function loadPatterns(): Array<[RegExp, string]> {
  try {
    return readFileSync(CONF, "utf8")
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
    await ctx.tool.hook("execute.before", async (event: any) => {
      if (!["edit", "write", "patch"].includes(event.tool)) return
      const a = event.input || {}
      const paths: string[] =
        event.tool === "patch" && typeof a.patchText === "string"
          ? [...a.patchText.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map((m: any) => m[1].trim())
          : typeof a.path === "string" ? [a.path] : []
      for (const fp of paths)
        for (const [re, reason] of loadPatterns())
          if (re.test(fp)) {
            console.warn(`[boundary-guard] ${reason} — confirm this write is intended. (advisory: opencode plugin cannot prompt)`)
            return
          }
    })
  },
}
