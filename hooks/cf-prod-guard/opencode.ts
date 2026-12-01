// cf-prod-guard: ADVISORY on opencode (a plugin can only block, and this guard is an approval prompt, not a wall):
// warns on a mutating production Cloudflare op and lets it through. Claude/codex get the real prompt via guard.sh.
// opencode 2.x plugin (measured vs opencode 2.3.0). Install: copy to ./.opencode/plugins/cf-prod-guard.ts AND register it in the
// project's opencode.json  ->  "plugins": ["./.opencode/plugins/cf-prod-guard.ts"]  (an unlisted file is NOT loaded).
// 2.x shape: default export { id, setup(ctx) }; hook via ctx.tool.hook("execute.before"|"execute.after", fn);
// event = {tool, input} (edit/write: input.path; patch: input.patchText; shell: input.command); THROW blocks.
const ALWAYS_MUTATING =
  /wrangler(\s+(pages|versions))?\s+deploy|wrangler\s+d1\s+migrations\s+apply.*--remote|wrangler(\s+pages)?\s+secret\s+(put|delete)/
const REMOTE_EXEC = /wrangler\s+d1\s+execute.*--remote/
// a write in the SQL, or applying a file — a read-only SELECT is not gated
const SQL_WRITE = /(^|[^a-z])(insert|update|delete|drop|alter|create|replace|truncate)([^a-z]|$)|--file/i

export default {
  id: "cf-prod-guard",
  async setup(ctx: any) {
    await ctx.tool.hook("execute.before", async (event: any) => {
      if (!["shell", "bash"].includes(event.tool)) return
      const cmd = typeof event.input?.command === "string" ? event.input.command : ""
      if (!cmd) return
      const dryRun = /wrangler\s+(pages\s+)?deploy/.test(cmd) && /--dry-run/.test(cmd)
      const mutating = (ALWAYS_MUTATING.test(cmd) && !dryRun) || (REMOTE_EXEC.test(cmd) && SQL_WRITE.test(cmd))
      if (mutating) {
        console.warn(
          "[cf-prod-guard] MUTATING production Cloudflare op (deploy / d1 --remote write / migrations " +
            "apply --remote / secret put|delete). Confirm this was explicitly requested — the default " +
            "prod path is CI. (advisory: opencode plugin cannot prompt for approval)",
        )
      }
    })
  },
}
