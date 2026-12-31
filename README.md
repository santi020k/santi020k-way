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
[public source](https://github.com/santi020k/santi020k-way), or download the agent plugins
from [GitHub Releases](https://github.com/santi020k/santi020k-way/releases).
Publication and deployment follow the [release plan](docs/release-v0.4.0.md).

Search the handbook with Cmd or Ctrl + K. Browse the [skills](https://way.santi020k.com/skills/),
[ecosystem](https://way.santi020k.com/ecosystem/), [Git workflow](https://way.santi020k.com/workflow/)
and [changelog](https://way.santi020k.com/changelog/). Upgrading from 0.2? Read the
[migration steps](docs/release-v0.3.0.md#migrate-from-02) before removing the old CLI or MCP integration.

## Understand the way of working

Start with [The santi020k way of working](docs/way-of-working.md), the practical guide to building
and maintaining a project. It explains how to understand a task, write clear code,
choose tools, build usable interfaces, collaborate with assistants, and verify delivery—with a
practical task walkthrough and examples.

No agent setup is required to read or apply it. For a specific task, follow the guide's reading
map into the detailed standards. Repository-specific decisions keep their own scope.

## Install Way in a project

From the project root with Node 22.23.4 or later, run this after the 0.4.0 npm release.

```sh
npx @santi020k/way
```

This adds skills under `.agents/skills` and `.claude/skills` plus starter
[AGENTS.md](templates/AGENTS.md) and [CLAUDE.md](templates/CLAUDE.md) files.
It skips existing files and skill directories. Review the additions and restart your agent.
Try asking it to use way-review on your current diff. No global settings change.

Choose one host, list skills or install just one without adding instructions.

```sh
npx @santi020k/way claude
npx @santi020k/way list
npx @santi020k/way codex way-review
```

### Choose a starting point

Use the [project guide](https://way.santi020k.com/projects/) to choose a starter and walk through
a change. For an existing repository, inspect it first. After publication you can run the following
commands with npx. For a local preview, run `pnpm build && pnpm package:release` here and
replace `npx @santi020k/way` with `node /path/to/way/dist/installer/way.mjs` in a temporary project.

```sh
npx @santi020k/way doctor
npx @santi020k/way init website --dry-run
npx @santi020k/way init website
npx @santi020k/way upgrade --dry-run
```

Choose `library`, `website`, `service` or `native`. Use `--print AGENTS.md` with a starter
to review its instructions. Commit `.way/manifest.json` with the added files.
After reviewing the preview, run `npx @santi020k/way upgrade` to update matching managed copies.
Keep customized files and compare conflicts manually. See the [installer guide](installer/README.md)
for legacy projects and [migration notes](docs/release-v0.4.0.md). To uninstall, save edits
and remove only the paths reported as added and the Way manifest.

### Check a workspace

From a private reports folder, point at a directory containing Git repositories.
Run the second command after addressing findings.

```sh
npx @santi020k/way doctor --workspace ../projects --save first.json
npx @santi020k/way doctor --workspace ../projects --compare first.json --save next.json --dashboard health.html
```

Open `health.html` locally to filter projects and review fixes. Use new filenames for each
snapshot. Reports include repository names and should stay private. Pass `--json` for structured
output or `--check` to exit with status 1 on review findings. Invalid input exits with status 2.
See the [fictional example](https://way.santi020k.com/downloads/example.html).

### GitHub installation

Once GitHub Release v0.4.0 is available,
you can also install without the npm registry.

```sh
npx --package=https://github.com/santi020k/santi020k-way/releases/download/v0.4.0/santi020k-way-0.4.0.tgz way
```

### Native plugins

For use across projects, choose a native marketplace instead of copying project skills.
These commands use the built marketplace tag published with v0.4.0.

```sh
# Codex
codex plugin marketplace add santi020k/santi020k-way --ref marketplace-v0.4.0 && codex plugin add santi020k-way@santi020k-way

# Claude Code
claude plugin marketplace add santi020k/santi020k-way#marketplace-v0.4.0 && claude plugin install santi020k-way@santi020k-way
```

The separate Codex directory plugin queries the [public MCP Worker](packages/mcp/README.md).
Send only generic engineering topics. The Claude directory edition supplies three instruction-only
skills. Local marketplace archives include the catalog for offline use.

## Use the Quality preset

Quality 5.2 bundles the Way policy. This workspace uses version 1 of that preset.
To use it in another project, add `extends: "@santi020k/way@1"` to a new
`quality.yml` with `version: 1`. The agent installer is optional and cannot override
the bundled policy. To use a team's installed package instead, select
`extends: "@team/quality-preset"`. The `npm:` prefix is optional for scoped packages.
See [shared policy setup](docs/implementation.md#shared-quality-policy)
for the package layout and migration preview.

## Start locally

Requires Node >=22.23.4 and pnpm 10.34.3.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm dev
```

The website opens at `http://127.0.0.1:4328`. Run `pnpm check` for repository validation or
`pnpm verify` for the full CI/pre-push gate, including browser tests and release packaging.
Browser tests start their own preview at `http://127.0.0.1:4329`; set `WAY_TEST_PORT` to an unused
port when running concurrent worktrees. An existing server is never reused. Set `WAY_TEST_WORKERS`
to a positive integer to cap parallel browser workers on a loaded machine, including during
`pnpm verify` and pre-push. Playwright uses its default when the variable is unset.
Install Chromium first with `pnpm exec playwright install chromium`.

The frozen install supplies [Quality CLI](https://github.com/santi020k/quality/releases/tag/v5.2.0)
5.2.0 for hooks and CI. Run `pnpm hooks:install` to reinstall hooks and `pnpm exec quality hooks status`
to inspect them. Pre-commit checks policy, lint, types and formatting without rewriting staged files.
Commit-msg validates Commitprompt conventions and pre-push runs `pnpm verify`. CI and source archives
skip automatic setup. Resolve any conflicts with existing hook managers before installing.

On pull requests, [Check](docs/implementation.md#incremental-checks) can reuse recent code and browser results
when its inputs are unchanged. Release publication and automatic website deployment from `main`
always require full validation. Production deployment uses the protected `production`
environment and Infisical OIDC; see the [release plan](docs/release-v0.4.0.md) for setup and recovery.

## Link a persistent checkout

```sh
pnpm run link
```

Run this from the persistent checkout. The shared rules and task skills are linked to Claude Code,
Codex, Zed and Antigravity. The link command also adds `git task` and three Claude reviewers.
Use `pnpm run link --remove` to disconnect. Existing unrelated links and files stay in place.

| Task                                          | Skill                  |
| --------------------------------------------- | ---------------------- |
| Isolate, integrate and audit local work       | `merge-into-release`   |
| Check versions, evidence and release blockers | `release-project`      |
| Resume work with its original constraints     | `continue-work`        |
| Compare a revision against a visual baseline  | `polish-design`        |
| Inventory projects and coordinate changes     | `work-across-projects` |
| Verify a flow in the browser or simulator     | `check-the-app`        |

Platform guides cover Workers and D1, iOS simulators, bilingual copy, Mac builds and store readiness.
For workspace reviews run `node skills/work-across-projects/scripts/inventory.mjs ..`. Add `--stack`
to run the installed Quality stack check in each configured project. Review findings exit with code 1.
Compare repeated reports with the same project list, and distinguish open tasks from abandoned work.

### Live operations

The optional `pnpm run link --guards` adds a PreToolUse command to Claude and Codex user settings.
It recognizes common direct publish, remote database, deploy and hook-skipping commands under the
workspace. Review any host trust prompts. Use `pnpm run link --guards --remove` to remove the integration.
Shell matching is a warning layer and cannot enforce permissions on scripts or indirect commands.

For a package script, copy `templates/guard-live.mjs` into `.agents/` at the repository root.
Prefix the script with `node .agents/guard-live.mjs project/site:deploy &&`, adjusting its relative path and
unique action name. It permits GitHub Actions jobs, Cloudflare Pages and Workers Builds. An explicitly
approved local invocation may supply the same action name as `APPROVED_LIVE_ACTION` for that invocation.
Keep the existing provider permissions, release checks and environment approvals in place. The guard
prevents mistakes and does not authenticate operators. Test the guard alone with fictional inputs.

The build, review and release skills come with their own copy of the standards, as a plugin:

```sh
# Codex
codex plugin marketplace add ./packages/plugin/dist/codex
codex plugin add santi020k-way@santi020k-way

# Claude Code, for one session
claude --plugin-dir ./packages/plugin/dist/claude/santi020k-way
```

## Merge every task into one release branch

Each repository has one open release branch. Every task starts from it and merges back into it, so work
does not wait in side branches.

```sh
git task start feat/short-title        # new branch and folder, from the release branch
git task finish --check "pnpm check"   # merge, check, then remove the folder and the branch
git task status                        # open tasks, and files that two of them change
git task clean                         # finished work that can be removed; add --apply to remove it
git task audit                         # read-only check for leftover work before handoff
```

It never pushes, rewrites commits or forces a removal. The
[skill](skills/merge-into-release/SKILL.md) covers conflicts and choosing the release branch.

## Workspace

| Location              | Responsibility                                                                 |
| --------------------- | ------------------------------------------------------------------------------ |
| `standards/`          | Shared guidance, original global policy, scoped decisions and catalog metadata |
| `packages/way/`       | `@santi020k/way`: the typed catalog that the plugins and the website read      |
| `instructions/`       | The short rules that every agent on the computer loads                         |
| `skills/`             | Focused workflows for build, review, release and merging into a release branch |
| `installer/`          | Project setup, diagnostics, offline dashboard and managed skill upgrades       |
| `packages/mcp/`       | Stateless read-only toolkit for the public handbook                            |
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
