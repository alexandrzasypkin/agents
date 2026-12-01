// baseline-guard for opencode 2.x (measured against opencode 2.3.0, 2026-12-01).
// Install GLOBALLY: copy to ~/.config/opencode/plugins/baseline-guard.ts AND list it in
// ~/.config/opencode/opencode.jsonc  ->  "plugins": ["<abs path to that file>"]  (then `opencode service restart`).
// ONE detector (law 4): this plugin only translates opencode's tool events into the payload guard.sh already parses
// (edit/write/patch paths AND shell redirects/cp/mv/rm/tee/sed -i … into ~/.agents) and throws on its deny (exit 2).
// Hard-deny, not "ask", by design: the baseline is owner-only. To edit it from opencode, disable this plugin.
// NB: the service's process.cwd() is NOT the project -> relative paths resolve against ctx.location.directory.
// No import on purpose: 2.x only needs a default export { id, setup }.
import { spawnSync } from "node:child_process"
import * as os from "node:os"
import * as path from "node:path"

const GUARD = path.join(os.homedir(), ".agents", "hooks", "baseline-guard", "guard.sh")

export default {
  id: "baseline-guard",
  async setup(ctx: any) {
    const dir: string = ctx.location?.directory ?? process.cwd()
    await ctx.tool.hook("execute.before", async (event: any) => {
      const i = event.input || {}
      let payload: any
      if (event.tool === "edit" || event.tool === "write") {
        if (typeof i.path !== "string" || !i.path) return
        payload = { tool_name: "Write", tool_input: { file_path: path.resolve(dir, i.path) } }
      } else if (event.tool === "patch") {
        if (typeof i.patchText !== "string") return
        // guard.sh resolves relative to its own cwd -> run it IN the project dir
        payload = { tool_name: "apply_patch", tool_input: { patch: i.patchText } }
      } else if (event.tool === "shell" || event.tool === "bash") {
        if (typeof i.command !== "string" || !i.command) return
        payload = { tool_name: "Bash", tool_input: { command: i.command } }
      } else return
      const r = spawnSync("bash", [GUARD, "--deny"], { input: JSON.stringify(payload), cwd: dir, encoding: "utf8", timeout: 10000 })
      if (r.status === 2) throw new Error("baseline-guard: " + ((r.stderr || "").trim() || "writing to ~/.agents needs explicit approval. Reading is free."))
    })
  },
}
