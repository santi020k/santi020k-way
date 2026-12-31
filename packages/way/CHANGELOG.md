# @santi020k/way

## 0.4.0

### Minor Changes

- Start a library, website, service or native app with `way init`. Use the project guide to choose a starter and follow a worked example through verification.
- Run `way doctor` on a project or workspace. Save a local dashboard, compare snapshots and track new, recurring and resolved findings.
- Preview skill updates with `way upgrade --dry-run`. Keep local edits and review older installations before migrating.
- Get more relevant handbook excerpts and task guidance from the public Codex integration. Deployment checks exercise the three read-only tools.

## 0.3.0

### Minor Changes

- Install project skills and starter instructions with `npx @santi020k/way`, select individual workflows, or use the versioned GitHub marketplace in Codex and Claude Code.
- Explore the handbook with Lumen 7.1. Search guides, skills and tools with Cmd or Ctrl + K, follow a task through Git, and read the changelog from the website.
- b30147c: Add `git task` and the `merge-into-release` skill: every task starts from the open release branch in its own folder, merges back once its check passes, and is removed when it is done. `pnpm run link` connects the shared rules and the skill to Claude Code, Codex, Zed and Antigravity.

  Remove the old `way setup` command and the MCP server, together with instruction setup, backups and rollback. The standards are plain Markdown that agents can read directly. Releases include two plugin archives and a standalone installer. The catalog stays private.

  If you used the MCP server, remove its entry from your agent's settings. If you used `way setup`, delete its managed block from your instructions, then run `pnpm run link`.

  Add shared handoff, release, design, app testing and workspace workflows, platform guides, three Claude reviewers, a local inventory and optional live operation checks.

- 4cfcad1: Define the first shared Quality preset for the seven-tool stack, required analyzers, Pawl and Git hooks.

## 0.2.0

- Restrict hook installation to the owning Git worktree root, preserving enclosing repositories when using source archives. Keep presentation audits focused on source manifests while ignoring dependencies, generated output, caches, and fixtures.

### Minor Changes

- Clarify the website architecture with a responsive guidance flow, ownership boundaries, decision links, and keyboard and enlarged-text verification.

- Add a way-of-working guide to the shared catalog, with practical code and workflow examples, a reading map, and clear implementation and delivery expectations.
- Parse workflow YAML and require a nonempty version command on each Changesets action; unrelated action versions and commented commands cannot conceal missing release commands.

- Keep malformed rollback receipt contents out of error output. Share receipt validation with backup discovery, hash current instructions once per listing, and reject non-regular or incorrectly sized immutable references before reading them.

- Remove references to the retired Difftale project from the shared package guidance and repository inventory.

- Add read-only `way backups <codex|claude>` to discover saved rollback IDs, timestamps, and current rollback availability without exposing private instruction content. Listing uses the same strict receipt validation as rollback and preserves later personal edits.

- Harden local instruction setup and rollback with strict UTF-8 preservation and bounded receipt validation. Validate catalog metadata and SHA-256 integrity in builds and runtime reads, and reject empty arguments on no-argument CLI commands. Browser verification now requires a fresh preview server and checks its rendered version.

## 0.1.0

Initial release: a versioned standards catalog, read-only MCP server, and CLI that
previews, installs, updates and rolls back managed Codex or Claude Code instructions. Includes
content provenance, immutable references, stale-preview checks, and preserved personal guidance.
