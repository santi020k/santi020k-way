# santi020k Way for Claude Code

Version 0.3.0. Three instruction-only skills for building, reviewing, and releasing software with evidence-based checks.

This directory edition contains only skill instructions. It has no scripts, hooks, commands, agents, MCP servers, or bundled configuration, and it does not need an account, a token, or network access.

## Skills

| Skill       | Use it to                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| way-build   | Implement a feature or fix with focused changes, strict typing, behavioral tests, and the repository's own zero-warning checks. |
| way-review  | Review a diff, branch, or proposal and report evidence-backed findings with concrete fixes, without editing code.               |
| way-release | Plan or audit a release process, or prepare a release branch locally with versioning, migration notes, and a recovery plan.     |

## Example prompts

1. "Use way-build to add input validation to the user signup handler, with tests, and run this repo's lint, type-check, and tests."
2. "Use way-review to review my branch against main. List the required fixes separately from preferences."
3. "Use way-release to audit our release workflow for safe retries and immutable tags, then tell me what version the next release should be."

## Limitations

- The skills are guidance for Claude, not enforcement. They don't install linters, hooks, or CI. They rely on the checks your repository already has.
- Command examples assume pnpm and common script names such as lint, typecheck, test, and check. Claude should use the names your project actually defines.
- The skills never push, open pull requests, publish, deploy, or send messages on their own. Those steps need your explicit permission in the conversation.
- This edition doesn't include the full reference library of the main santi020k Way plugin. Each skill is self-contained.

## Data handling

The plugin collects, stores, and transmits nothing. The skills tell Claude to read your local repository files and run your existing local commands, the same way Claude Code normally works. Everything follows your Claude Code permission settings. The skills also tell Claude to keep secrets, tokens, and personal data out of code, logs, and reports.

## Support

Report problems or suggestions in [GitHub Issues](https://github.com/santi020k/santi020k-way/issues).

## License

MIT. Copyright Santiago Molina.
