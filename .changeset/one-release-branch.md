---
'@santi020k/way': minor
---

Add `git task` and the `merge-into-release` skill: every task starts from the open release branch in its own folder, merges back once its check passes, and is removed when it is done. `pnpm run link` connects the shared rules and the skill to Claude Code, Codex, Zed and Antigravity.

Remove the `way` command and the MCP server, together with instruction setup, backups and rollback. The standards are plain Markdown that agents can read directly. Releases now contain the two plugin archives, and the package is no longer prepared for npm.

If you used the MCP server, remove its entry from your agent's settings. If you used `way setup`, delete its managed block from your instructions, then run `pnpm run link`.

Add shared handoff, release, design, app testing and workspace workflows, platform guides, three Claude reviewers, a local inventory and optional live operation checks.
