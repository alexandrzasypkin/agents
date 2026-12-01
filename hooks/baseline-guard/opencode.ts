// baseline-guard for opencode 2.x (measured against opencode 2.3.0 bundle, 2026-12-01).
// Install GLOBALLY: copy to ~/.config/opencode/plugins/baseline-guard.ts AND list it in
// ~/.config/opencode/opencode.jsonc  ->  "plugins": ["<abs path to that file>"]  (then `opencode service restart`).
// A plugin cannot return a native "ask", so a write to ~/.agents is hard-blocked (throw in execute.before).
// To edit the baseline from opencode, disable this plugin for that session.
// No import on purpose: 2.x only needs a default export { id, setup }.
import * as os from "node:os"
import * as path from "node:path"

const LIB = path.resolve(os.homedir(), ".agents")

function underLib(p: string): boolean {
  const abs = path.resolve(p.replace(/^~(?=\/)/, os.homedir()))
  return abs === LIB || abs.startsWith(LIB + path.sep)
}

// edit/write carry `input.path`; patch carries paths inside `input.patchText`.
function targets(tool: string, input: any): string[] {
  if (!input) return []
  if (tool === "edit" || tool === "write") return typeof input.path === "string" ? [input.path] : []
  if (tool === "patch" && typeof input.patchText === "string") {
    return [...input.patchText.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm), ...input.patchText.matchAll(/^\*\*\* Move to: (.+)$/gm)].map((m) => m[1].trim())
  }
  return []
}

export default {
  id: "baseline-guard",
  async setup(ctx: any) {
    await ctx.tool.hook("execute.before", async (event: any) => {
      if (!["edit", "write", "patch"].includes(event.tool)) return
      if (targets(event.tool, event.input).some(underLib)) {
        throw new Error("baseline-guard: writing to ~/.agents needs explicit approval. Reading is free.")
      }
    })
  },
}
