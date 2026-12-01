// agents-md-guard: cap the AGENTS.md lessons block (in markers), block only an edit that ADDS a bullet while over
// the cap. Mirrors hooks/agents-md-guard/lessons-cap.sh. No markers -> inert.
// opencode 2.x plugin (measured vs opencode 2.3.0). Install: copy to ./.opencode/plugins/agents-md-guard.ts AND register it in the
// project's opencode.json  ->  "plugins": ["./.opencode/plugins/agents-md-guard.ts"]  (an unlisted file is NOT loaded).
// 2.x shape: default export { id, setup(ctx) }; hook via ctx.tool.hook("execute.before"|"execute.after", fn);
// event = {tool, input} (edit/write: input.path; patch: input.patchText; shell: input.command); THROW blocks.
import { readFileSync } from "node:fs"
import { basename, resolve } from "node:path"

const START = /<!--\s*lessons:start(?:\s+max=(\d+))?\s*-->/i
const END = /<!--\s*lessons:end\s*-->/i

function block(text: string): [number, number] | null {
  const m = START.exec(text)
  if (!m) return null
  const rest = text.slice(m.index + m[0].length)
  const e = END.exec(rest)
  if (!e) return null
  const seg = rest.slice(0, e.index)
  const n = (seg.match(/^-\s/gm) || []).length
  return [n, m[1] ? parseInt(m[1], 10) : 12]
}

export default {
  id: "agents-md-guard",
  async setup(ctx: any) {
    const dir: string = ctx.location?.directory ?? process.cwd() // service cwd is NOT the project
    await ctx.tool.hook("execute.before", async (event: any) => {
      if (!["edit", "write"].includes(event.tool)) return
      const a = event.input || {}
      const fp: string = typeof a.path === "string" && a.path ? resolve(dir, a.path) : ""
      if (!fp || basename(fp) !== "AGENTS.md") return

      let before = ""
      try { before = readFileSync(fp, "utf8") } catch { before = "" }

      let after: string
      if (typeof a.content === "string") after = a.content
      else {
        const old = typeof a.oldString === "string" ? a.oldString : ""
        const nw = typeof a.newString === "string" ? a.newString : ""
        if (!old) return
        after = a.replaceAll ? before.split(old).join(nw) : before.replace(old, nw)
      }

      const bi = block(after)
      if (!bi) return
      const [afterN, mx] = bi
      const beforeN = block(before)?.[0] ?? 0
      if (afterN > mx && afterN > beforeN)
        throw new Error(
          `agents-md-guard: the AGENTS.md lessons block is capped at max=${mx} bullets ` +
            `(this edit takes it ${beforeN}->${afterN}). The anchor is a POINTER — merge/drop a line ` +
            `whose home is a rule/REGISTRY/docs, or raise max= on the marker with a REGISTRY note.`,
        )
    })
  },
}
