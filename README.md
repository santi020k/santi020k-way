<p align="center">
  <a href="README.md">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/hero-dark.svg">
      <img src="docs/assets/readme/hero-light.svg" alt="The santi020k Way — Clear repositories. Dependable delivery." width="1200" height="360">
    </picture>
  </a>
</p>

<h1 align="center">The santi020k Way</h1>

<p align="center">Practical standards for clear repositories and dependable delivery.</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-13967e?style=flat-square" alt="License: MIT"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/guides-Engineering-6319be?style=flat-square" alt="Guides: Engineering"></a>
</p>

Shared design language, library choices, architecture decisions, and working agreements for
Santiago-owned projects—available to Codex, Claude Code, and people from the same versioned sources.

Read the guides at [way.santi020k.com](https://way.santi020k.com), explore the
[public source](https://github.com/santi020k/santi020k-way), or download the CLI and agent plugins
from [GitHub Releases](https://github.com/santi020k/santi020k-way/releases).
Publication and deployment follow the [release plan](docs/release-v1.0.0.md).

## Understand the way of working

Start with [The santi020k way of working](docs/way-of-working.md), the practical guide to building
and maintaining a project. It explains how to understand a task, write clear code,
choose tools, build usable interfaces, collaborate with assistants, and verify delivery—with a
practical task walkthrough and examples.

No agent setup is required to read or apply it. For a specific task, follow the guide's reading
map into the detailed standards. Repository-specific decisions keep their own scope.

## Start locally

Requires Node >=22.23.4 and pnpm 10.34.3.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm way list
pnpm way search "design"
pnpm way read packages
pnpm way backups codex
pnpm dev
```

The website opens at `http://127.0.0.1:4328`. Run `pnpm check` for repository validation or
`pnpm verify` for the full CI/pre-push gate, including browser tests and release packaging.
Browser tests start their own preview at `http://127.0.0.1:4329`; set `WAY_TEST_PORT` to an unused
port when running concurrent worktrees. An existing server is never reused.
Install Chromium first with `pnpm exec playwright install chromium`.

Install [Quality CLI](https://github.com/santi020k/quality/releases) 2.0.0 (the `.quality-version` pin), then run
`pnpm hooks:install`. Dependency installation also installs the configured hooks when Quality is
available. Pre-commit checks policy, lint, types, and formatting without rewriting staged files;
commit-msg validates Commitprompt conventions; pre-push runs `pnpm verify`. Missing or differently pinned
Quality prints setup guidance during installation, and explicit hook installation fails until it
is available. CI and source archives skip automatic hook setup. Existing hook managers and
unmanaged hooks are preserved; resolve a reported conflict before installing.

GitHub Actions runs the same full gate for pull requests and before release publication or
automatic website deployment from `main`. Production deployment uses the protected `production`
environment and Infisical OIDC; see the [release plan](docs/release-v1.0.0.md) for setup and recovery.

## Add it to your agent

```sh
# Preview first; writes require the approval hash from this preview.
pnpm way setup codex
pnpm way setup claude

# Install the generated Codex plugin marketplace.
codex plugin marketplace add ./packages/plugin/dist/codex
codex plugin add santi020k-way@santi020k-way

# Load the Claude Code plugin for a session.
claude --plugin-dir ./packages/plugin/dist/claude/santi020k-way
```

The plugin supplies build, review and release skills plus a read-only MCP server. Its tools search
and retrieve the packaged standards without reading arbitrary files or sending your code anywhere.
The CLI separately manages global instructions with preview, backup and rollback. Your model,
permissions, trusted directories, credentials and other runtime settings remain local. Optional
MCP-only examples live in `config/`; avoid registering the server twice.

## V1 development

The [v1 plan](docs/release-v1.0.0.md) adds a hosted catalog at `/mcp` and automated native
marketplaces. `pnpm build` generates offline editions in `packages/plugin/dist/{codex,claude}`,
remote editions in `packages/plugin/dist/{codex-remote,claude-remote}`, and a combined Git
marketplace in `packages/plugin/dist/marketplace`. These are development outputs until v1 is
published. Directory submission remains separate from marketplace publication.

## Workspace

| Location              | Responsibility                                                                 |
| --------------------- | ------------------------------------------------------------------------------ |
| `standards/`          | Shared guidance, original global policy, scoped decisions and catalog metadata |
| `packages/way/`       | `@santi020k/way`: CLI, typed catalog, read-only MCP and safe instruction setup |
| `skills/`             | Focused source workflows for build, review and release                         |
| `packages/plugin/`    | Generated Codex and Claude marketplace distributions                           |
| `apps/website/`       | Astro documentation site using Lumen and Theme                                 |
| `docs/`, `templates/` | Existing engineering standards, reusable templates and release guidance        |

Turborepo builds the catalog before its plugin and website consumers. Generated copies are never
edited by hand. Read the [implementation guide](docs/implementation.md) for ownership, privacy,
compatibility decisions and verification boundaries.

## Release resources

- [Preferred tools and usage guides](standards/packages.md)
- [Release standard](docs/release-standard.md)
- [Repository presentation standard](docs/repository-presentation-standard.md)
- [Professional library README template](templates/README-library.md)
- [Professional product README template](templates/README-product.md)
- [Semantic pull request titles](docs/pull-request-standard.md)
- [Repository audit](docs/repository-audit.md)
- [Quality without a mute button](docs/quality-standard.md)
- [Changesets workflow template](templates/changesets-release.yml)
- [PR title workflow template](templates/pr-title.yml)
- [Tagged native release checklist](templates/tagged-native-release.md)
- [Agent quality policy](templates/agent-quality-policy.md)

## Audit sibling repositories

Run the audit from this repository while it remains beside the other projects:

```bash
pnpm audit:releases
pnpm audit:presentation
pnpm audit:quality
pnpm audit:pull-requests
```

The commands print Markdown inventories and report missing presentation, release, or quality
safeguards across the sibling projects.

## Scope

This repository records shared defaults, not rigid rules. A package release, a notarized macOS
application, a TestFlight build, and a Cloudflare deployment have different mechanics. They should
share safety properties without pretending to be the same operation.

## Find your next step

| Resource                                               | Use it for                                                |
| ------------------------------------------------------ | --------------------------------------------------------- |
| [Repository audit](docs/repository-audit.md)           | Review sibling repositories against the shared standards. |
| [Library README template](templates/README-library.md) | A reusable starting point for package documentation.      |
| [Product README template](templates/README-product.md) | A reusable starting point for application documentation.  |

## License

MIT. See [LICENSE](LICENSE).

## Validation benchmark

The October 2026 affected-check experiment retained shared tooling, lint, types,
builds, artifact checks, the Worker dry run and browser tests while selecting only
website tests and skipping independent CLI tests and release archives. It did not
show a material saving: full versus affected took 121.89 versus 131.45 seconds cold
and 68.82 versus 71.98 seconds at the warm median. The two warm full runs ranged
from 61.98–75.67 seconds; affected runs ranged from 71.64–72.32 seconds.

These were one cold and two alternating warm pairs in separate fresh fixtures and
local Turbo caches on a busy macOS host, with remote caching and installation
excluded. All checks passed. Because shared checks dominate and the measured
result does not justify added selection maintenance, GitHub Actions, pre-push,
deployment and releases retain `pnpm verify` in full. Reconsider selection only
when a representative benchmark demonstrates a worthwhile improvement.
