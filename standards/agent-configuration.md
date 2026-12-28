# Agent configuration

Maintain shared working agreements once and connect every agent to the same file. Keep detailed standards in the catalog and in the skills that use them.

## One file for every tool

`instructions/AGENTS.md` holds the rules that apply in every project. `pnpm run link` connects it with symbolic links:

| Tool        | Instructions                 | Skills                    |
| ----------- | ---------------------------- | ------------------------- |
| Claude Code | `~/.claude/CLAUDE.md`        | `~/.claude/skills`        |
| Codex       | `~/.codex/AGENTS.md`         | `~/.agents/skills`        |
| Zed         | `~/.config/zed/AGENTS.md`    | `~/.agents/skills`        |
| Antigravity | `~/.gemini/config/AGENTS.md` | `~/.gemini/config/skills` |

The files stay in the Way checkout, so an edit reaches every tool and Git keeps its history. The script skips anything it did not create. `pnpm run link --remove` takes away only its own links.

Project and nested instructions still apply. Keep the shared file short, because every session loads it: Codex reads at most 32 KiB of combined instructions by default.

## Project instructions

Give each project one `AGENTS.md`. Claude Code reads it when no `CLAUDE.md` is in that folder or above it. If a project needs a `CLAUDE.md`, start it with `@AGENTS.md`, or Claude Code stops reading the shared project rules.

## Runtime configuration

Model preferences, permissions, trusted directories, integrations, credentials, session history, and machine paths stay local. Never export the entire agent home. Installing a plugin does not authorize changes to the agent's permission policy.

References:

- https://learn.chatgpt.com/docs/agent-configuration/agents-md
- https://learn.chatgpt.com/docs/config-file/config-basic
- https://code.claude.com/docs/en/memory
