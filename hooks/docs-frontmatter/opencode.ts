// docs-frontmatter: non-blocking — warns when a doc under a docs/ tree is written without the project-docs
// frontmatter (type/status/tags/project). Never throws — a nudge, not a gate.
// opencode 2.x plugin (measured vs opencode 2.3.0). Install: copy to ./.opencode/plugins/docs-frontmatter.ts AND register it in the
// project's opencode.json  ->  "plugins": ["./.opencode/plugins/docs-frontmatter.ts"]  (an unlisted file is NOT loaded).
// 2.x shape: default export { id, setup(ctx) }; hook via ctx.tool.hook("execute.before"|"execute.after", fn);
// event = {tool, input} (edit/write: input.path; patch: input.patchText; shell: input.command); THROW blocks.
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

const REQUIRED = ["type", "status", "tags", "project"]

export default {
  id: "docs-frontmatter",
  async setup(ctx: any) {
    const dir: string = ctx.location?.directory ?? process.cwd() // service cwd is NOT the project
    await ctx.tool.hook("execute.after", async (event: any) => {
      if (!["edit", "write"].includes(event.tool)) return
      const p = event.input?.path
      if (typeof p !== "string" || !p) return
      if (!/\.md$/.test(p) || p.includes("/.agents/")) return
      if (!/(^|\/)docs\//.test(p)) return
      let text = ""
      try { text = readFileSync(resolve(dir, p), "utf8") } catch { return }
      const first = text.split(/\r?\n/).find((l) => l.trim() !== "") ?? ""
      if (first.trim() !== "---") {
        console.error(`docs-frontmatter: ${p} — no YAML frontmatter. Add ${REQUIRED.join("/")} (project-docs rule).`)
        return
      }
      const m = text.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---/)
      const block = m ? m[1] : ""
      const missing = REQUIRED.filter((k) => !new RegExp(`^${k}:`, "m").test(block))
      if (missing.length) console.error(`docs-frontmatter: ${p} — frontmatter missing key(s): ${missing.join(" ")} (project-docs).`)
    })
  },
}
