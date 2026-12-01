// no-git-add-all: force EXPLICIT pathspecs in staging (git-discipline). Deny `git add .` / -A / -u / :/ / * and
// `git commit -a`; allow explicit paths & `git add -p`. Mirrors hooks/no-git-add-all/guard.sh. Blocks by throwing.
// opencode 2.x plugin (measured vs opencode 2.3.0). Install: copy to ./.opencode/plugins/no-git-add-all.ts AND register it in the
// project's opencode.json  ->  "plugins": ["./.opencode/plugins/no-git-add-all.ts"]  (an unlisted file is NOT loaded).
// 2.x shape: default export { id, setup(ctx) }; hook via ctx.tool.hook("execute.before"|"execute.after", fn);
// event = {tool, input} (edit/write: input.path; patch: input.patchText; shell: input.command); THROW blocks.
const ALL_TOKENS = new Set([".", ":/", ":", "*", "-A", "--all", "-u", "--update"])
const cluster = (t: string, chars: string) =>
  /^-[^-]/.test(t) && [...chars].some((c) => t.slice(1).includes(c))

export default {
  id: "no-git-add-all",
  async setup(ctx: any) {
    await ctx.tool.hook("execute.before", async (event: any) => {
      if (!["shell", "bash"].includes(event.tool)) return
      const command = typeof event.input?.command === "string" ? event.input.command : ""
      if (!command) return
      for (const seg of command.split(/&&|\|\||;|\||\n/)) {
        const m = /^\s*(?:sudo\s+)?git\s+(add|commit)\b(.*)$/.exec(seg.trim())
        if (!m) continue
        const [, sub, rest] = m
        for (const t of rest.trim().split(/\s+/).filter(Boolean)) {
          if (sub === "add" && (ALL_TOKENS.has(t) || cluster(t, "Au")))
            throw new Error(
              `no-git-add-all: \`git add ${t}\` stages everything dirty — list explicit paths ` +
                `(git add path/a path/b). An unrelated/secret/scratch file must not ride into a commit. See git-discipline.`,
            )
          if (sub === "commit" && (t === "-a" || t === "--all" || cluster(t, "a")))
            throw new Error(
              `no-git-add-all: \`git commit ${t}\` stages every modified tracked file — stage explicit paths first. See git-discipline.`,
            )
        }
      }
    })
  },
}
