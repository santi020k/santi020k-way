# The santi020k Way

Use Way in Codex or Claude Code to plan a change, review a diff and prepare a release. The plugin includes engineering standards, task skills and their references. Claude Code also includes three reviewers. No Way account, API key or MCP server is required.

## Install from GitHub

Use the command for your host after the matching marketplace tag is published.

```sh
codex plugin marketplace add santi020k/santi020k-way --ref marketplace-v{{version}} && codex plugin add santi020k-way@santi020k-way
```

In Claude Code 2.1.275 or newer, run the following in a session.

```text
/plugin install santi020k-way --marketplace santi020k/santi020k-way#marketplace-v{{version}}
```

## Get started

Start a fresh session in your repository. For alternatives, see the [Way installation guide](https://way.santi020k.com/start/). Try these requests.

- “Use way-build to plan a small change and identify the checks this project needs.”
- “Use way-review to review my current diff and cite the affected files.”
- “Use way-release to check release readiness without publishing anything.”

Read the [skills directory](https://way.santi020k.com/skills/) for more examples. Some workflows require local development tools. Review the instructions before running scripts. The plugin does not install a global Git alias or change project instructions. Manage updates and removal through your agent’s plugin settings.
