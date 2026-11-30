#!/usr/bin/env python3
"""conformance-check — enforce law 7 both ways on the canon library.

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
