// cf-prod-guard: a MUTATING production Cloudflare op asks for approval (opencode's native prompt). The default prod
// path is CI. Mirrors guard.sh: deploy / d1 migrations apply --remote / secret put|delete / d1 execute --remote write.
// opencode 2.x plugin (measured vs opencode 2.3.0). Install: copy to ./.opencode/plugins/cf-prod-guard.ts AND register it in the
// project's opencode.json  ->  "plugins": ["./.opencode/plugins/cf-prod-guard.ts"]  (an unlisted file is NOT loaded).
// NATIVE "ask": ctx.permission.hook("evaluate", ev) with ev.effect = "ask" raises opencode's approval prompt.
// ev = {action, resources, effect, message}; action "shell" -> resources are the command segments;
// action "edit" -> resources are paths RELATIVE to the project dir.
const ALWAYS_MUTATING =
  /wrangler(\s+(pages|versions))?\s+deploy|wrangler\s+d1\s+migrations\s+apply.*--remote|wrangler(\s+pages)?\s+secret\s+(put|delete)/
const REMOTE_EXEC = /wrangler\s+d1\s+execute.*--remote/
// a write in the SQL, or applying a file — a read-only SELECT is not gated
const SQL_WRITE = /(^|[^a-z])(insert|update|delete|drop|alter|create|replace|truncate)([^a-z]|$)|--file/i

export default {
  id: "cf-prod-guard",
  async setup(ctx: any) {
    await ctx.permission.hook("evaluate", async (ev: any) => {
      if (ev.action !== "shell" || ev.effect === "deny") return
      for (const cmd of ev.resources as string[]) {
        const dryRun = /wrangler\s+(pages\s+)?deploy/.test(cmd) && /--dry-run/.test(cmd)
        const mutating = (ALWAYS_MUTATING.test(cmd) && !dryRun) || (REMOTE_EXEC.test(cmd) && SQL_WRITE.test(cmd))
        if (mutating) {
          ev.effect = "ask"
          ev.message =
            "cf-prod-guard: MUTATING production Cloudflare op (deploy / d1 --remote write / migrations apply --remote / " +
            "secret put|delete). Confirm this was explicitly requested — the default prod path is CI."
          return
        }
      }
    })
  },
}
