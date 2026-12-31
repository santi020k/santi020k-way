# Way implementation and maintenance

## Sources and outputs

`standards/catalog.json` indexes accepted standards, architecture decisions, and the original
Codex global guidance. Each record declares its scope, owning source, review date, and tags.
`standards/core.md` is the concise automatic entry point; `standards/reference/global-original.md`
retains the full source policy. Edit the closest canonical source, then rebuild. A reference's
review date describes the guidance, not the current version of a referenced library.

`packages/way` validates and exposes the generated catalog. It is a private workspace package for the
plugin build and the website. `scripts/build-catalog.mjs` creates its JSON artifact
and an internal generated module so both Node and Astro bundle the same source safely.
`packages/way/src/catalog-schema.ts` owns shared build/runtime validation: safe IDs and relative
Markdown sources, unique identities, a required core entry, ISO review dates, and verified
SHA-256 hashes. Hashes use the schema-normalized entry order so build and runtime agree.

`skills/way-build`, `skills/way-review`, `skills/way-release`, and the task and platform skills under `skills/` hold
workflows. The plugin builder copies each folder and adds the linked references from the catalog to
the skills that cite them; generated copies are never edited by hand. `packages/plugin/dist/{codex,claude}` contains complete local marketplaces with portable
manifests, host adapters, and skills.

`apps/website` renders the same catalog with Astro, Lumen, and Theme. It includes search, source
provenance, architecture decisions, installation examples, light/dark themes and canonical
metadata for `https://way.santi020k.com`. No catalog service, database, tracking or credentials are
needed to run it. Catalog links resolve from each document’s owning source to the corresponding website route,
so the same Markdown remains navigable in the repository. Documentation templates are served
as downloads rather than broken repository-relative links.
The architecture page traces authoring, catalog validation, and delivery in reading order, then
explains reading versus linking and links to the accepted decisions. Its
flow stacks on small screens and uses ordinary links without additional client JavaScript.
Source and download directories are regenerated from scratch so retired catalog entries and
templates are removed on incremental builds; other public assets remain intact.

The shared header and footer own site navigation through `apps/website/src/lib/navigation.ts`.
The compact header stays available while reading; mobile navigation uses Lumen's native dialog
and focus handling, with ordinary links retained before enhancement or when JavaScript is off.
The site adds background scroll locking and closes the mobile dialog when crossing into the
desktop layout. Footer groups expose the main routes, design and library guides, and the owned
Lumen and Theme sites. Keep 44px link targets, visible current-route cues, and reduced motion.

## Website checks and social previews

Run `pnpm check:spelling` for Tilde. Review unfamiliar words in context before adding them to
`tilde.toml`. Scope code identifiers to the files that need them.

The website runs `santi-og generate` before development and production builds. Each standard and
skill gets a 1200 × 630 preview. Other pages share the handbook image. Configure cards and icons in
`apps/website/og.config.mjs`. Turbo caches the generated assets and private route manifest together.
Site resolves the image for each route and OG renders the head and structured data.

The sitemap and `llms.txt` use the same pages as search, excluding fragment links. Robots points
to the sitemap index, which lists the existing `/sitemap.xml`. Run `pnpm check:website` for preview
drift and Astro Doctor, then `pnpm check:artifacts` for Site's built route audit. Both run in
`pnpm check`. The browser tests use Site's route contract with axe.

Astro loads the Markdown files named by the catalog as a content collection. Its Markdown
processor removes the Markdown title because the layout provides it, and resolves local guide links.
The changelog uses the same processor.

`@santi020k/site` 1.1.0 splits Lumen phone metadata into a separate file through `santiSite()` from
`@santi020k/site/astro`. Way keeps its static output and shared stylesheet. Wrangler serves
the built assets and runs `packages/mcp/src/worker.ts` first on the MCP and domain verification routes.
The Worker embeds the validated catalog, supports three read-only tools and uses a rate limit binding.
It has no repository access. The retired 0.2 local server is separate from this hosted endpoint.
After deployment, verify the public tools as well as the static routes and revision.

## Project setup and diagnostics

The npm archive includes the installer modules, starter instructions and packaged skills. The CLI
uses only Node built-ins. `installer/way.mjs` installs skills and starter files and records managed
file digests. [The manifest](../installer/README.md#manifest-schema) is project-local. Compare
checksums before replacing managed files. Preserve edits and keep templates from a starter under
project ownership. Run installation tests in temporary physical projects.

`installer/diagnostics.mjs` checks root markers, skills, agent instructions, Quality settings,
package scripts and workflow names. These are static indicators. No package script runs.
`installer/doctor.mjs` scans one project or immediate non-hidden Git directories and compares
snapshots by folder name and check ID. Keep the workspace and names stable. A renamed project
counts as absent and a new project. A review becomes resolved only when that check passes.
The dashboard excludes skipped checks from the percentage and shows review items first.
Reports use new files with private permissions and stay local. The website builds a fictional
example through the same renderer. Never copy a workspace report into the public assets.

## Global configuration ownership

`instructions/AGENTS.md` holds the short rules that every agent loads in every project. `pnpm run link`
connects it to Claude Code, Codex, Zed and Antigravity with symbolic links, together with the task and platform skills, and adds the global `git task` alias. The linked files stay in this
checkout, so there is no second copy to update, and Git keeps their history.

The script skips a file, link or alias it did not create, and reports it. `pnpm run link --remove` takes
away only its own links. It never writes models, permissions, trusted directories, integrations or
credentials. The explicit `--guards` option only adds the workspace command hook. Repository checks use temporary home folders, never the real ones. Run it again after
moving the checkout.

Keep the shared rules short: every session pays for them. Codex reads at most 32 KiB of combined
instructions by default.

## Tasks and the release branch

`skills/merge-into-release/scripts/git-task.mjs` is the `git task` command. It has no dependencies, so it
works in every repository. A task gets its own branch and worktree from the open release branch. Finishing
merges the release branch into the task, runs the check on that result, then moves the release branch
forward to exactly the checked commit. Changes to one repository take turns through a lock file.

Clean-up removes a branch or folder only with proof that nothing is lost: its commits are in a release
branch or `main`, it has no uncommitted files, and nothing is using it. Files that Git ignores and that
exist only in the task's folder move to `.worktrees/<repository>/.kept/` first; well-known build folders
are skipped. Removed branches are listed with their last commit in `.git/task-removed.log`.

## Tooling decisions

The workspace requires Node >=22.23.4 and pnpm 10.34.3. Pawl replaces ESLint Config Basic.
`pawl.config.ts` extends `@santi020k/pawl-policy`, keeps ESLint as the linter, and
`eslint.config.mjs` loads the flat config Pawl compiles. The policy's packs bring the TypeScript and
Astro rules. The catalog builds with TypeScript 7. Astro uses the TypeScript 6 compiler API. ESLint no longer
formats code. Prettier checks documents, JSON, YAML and CSS. The policy's style matches Prettier's
current output.

Lumen Astro 7.2 supplies interactive primitives, the Dots texture and Geist typography.
The unlayered Theme stylesheet supplies light and dark colors for both Lumen and the site,
plus Inter for the wordmark. The skill list reads repository SKILL.md metadata at build time.
The changelog renders packages/way/CHANGELOG.md. The search dialog loads the generated
/search.json only on demand. The Git example never executes commands.
Changesets versions the private catalog with privatePackages.version enabled. Tagging
stays with the GitHub release workflow.
The optional Lumen phone-input chunks are
generated but never requested by these pages. Quality
and Commitprompt remain the existing hook boundary. Astro Doctor's latest release raises the
minimum Node version, so it is not added. Auth, Dep Beacon and OG are cataloged for appropriate
consumers; this static documentation site has no auth or dependency-monitoring service.

## Verification

`pnpm check` runs the executable ESLint command-policy audit, zero-warning lint, type checks,
behavioral tests, builds, artifact checks, and non-code formatting. Astro warnings also fail the
type-check gate. `pnpm verify` adds browser tests and versioned release archives; it is the shared
pre-push and GitHub Actions completion gate. `pnpm test:browser` covers representative routes,
WCAG checks, responsive overflow, search, theme persistence, keyboard tabs, mobile navigation,
focus return, no-JavaScript navigation, and footer links.
Browser tests start a fresh worktree-local preview on port 4329 (`WAY_TEST_PORT` overrides it);
the `--ignore-lock` option prevents Astro from auto-backgrounding in agent environments so
Playwright owns server cleanup. Tests refuse occupied ports and verify the rendered package version to catch stale previews.
Marketplace manifests are checked alongside their plugin listings and source paths. For host
validation, run `claude plugin validate` on the Claude package and marketplace; Codex can install
the generated marketplace into a temporary profile. `pnpm audit:all` remains an optional sibling
repository audit and is independent of Way's completion gate.
The presentation audit checks source package manifests under `packages/`, excluding installed
dependencies, build output, caches, Git metadata and fixtures, as the package-policy audit does.
Generated copies cannot introduce duplicate findings or replace source metadata checks.
Release-workflow audits parse YAML and inspect each Changesets action's own `with` mapping.
Every action needs a nonempty `version` or `version-script` command; unrelated action inputs,
Node runtime settings and commented commands cannot hide a missing command. The development-only
`yaml` parser handles block and flow mappings.

## Hook and delivery ownership

The sibling website and Quality projects provide the reference patterns: Quality owns Git hook
launchers, Commitprompt owns commit messages, and package scripts own validation. `quality.yml`
delegates to `pre-commit` and `pre-push` rather than duplicating their commands. Pre-commit checks
the working tree without automatic fixes, so partially staged changes are never rewritten.
Pre-push checks the complete repository, browser behavior, and portable release packages.
`prepare` attempts installation with an existing compatible Quality CLI; `hooks:install` requires
it explicitly. Neither command downloads executables or overwrites another hook manager.
Installation requires the physical Git worktree root. Automatic setup skips source archives even
when extracted inside another repository, and explicit setup refuses a non-root directory before
invoking Quality, so an enclosing repository's hooks cannot be claimed accidentally.
Installer tests use temporary physical directories and fake tools, never live agent homes.

The workspace extends `@santi020k/way@1` from Quality 5.2.0. It inherits the required stack,
Actionlint and the pre-pull whitespace check. Local hooks keep Commitprompt validation and the
workspace pre-commit and pre-push commands. Run `pnpm exec quality hooks run pre-pull` to check
whitespace without fetching. Only `quality pull` dispatches that step before a pull.

The standalone Pawl task is off because ESLint loads the workspace policy. The `reported` setting
leaves Astro, OG and Tilde checks to `pnpm check`. Use `pnpm exec quality check --dry-run` to
inspect Actionlint and the five stages of the repository check. The fast checks precede code
validation and the workspace build. Website and artifact checks require that build. If a check
fails, `pnpm exec quality check --jobs 1 --format agent` suggests a focused rerun that includes
its prerequisites. Follow the complete `--only` list so generated files are available.

The fast group uses one worker and returns a failure after all four independent checks finish.
During a local pre-push, only a successful offline planner fixture run can be reused for ten
minutes. It reads the tracked workflow, configuration, graph and fixtures. Changes under
`apps/`, `packages/`, `docs/` and `tests/` alone leave those inputs unchanged. An unknown push
range, dirty tree or missing runtime identity forces live checks. Policy, spelling, formatting,
code, builds, browser tests and packaging always run on push. CI never reads this local cache.
Regenerate the reviewed helper with `pnpm exec quality hooks parallel-helper > scripts/parallel-hooks.mjs`
and inspect the diff when upgrading Quality.

### Shared Quality policy

Quality owns the [bundled Way preset](https://github.com/santi020k/quality/blob/main/crates/quality-cli/templates/santi020k-v1.yml).
The copy in `packages/way/quality/santi020k.yml` records the original v1 policy.
Update the built-in policy in Quality. A Way website deployment or npm release cannot change it.
Quality 5.1 resolves `@santi020k/way` and `@santi020k/way@1` locally even when the agent installer is present.
Before upgrading Quality here, verify the npm release and the commit behind its Git tag.
After installing the new CLI, preview `pnpm exec quality stack update quality --dry-run`. It includes
the exact Quality pin in the readiness policy. Update the dependency, lockfile, version marker, policy, all four Action references
and the independent version and commit in `scripts/lib/incremental-ci.test.mjs` together.
Keep the Commitprompt override and compare the effective hooks and checks before and after migration.

Teams can ship a separate package with a root `quality.yml` included in its npm files.
Install it in the consuming repository and use `extends: "@team/quality-preset"`.
The explicit form `extends: "npm:@team/quality-preset"` also works.
For unscoped packages use `npm:team-preset` because `team-preset` selects
`quality-presets/team-preset.yml` in the repository.
Quality reads `node_modules/@team/quality-preset/quality.yml` without running a package entry point.
Install locked dependencies before checks in CI. Review hooks and commands as executable code.
Use one base, keep deployment settings in the repository, and omit `extends` from the package.

With Quality 5.1, run `quality config simplify --extends @santi020k/way@1 --compact` **before** editing an existing
repository. Review the preview against the original file, including comments, then compare
`quality config show` before and after adoption. For a new project, start with
`version: 1` and `extends: "@santi020k/way"`. Quote the name in YAML. The original `santi020k@1` alias still works. Add `profile: recommended` separately to enable
automatic checks. Keep project-specific build order, deployment targets and release gates
in the repository.

### Continuous integration

The reusable Check workflow is the single CI validation definition, following GitHub's
[reusable workflow contract](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows).
Pull requests call it directly; main pushes enter Deploy website, which requires it before the
production job. Release publication calls it too. This avoids duplicate main-push checks while
keeping deployment credentials out of validation jobs. Deployment and release rebuild their own
checkout after validation; no untrusted PR artifacts are promoted into production. Production
deployments are serialized, and the public smoke check verifies the deployed commit. Releases
remain an explicit workflow dispatch because publication has a separate approval boundary. They attach
both plugin archives and the standalone installer to a GitHub Release. The release workflow
also publishes a versioned marketplace tag from the combined plugin tree. Its temporary Git
index excludes the checkout. A retry verifies the tree and never replaces an existing tag.

The private catalog supplies the version and package name. Only the generated installer
tarball is intended for npm. It contains the standalone executable, templates, license,
README and portable skills. It has no runtime dependencies or installation scripts.
Run `pnpm package:release` after building to exercise the extracted tarball in a temporary
project, check the marketplace tree and generate directory ZIPs. The Release dispatch
requires approval for both GitHub and npm. A separate job with read-only repository access
uses OIDC to publish the verified GitHub installer with provenance after marketplace publication.
See the [first-release setup](release-v0.3.0.md#set-up-npm-before-the-first-release).

#### Why the custom release steps remain

Way uses Changesets to preview version changes with `pnpm changeset status --since <base>`.
Quality 5 gates validation here. Way keeps its own publication workflow because the installer,
plugin archives and marketplace tag share a release. `scripts/publish-release.mjs` publishes versioned GitHub assets from the checked
main commit. `scripts/marketplace-tag.mjs` builds the combined Codex and Claude marketplace tree
in a temporary index and refuses to move an existing tag. The `recover_npm` dispatch input
is restricted to the 0.3.0 installer already attached to the GitHub Release, verified by its SHA-256,
without touching tags or assets. That lets a failed npm step be retried without a second
release. Deployment writes the commit SHA to `version.json`, and `scripts/smoke-website.mjs`
requires the public site to report that same commit. A successful Wrangler upload alone cannot
prove that the live site serves the merged revision. Quality’s native revision file uses a `revision` field. Way’s public endpoint and smoke test both use `commit`.

## Incremental checks

Keep `check` as the required status. The `repository` job runs `pnpm check:fast` (policy, offline planner
fixtures, spelling and formatting), builds and checks artifacts, then packages the installer and plugins.
Only an explicit reuse decision skips `pnpm ci:code` (lint, type checking and tests). The packaging step
builds its own inputs. Local `pnpm check` and pre-push still run all checks in their respective gates.
Only after the repository job succeeds can the selected browser job install Chromium and test the website. The final gate
checks the plan and both results, including unexpected skips. Deploy, release and manual runs
select both jobs. PR title validation runs independently.

The pinned Quality action reads `.github/incremental-ci.json` and `quality-validation.json`.
The latter lists shared website inputs, including catalog sources, and files read only by
the repository checks. Keep these lists current when adding build inputs. Unclassified paths
trigger both jobs. A README follow-up can reuse successful code and browser results from an ancestor
within four hours on the same PR, head repository, branch, workflow and base SHA.
Keep the base SHA suffix in the run name. The planner reads it as the original base even when GitHub
updates the PR metadata. Run `pnpm check:incremental` after changing the graph. For a committed diff use
`pnpm exec quality impact plan --config quality-validation.json --base <base> --head HEAD`. Failed or
cancelled browser jobs retry. Missing API evidence or an incomplete comparison runs both jobs.
Check the planner summary on the next PR. Compare a README edit with a catalog edit and confirm
the gate stays green only with all selected results. Apply `ci:full` before pushing to force both.

Run `pnpm exec quality ci parity` to compare local versions. For current hosted evidence use
`pnpm exec quality release doctor --pr NUMBER` or `pnpm exec quality ci diagnose --pr NUMBER`.
The gate covers the optional browser job. A local parity pass alone cannot establish readiness.

On a clean, trusted checkout with Chromium installed, collect fresh command-level samples outside
the repository. Run serially because the commands build into the same directories.

```sh
out=$(mktemp -d)
result=0
TURBO_FORCE=true pnpm exec quality release validate --full --repeat 2 --jobs 1 \
  --environment "$(node -p 'process.platform+"-"+process.arch+"-"+process.version')" \
  --history "$out/history.json" --format json > "$out/validation.json" || result=$?
pnpm exec quality ci flaky --history "$out/history.json" --format json > "$out/flaky.json" || result=1
echo "$out"
exit "$result"
```
