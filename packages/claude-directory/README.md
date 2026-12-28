# santi020k Way for Claude Code

Version 0.3.1. Three instruction-only skills for building, reviewing, and releasing software with evidence-based checks.

This directory edition contains skill instructions and nothing else. It ships no scripts, hooks, servers, or bundled setup, and it needs no account, credential, or network access.

## Skills

| Skill       | Use it to                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| way-build   | Implement a feature or fix with focused changes, strict typing, behavioral tests, and the repository's own zero-warning checks. |
| way-review  | Review a diff, branch, or proposal and report evidence-backed findings with concrete fixes, without editing code.               |
| way-release | Plan or audit a release process, or prepare a release branch locally with versioning, migration notes, and a recovery plan.     |

## Example prompts

1. "Use way-build to add input validation to the user signup handler, with tests, and run this repository's lint, type, and test checks."
2. "Use way-review to review my branch against the main branch. List the required fixes separately from preferences."
3. "Use way-release to audit our release workflow for safe retries and immutable tags, then tell me what the next version should be."

## Limitations

- The skills guide Claude and enforce nothing on their own. They add no linters, hooks, or continuous integration and rely on the checks your repository already has.
- Claude follows the check names and tooling your project already defines.
- The skills never push, open pull requests, publish, deploy, or send messages by themselves. Those steps need your explicit permission in the conversation.
- This edition leaves out the full reference library of the main santi020k Way plugin. Each skill is self-contained.

## Data handling

The plugin collects, stores, and transmits nothing. The skills ask Claude to read your local repository and run the checks it already defines, the same way Claude Code normally works. Every action follows the permissions you grant in Claude Code. The skills also ask Claude to keep secrets, credentials, and personal data out of code, logs, and reports.

## Support

Report problems or suggestions in [GitHub Issues](https://github.com/santi020k/santi020k-way/issues).

## License

MIT. Copyright Santiago Molina.
