// secrets-guard: a secret VALUE must never reach the chat/transcript — NOT a blanket ban on touching secret files.
// Mirrors hooks/secrets-guard/guard.sh: deny a file tool on a secret file and any command whose STDOUT would carry
// the value; allow the sanctioned pipeline into a consumer, a redirect, metadata-only ops, templates (*.example etc).
// opencode 2.x plugin (measured vs opencode 2.3.0). Install: copy to ./.opencode/plugins/secrets-guard.ts AND register it in the
// project's opencode.json  ->  "plugins": ["./.opencode/plugins/secrets-guard.ts"]  (an unlisted file is NOT loaded).
// 2.x shape: default export { id, setup(ctx) }; hook via ctx.tool.hook("execute.before"|"execute.after", fn);
// event = {tool, input} (edit/write: input.path; patch: input.patchText; shell: input.command); THROW blocks.
import { realpathSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const SAFE = new Set(["example", "sample", "template"])
const META = /^(sudo\s+)?(ls|stat|test|\[|wc|du|find|chmod|chown|cp|mv|rm|touch|mkdir|shred|git)(?![\w-])/
// anything that echoes its input onward (incl. text filters) would surface the value on stdout
const PRINTER =
  /^(sudo\s+)?(cat|head|tail|less|more|bat|xxd|od|strings|nl|tac|tee|echo|printf|grep|egrep|fgrep|rg|sed|awk|cut|tr|sort|uniq|rev|fold|paste|column|jq|yq|base64)\b/
// exit-code/count only, or key NAMES only (field 1) — the value never reaches stdout
const SAFE_FINAL =
  /^(sudo\s+)?(grep\s+-\w*[qc]\w*\s|cut\s+-d=\s+-f1(\s|$)|awk\s+-F=\s*[^{]*\{\s*print\s+\$1\s*\})/

function isPart(p: string): boolean {
  if ([".secrets", ".agents-secrets", ".dev.vars", ".env"].includes(p)) return true
  if (p.endsWith(".pem") || p.startsWith("id_rsa") || p.startsWith("id_ed25519")) return true
  return p.startsWith(".env.") && !SAFE.has(p.split(".").pop() || "")
}

// every part of the path: .secrets/token is as secret as .secrets
function isSecret(name: string): boolean {
  const parts = name.toLowerCase().split(/[/\\]+/).filter(Boolean)
  if (!parts.length || SAFE.has(parts[parts.length - 1].split(".").pop() || "")) return false
  return parts.some(isPart)
}

function hasSecret(text: string): boolean {
  return (text.match(/[\w./\\-]+/g) || []).some(isSecret)
}

// One call of the secret-handoff launcher from the home library, with nothing chained to it.
function isHandoff(cmd: string): boolean {
  const m = cmd.match(/^\s*bash[ \t]+([^\s";|&`$<>()]+)[ \t]+(?:put|take|drop|list)(?:[ \t]+[^;|&`$<>()\r\n]*)?$/)
  if (!m) return false
  try {
    const want = join(homedir(), ".agents/skills/secret-handoff/handoff.sh")
    return realpathSync(m[1].replace(/^~(?=\/)/, homedir())) === realpathSync(want)
  } catch {
    return false
  }
}

// Every command of a chain is judged on its own; text fed to `cat` by a quoted heredoc is data.
function segments(raw: string): string[] {
  const cmd = raw.replace(/(\bcat\b[^\n|;&]*)<<-?[ \t]*['"](\w+)['"]([^\n|;&]*)\n[\s\S]*?\n[ \t]*\2\b/g, "$1$3")
  const out: string[] = []
  let cur = ""
  let q = ""
  for (let i = 0; i < cmd.length; ) {
    const c = cmd[i]
    const two = cmd.slice(i, i + 2)
    if (c === "\\" && q !== "'") {
      cur += two
      i += 2
      continue
    }
    if (q) {
      if (c === q) q = ""
    } else if (c === '"' || c === "'") q = c
    else if (
      c === ";" || c === "\n" || two === "&&" || two === "||" ||
      (c === "&" && ![">", "<", "|"].includes(cmd[i - 1]) && cmd[i + 1] !== ">")
    ) {
      out.push(cur)
      cur = ""
      i += two === "&&" || two === "||" ? 2 : 1
      continue
    }
    cur += c
    i++
  }
  return [...out, cur]
}

function prints(raw: string): boolean {
  const seg = raw.replace(/^\s*((if|then|elif|else|do|while|until|!|\{|\()\s*(?=[\s\w[.]))*/, "").trim()
  if (META.test(seg)) return false // never prints file content
  const last = (seg.split("|").pop() || "").replace(/^[ &\t]+|[ &\t]+$/g, "") // only the FINAL stage reaches stdout
  // FAIL-CLOSED: a near-miss does not match SAFE_FINAL and falls through to the deny. Deliberately not an
  // approval prompt: approving runs the command, and its stdout is already in the transcript.
  if (SAFE_FINAL.test(last)) return false
  // stdout sent to a file; `2>file`, `2>&1` and /dev/stdout|stderr|tty do not take it off the screen
  const o = last.replace(/\d*>&\s*[\d-]+|(?<!\d)[2-9]>>?\s*\S+/g, " ")
  if (/>\s*(?!\s|\/dev\/(stdout|stderr|tty|fd)|\/proc\/)/.test(o)) return false
  return !(seg.includes("|") && !PRINTER.test(last)) // a pipeline ending in a consumer is fine
}

export default {
  id: "secrets-guard",
  async setup(ctx: any) {
    await ctx.tool.hook("execute.before", async (event: any) => {
      const a = event.input || {}
      const str = (k: string) => (typeof a[k] === "string" ? (a[k] as string) : "")
      const filePath = ["edit", "write", "read"].includes(event.tool) ? str("path") : ""
      const command = ["shell", "bash"].includes(event.tool) ? str("command") : ""
      const patch = event.tool === "patch" ? str("patchText") : ""

      // 1) File tools on a secret file: the content/value would enter the transcript.
      if ((filePath && isSecret(filePath)) || (patch && hasSecret(patch))) {
        throw new Error(
          "secrets-guard: a secret file may not be opened/written with a file tool (the value would " +
            "enter the transcript). Use it through a pipe: grep '^KEY=' <file> | cut -d= -f2- | <consumer>.",
        )
      }

      // 2) Shell: block only when the secret content would land on STDOUT (-> transcript).
      if (command && !isHandoff(command) && segments(command).some((x) => hasSecret(x) && prints(x))) {
        throw new Error(
          "secrets-guard: that command would print a secret value to stdout (into the chat). Pipe it " +
            "into a consumer or redirect it to a file: grep '^KEY=' <file> | cut -d= -f2- | <consumer>.",
        )
      }
    })
  },
}
