// dsh guard dispatcher (dsh 0.2.2-rc.5). GLOBAL, installed by the owner — see README.md.
// ONE detector (law 4): translates dsh tool calls into the payload the guard.sh scripts already parse and
// DENIES on exit 2. Deny, never "ask": an autonomous session must not stall on a prompt.
// Runs: baseline-guard, secrets-guard, no-git-add-all. NOT a boundary (harnesses/limits.md): a script
// can hide a command from a text check. cf-prod-guard is left out on purpose: it would block deploys.
import { spawnSync } from "node:child_process"
import * as os from "node:os"
import * as path from "node:path"

const HOOKS = path.join(os.homedir(), ".agents", "hooks")
const run = (hook, args, payload, cwd) => {
  const r = spawnSync("bash", [path.join(HOOKS, hook, "guard.sh"), ...args], {
    input: JSON.stringify(payload), cwd, encoding: "utf8", timeout: 10000,
  })
  if (r.status === 0) return
  // fail closed: a guard that cannot run must be seen, not silently skipped
  return (r.stderr || "").trim() || `${hook}: guard could not run (status ${r.status})`
}

export const name = "agents-guard"
export const inject = ["tools", "workingDirectory"]

export function apply(ctx) {
  ctx.tools.guard((exec) => {
    const a = exec.arguments ?? {}
    const tool = exec.name
    let cwd = exec.agent ? ctx.workingDirectory.get(exec.agent.session) : process.cwd()
    if (typeof a.workdir === "string" && a.workdir) cwd = path.resolve(cwd, a.workdir)

    let command
    if (tool === "bash" || tool === "pwsh") command = a.command
    else if (tool.startsWith("terminal_")) command = Object.values(a).filter((v) => typeof v === "string").join("\n")

    if (command) {
      // measured escape from the dsh sandbox (harnesses/limits.md)
      if (/(^|[\s;&|(/])systemd-run(\s|$)/.test(command)) return "agents-guard: systemd-run leaves the dsh sandbox — not allowed."
      const p = { tool_name: "Bash", tool_input: { command } }
      return run("baseline-guard", ["--deny"], p, cwd) ?? run("secrets-guard", [], p, cwd) ?? run("no-git-add-all", [], p, cwd)
    }

    const file = a.file_path ?? a.path
    const patch = tool === "apply_patch" ? a.input : undefined
    if (patch) {
      const p = { tool_name: "apply_patch", tool_input: { patch } }
      return run("baseline-guard", ["--deny"], p, cwd) ?? run("secrets-guard", [], p, cwd)
    }
    if (typeof file !== "string" || !file) return
    const abs = path.resolve(cwd, file.startsWith("~/") ? os.homedir() + file.slice(1) : file)
    // only known file tools: anything else with a `path` argument is not a write
    const reads = ["read", "read_image", "grep", "glob"].includes(tool) || (tool === "str_replace_editor" && a.command === "view")
    if (!reads && !["write", "edit", "str_replace_editor"].includes(tool)) return
    const p = { tool_name: reads ? "Read" : "Write", tool_input: { file_path: abs } }
    return (reads ? undefined : run("baseline-guard", ["--deny"], p, cwd)) ?? run("secrets-guard", [], p, cwd)
  })
}
