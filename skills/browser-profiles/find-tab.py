#!/usr/bin/env python3
"""Prepare a search for the tabs a task needs: find-tab.py "work:stripe" "cloudflare" "id:<tab id>"

"profile:words" looks in that Chrome profile, "words" in all of them; words match the address or the title.
"profile:*" returns any one tab of the profile, to open a new tab from.
Writes ./.playwright-mcp/find-tab.js (run from the project root); prints the file to run and the profile folders.
"""
import json
import os
import sys

BASES = ("~/.config/google-chrome", "~/Library/Application Support/Google/Chrome", "~/AppData/Local/Google/Chrome/User Data")


def profiles():
    for base in map(os.path.expanduser, BASES):
        state = os.path.join(base, "Local State")
        if os.path.isfile(state):
            with open(state, encoding="utf-8") as f:
                return {k: v.get("name") or k for k, v in json.load(f)["profile"]["info_cache"].items()}
    sys.exit("find-tab: no Chrome 'Local State' found")


def main(asks):
    if not asks:
        sys.exit(__doc__)
    names, want = profiles(), []
    for ask in asks:
        head, sep, text = ask.partition(":")
        if head == "id" and sep:
            want.append({"ask": ask, "id": text.strip()})
            continue
        item = {"ask": ask, "text": (text if sep else head).strip().lower()}
        if not item["text"]:
            sys.exit(f"find-tab: what to look for in '{ask}'?")
        if sep:
            folders = [k for k, n in names.items() if n.lower() == head.strip().lower()]
            if len(folders) != 1:
                sys.exit(f"find-tab: {len(folders)} Chrome profiles are named '{head}'; there are: {', '.join(sorted(names.values()))}")
            item["folder"] = folders[0]
        if item["text"] == "*":
            if not sep:
                sys.exit("find-tab: '*' needs a profile: \"work:*\"")
            item["any"] = True
        want.append(item)
    with open(os.path.join(os.path.dirname(os.path.realpath(__file__)), "find-tab.js"), encoding="utf-8") as f:
        js = f.read()
    os.makedirs(".playwright-mcp", exist_ok=True)
    ignore = os.path.join(".playwright-mcp", ".gitignore")
    if not os.path.exists(ignore):
        with open(ignore, "w", encoding="utf-8") as f:
            f.write("*\n")
    with open(os.path.join(".playwright-mcp", "find-tab.js"), "w", encoding="utf-8") as f:
        f.write(js.replace("[/*WANT*/]", json.dumps(want, ensure_ascii=False)))
    print("run: mcp__chrome__browser_run_code_unsafe filename=.playwright-mcp/find-tab.js")
    print("profiles:", ", ".join(f"{k} = {n}" for k, n in sorted(names.items())))


main(sys.argv[1:])
