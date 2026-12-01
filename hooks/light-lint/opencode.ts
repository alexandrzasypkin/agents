// light-lint: non-blocking — lints the just-edited file by extension, never throws. (2.x ctx has no `$`; uses spawnSync.)
// opencode 2.x plugin (measured vs opencode 2.3.0). Install: copy to ./.opencode/plugins/light-lint.ts AND register it in the
// project's opencode.json  ->  "plugins": ["./.opencode/plugins/light-lint.ts"]  (an unlisted file is NOT loaded).
// 2.x shape: default export { id, setup(ctx) }; hook via ctx.tool.hook("execute.before"|"execute.after", fn);
// event = {tool, input} (edit/write: input.path; patch: input.patchText; shell: input.command); THROW blocks.
import { spawnSync } from "node:child_process"
import { resolve } from "node:path"

const run = (cmd: string, args: string[]) => { try { spawnSync(cmd, args, { stdio: "ignore", timeout: 60000 }) } catch {} }

export default {
  id: "light-lint",
  async setup(ctx: any) {
    const dir: string = ctx.location?.directory ?? process.cwd() // service cwd is NOT the project
    await ctx.tool.hook("execute.after", async (event: any) => {
      if (!["edit", "write"].includes(event.tool)) return
      const raw = event.input?.path
      if (typeof raw !== "string" || !raw) return
      const p = resolve(dir, raw)
      if (p.endsWith(".py")) run("ruff", ["check", p])
      else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(p)) run("npx", ["--no-install", "eslint", p])
      else if (p.endsWith(".sh")) run("shellcheck", [p])
      else if (/\.(pl|pm)$/.test(p)) run("perl", ["-c", p])
    })
  },
}
