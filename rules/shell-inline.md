---
name: shell-inline
description: How to run generated code through a shell. Apply before a Bash/PowerShell, ssh, tmux or `docker exec` call that would carry a script body or file content inline (heredoc, here-string, python -c, node -e, send-keys).
---

# shell-inline — code goes in a file, not through shell quotes

A script body passed through shell quoting breaks on a stray `'`, `"`, `$` or backtick, and every retry
resends the whole body. Each layer unquotes once more: local shell → ssh → remote shell → tmux.

1. **Change a file** → the Edit / Write tools, not a script that rewrites it.
2. **Local code**: a one-liner without nested quotes, or a short heredoc with a quoted delimiter
   (`<<'EOF'`), may stay inline. Longer code → write it to the session scratchpad and run the file;
   to iterate, change the file. PowerShell: always a file.
3. **Through ssh, tmux or `docker exec`**: anything with quotes, `$`, backticks, regex or JSON goes as a
   file — copy it over, then run it with one short line. For tmux: `remote-tmux-ops`.
4. A commit / PR message by heredoc is fine (`git commit -m "$(cat <<'EOF' … EOF)"`).

[CRITICAL] No secret values in such a file: it reads them on the host where it runs (see `secrets`).
