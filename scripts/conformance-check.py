#!/usr/bin/env python3
"""conformance-check — enforce law 7 both ways on the canon library, or (--project) on a project.

PROJECT : conformance-check.py --project <project-dir>. The deployed set comes from
          .agents/generated/.agents.lock.yaml (not the full map): listed items exist, chains of the deployed
          rules resolve, nothing sits unlisted, hooks are wired (Claude settings, git hooks) and chain
          skills are symlinked in .claude/skills. A skill this project leaves unlinked on purpose goes in
          the lock as `skills_unlinked: {name: "reason"}` -> reported as INFO, not FAIL.

FORWARD : every name referenced in map.yaml (rule keys, chain hooks/skills/agents/templates/mcp +
          base/types rule names) resolves to a real file/dir  -> a dangling reference is a FAIL.
REVERSE : every file in rules/skills/agents/hooks/templates is WIRED -- its name appears in the
          control corpus (map.yaml raw text, incl. comments that document unconditional wiring, OR
          bootstrap.md). An artifact named nowhere is "present but dead" (law 7) -> a FAIL.

Read-only. Exit 0 = conformant, 1 = findings. Run:  conformance-check.py [library-dir]
Pointer/section resolution is out of scope for v1 (the one audited example was wrong; see checklist).
"""
import os
import re
import sys


def load_yaml(path):
    import yaml
    with open(path) as f:
        return yaml.safe_load(f)



def check_project(proj):
    a = os.path.join(proj, ".agents")
    lockf = os.path.join(a, "generated", ".agents.lock.yaml")
    if not os.path.isfile(lockf):
        print(f"conformance-check: no lock at {lockf}", file=sys.stderr)
        return 2
    lock = load_yaml(lockf) or {}
    amap = load_yaml(os.path.join(a, "map.yaml")) or {}
    mcpf = os.path.join(a, "mcp-configs.yaml")
    mcp = set((load_yaml(mcpf) or {}).keys()) if os.path.isfile(mcpf) else set()

    def listed(key):
        return set(lock.get(key) or []) | set(lock.get("project_" + key) or [])

    have = {k: listed(k) for k in ("rules", "skills", "agents", "hooks", "templates")}
    path = {"rules": "rules/{}.md", "skills": "skills/{}/SKILL.md", "agents": "agents/{}.md",
            "hooks": "hooks/{}", "templates": "templates/{}"}
    fails = []
    for kind, names in have.items():
        for n in names:
            if not os.path.exists(os.path.join(a, path[kind].format(n))):
                fails.append(f"lock lists {kind} '{n}' but .agents/{path[kind].format(n)} is missing")
        d = os.path.join(a, kind)
        for e in sorted(os.listdir(d)) if os.path.isdir(d) else []:
            if e.startswith((".", "__")):
                continue
            n = e[:-3] if kind in ("rules", "agents") and e.endswith(".md") else e
            if n not in names:
                fails.append(f"{kind}/{e} present but not in the lock")

    # per-project, deliberate; a stale or unexplained exception is itself a finding
    unlinked = lock.get("skills_unlinked") or {}
    if not isinstance(unlinked, dict):
        fails.append("skills_unlinked must be a map: name: \"reason\"")
        unlinked = {}
    for s, why in unlinked.items():
        if not str(why or "").strip():
            fails.append(f"skills_unlinked '{s}' has no reason")
        if s not in have["skills"]:
            fails.append(f"skills_unlinked '{s}' is not a skill of this project")
        if os.path.lexists(os.path.join(proj, ".claude", "skills", s)):
            fails.append(f"skills_unlinked '{s}' is linked in .claude/skills — drop the exception")

    chain_skills = set()
    for r in sorted(have["rules"]):
        chain = (amap.get("rules") or {}).get(r)
        if not isinstance(chain, dict):
            continue
        chain_skills |= set(chain.get("skills") or [])
        for kind in ("hooks", "skills", "agents", "templates"):
            for n in chain.get(kind) or []:
                if not os.path.exists(os.path.join(a, path[kind].format(n))):
                    fails.append(f"rule {r}: chain {kind} '{n}' is not deployed")
        for n in chain.get("mcp") or []:
            if n not in mcp:
                fails.append(f"rule {r}: chain mcp '{n}' not in .agents/mcp-configs.yaml")

    if os.path.exists(os.path.join(a, "hooks", "git-quality-gate")):
        for h in ("pre-commit", "pre-push", "commit-msg"):
            if os.path.isdir(os.path.join(proj, ".git")) and not os.path.isfile(os.path.join(proj, ".git", "hooks", h)):
                fails.append(f"git hook .git/hooks/{h} is not installed")

    # Claude wiring is checked only where Claude has already activated itself in this project
    settings = os.path.join(proj, ".claude", "settings.json")
    if os.path.isfile(settings):
        text = open(settings).read()
        for h in sorted(have["hooks"]):
            if os.path.isfile(os.path.join(a, "hooks", h, "claude.json")) and f"hooks/{h}/" not in text:
                fails.append(f"hook '{h}' is not wired in .claude/settings.json")
        links = os.path.join(proj, ".claude", "skills")
        for s in sorted(chain_skills & have["skills"]):
            if s not in unlinked and not os.path.isfile(os.path.join(links, s, "SKILL.md")):
                fails.append(f"chain skill '{s}' has no working .claude/skills/{s} symlink")
        for e in sorted(os.listdir(links)) if os.path.isdir(links) else []:
            if not os.path.exists(os.path.join(links, e)):
                fails.append(f".claude/skills/{e} is a dangling symlink")

    print(f"== conformance-check --project: {os.path.abspath(proj)} ==")
    for s, why in sorted(unlinked.items()):
        print(f"  [INFO] unlinked on purpose: {s} — {why}")
    if not fails:
        print(f"conformant — {len(have['rules'])} rules deployed and wired")
        return 0
    print(f"{len(fails)} finding(s):")
    for f in sorted(set(fails)):
        print(f"  [FAIL] {f}")
    return 1


if sys.argv[1:2] == ["--project"]:
    sys.exit(check_project(sys.argv[2] if len(sys.argv) > 2 else os.getcwd()))

LIB = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/.agents")

mapf = os.path.join(LIB, "map.yaml")
m = load_yaml(mapf)
rules = m.get("rules", {}) or {}
base = m.get("base", []) or []
types = m.get("types", {}) or {}

bootstrap = ""
bp = os.path.join(LIB, "bootstrap.md")
if os.path.exists(bp):
    bootstrap = open(bp).read()
# control corpus for the reverse check: raw map text (comments included) + bootstrap procedure
corpus = open(mapf).read() + "\n" + bootstrap

mcp_keys = set()
mcpf = os.path.join(LIB, "mcp-configs.yaml")
if os.path.exists(mcpf):
    mc = load_yaml(mcpf) or {}
    mcp_keys = set(mc.keys()) if isinstance(mc, dict) else set()

fails = []


def exists_rule(n):
    return os.path.isfile(os.path.join(LIB, "rules", n + ".md"))


def exists_hook(n):
    return os.path.isdir(os.path.join(LIB, "hooks", n))


def exists_skill(n):
    return os.path.isfile(os.path.join(LIB, "skills", n, "SKILL.md"))


def exists_agent(n):
    return os.path.isfile(os.path.join(LIB, "agents", n + ".md"))


def exists_tmpl(n):
    return os.path.exists(os.path.join(LIB, "templates", n))


def named(name):
    # token-exact match in the corpus, treating hyphens as part of the token
    return re.search(r"(?<![\w-])" + re.escape(name) + r"(?![\w-])", corpus) is not None


# ---------- FORWARD: references resolve ----------
for rname, chain in rules.items():
    if not exists_rule(rname):
        fails.append(f"map rule '{rname}' has no rules/{rname}.md")
    if not isinstance(chain, dict):
        continue
    for h in (chain.get("hooks") or []):
        if not exists_hook(h):
            fails.append(f"chain hook '{h}' (rule {rname}) has no hooks/{h}/")
    for s in (chain.get("skills") or []):
        if not exists_skill(s):
            fails.append(f"chain skill '{s}' (rule {rname}) has no skills/{s}/SKILL.md")
    for a in (chain.get("agents") or []):
        if not exists_agent(a):
            fails.append(f"chain agent '{a}' (rule {rname}) has no agents/{a}.md")
    for t in (chain.get("templates") or []):
        if not exists_tmpl(t):
            fails.append(f"chain template '{t}' (rule {rname}) has no templates/{t}")
    for x in (chain.get("mcp") or []):
        if x not in mcp_keys:
            fails.append(f"chain mcp '{x}' (rule {rname}) not in mcp-configs.yaml")

for b in base:
    if b not in rules:
        fails.append(f"base rule '{b}' is not a key under rules:")
for dom, lst in types.items():
    for rn in (lst or []):
        if rn not in rules:
            fails.append(f"type '{dom}' lists rule '{rn}' not under rules:")


# ---------- REVERSE: every artifact is named in the control corpus ----------
def scan(dirname, is_file, strip=None):
    d = os.path.join(LIB, dirname)
    if not os.path.isdir(d):
        return
    for e in sorted(os.listdir(d)):
        p = os.path.join(d, e)
        if is_file:
            if not os.path.isfile(p):
                continue
            if strip and not e.endswith(strip):
                continue
            name = e[:-len(strip)] if strip else e
        else:
            if not os.path.isdir(p):
                continue
            name = e
        if not named(name):
            fails.append(f"{dirname}/{e} present but UNWIRED (named nowhere in map.yaml or bootstrap.md)")


scan("rules", True, ".md")
scan("agents", True, ".md")
scan("hooks", False)
scan("skills", False)
scan("templates", True)

# ---------- report ----------
print(f"== conformance-check: {LIB} ==")
if not fails:
    print(f"conformant — {len(rules)} rules, chains resolve, no orphan artifacts")
    sys.exit(0)
print(f"{len(fails)} finding(s):")
for f in sorted(fails):
    print(f"  [FAIL] {f}")
sys.exit(1)
