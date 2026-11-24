# Way implementation and maintenance

## Sources and outputs

`standards/catalog.json` indexes accepted standards, architecture decisions, and the original
Codex global guidance. Each record declares its scope, owning source, review date, and tags.
`standards/core.md` is the concise automatic entry point; `standards/reference/global-original.md`
retains the full source policy. Edit the closest canonical source, then rebuild. A reference's
review date describes the guidance, not the current version of a referenced library.

`packages/way` validates the generated catalog, exposes typed queries, runs the read-only stdio
MCP server, and manages local instructions. `scripts/build-catalog.mjs` creates its JSON artifact
and an internal generated module so both Node and Astro bundle the same source safely.
`packages/way/src/catalog-schema.ts` owns shared build/runtime validation: safe IDs and relative
Markdown sources, unique identities, a required core entry, ISO review dates, and verified
SHA-256 hashes. Hashes use the schema-normalized entry order so build and runtime agree.

`skills/way-build`, `skills/way-review`, and `skills/way-release` hold task workflows. The plugin
builder materializes their linked references from the catalog; generated copies are never edited
by hand. `packages/plugin/dist/{codex,claude}` contains complete local marketplaces with portable
manifests, host adapters, skills, and bundled MCP runtimes. The Claude adapter expands
`CLAUDE_PLUGIN_ROOT`; Codex resolves its working directory from the installed plugin.

`apps/website` renders the same catalog with Astro, Lumen, and Theme. It includes search, source
provenance, architecture decisions, installation examples, light/dark themes and canonical
metadata for `https://way.santi020k.com`. Its static pages need no database, tracking or credentials;
the v1 Worker also serves the read-only catalog described below.
Catalog links resolve from each document’s owning source to the corresponding website route,
so the same Markdown remains navigable in the repository. Documentation templates are served
as downloads rather than broken repository-relative links. Inline and reference-style Markdown
links preserve query strings and section fragments. Template paths resolve relative to the owning
source, including nested documents; external URLs, page anchors and code examples stay unchanged.
Images must use explicitly managed website public assets or absolute HTTPS URLs. Catalog builds
do not publish arbitrary repository-relative image files.
The architecture page traces authoring, catalog validation, and delivery in reading order, then
explains read-only retrieval versus explicit CLI setup and links to the accepted decisions. Its
flow stacks on small screens and uses ordinary links without additional client JavaScript.
Source and download directories are regenerated from scratch so retired catalog entries and
templates are removed on incremental builds; other public assets remain intact.

The shared header and footer own site navigation through `apps/website/src/lib/navigation.ts`.
The compact header stays available while reading; mobile navigation uses Lumen's native dialog
and focus handling, with ordinary links retained before enhancement or when JavaScript is off.
The site adds background scroll locking and closes the mobile dialog when crossing into the
desktop layout. Footer groups expose the main routes, design and library guides, and the owned
Lumen and Theme sites. Keep 44px link targets, visible current-route cues, and reduced motion.

## Global configuration ownership

`way setup` previews a small managed instruction section and hashed local references. `--apply`
requires the matching preview hash. Changed instructions receive a private backup receipt;
rollback is conditional on the current file still matching the installed version. An edited
managed section is rejected, while personal text outside the section survives updates. Existing
references must be regular files of the expected byte size before content comparison, including
during a no-op update. Pipes and other special files are rejected without blocking the installer. Symlink paths are
refused and writes are serialized by a local lock. If a process is killed, inspect the directory
and remove its stale `.way-setup.lock` only after confirming no installer remains running.
A killed process can also leave a `.way-<uuid>.tmp` file or an incomplete backup receipt. Inspect
these files privately and preserve needed recovery content before manually removing confirmed
leftovers; setup never sweeps files by name. A receipt records an attempted installation, so its
presence alone does not prove that instructions were replaced. Backup discovery checks the live
target before offering rollback and reports invalid receipts for manual inspection.
For caught failures before replacement, setup removes only its own newly created receipt,
including a partial receipt write. Cleanup failures report the retained receipt ID. A completed
replacement always retains its receipt, even if later lock cleanup fails.
Instruction replacement preserves the original file permissions even under a restrictive process
umask; backup receipts and new references remain private.

`way backups <agent>` discovers receipt IDs and creation times without returning saved instruction
text. It validates receipts, rejects symlinks and unsupported file sizes, filters by agent, and
reports whether the current target still matches each recorded installation. Listing never writes
or takes an installer lock. Its availability flag is a snapshot; rollback still requires a fresh
preview and rechecks the target under the existing write lock.

First installation preserves existing guidance, including its size. Santiago's captured global
file exceeds the default Codex 32 KiB combined instruction budget. Review and manually retire
superseded personal text after making a backup; the installer never silently removes it.
Runtime settings are deliberately separate. `config/` contains optional MCP-only examples;
merge the relevant section manually, or install the plugin that supplies it. Use only one MCP
registration per host. No real agent home is modified by repository validation.
Both existing and proposed instruction files must fit the supported 1 MiB limit. Setup rejects an
oversized proposal during preview, before creating references or backups, so installed files remain
readable by updates and rollback. Invalid UTF-8 is rejected before instruction writes; UTF-8 BOMs,
non-ASCII text and existing line endings round-trip unchanged. Rollback accepts only regular,
bounded receipt files with valid hashes, timestamps, ordinary permission bits and restored content
within the instruction size limit. These checks validate receipt structure, not authenticity;
backup receipts must remain private and trusted. Rollback and backup discovery share receipt
validation and report malformed receipts without forwarding parser diagnostics that may contain
private instruction text. Backup discovery hashes the current instructions once per listing.

## Tooling decisions

The workspace requires Node >=22.23.4 and pnpm 10.34.3. ESLint Config Basic and Astro presets remain
pinned at 3.0.0. Core, TypeScript, and
Astro lint contracts are selected explicitly, avoiding automatic activation of the deprecated
integrations package. TypeScript 6 is the newest stable version accepted by Astro's checker.
ESLint owns JS/TS/Astro formatting; Prettier checks documents, JSON, YAML and CSS independently.

Lumen owns interactive primitives and their runtime; Theme owns brand tokens and typography.
Montserrat is vendored from the Theme repository with its OFL license because the installed
Theme package does not yet include the font assets. The optional Lumen phone-input chunks are
generated but never requested by these pages. Quality
and Commitprompt remain the existing hook boundary. Astro's checker remains the website diagnostic gate. Auth, Dep Beacon and OG are cataloged for appropriate
consumers; this static documentation site has no auth or dependency-monitoring service.

## Verification

`pnpm check` runs the executable ESLint command-policy audit, zero-warning lint, type checks,
behavioral tests, builds, artifact checks, and non-code formatting. Astro warnings also fail the
type-check gate. `pnpm verify` adds browser tests and versioned release archives; it is the shared
pre-push and GitHub Actions completion gate. `pnpm test:browser` covers representative routes,
WCAG checks, responsive overflow, search, theme persistence, keyboard tabs, mobile navigation,
focus return, no-JavaScript navigation, and footer links. Generated plugin
MCP servers are exercised from isolated directories without repository dependencies.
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
Release-workflow audits parse YAML and inspect each Changesets action's own inputs and effective
permissions, environment and concurrency. Every action needs a nonempty `version` or
`version-script` command and the documented automation token. Publishing actions also need a
non-cancelling concurrency group and a dispatch retry when triggered by a push. Job permissions
replace workflow permissions; environment variables inherit with step-level overrides. Comments,
unrelated jobs and separate workflows cannot supply missing safeguards. Both block and flow YAML
forms are supported. The development-only
`yaml` parser handles block and flow mappings without adding runtime dependencies to the CLI.
The PR-title audit uses the same parser to verify its metadata-only workflow and semantic-title
action inputs. It refuses checkout, caching, shell steps, skipped validation and ignored failures.
Its workflow template and Way's own title check both require a lowercase ASCII first letter.

## Hook and delivery ownership

The sibling website and Quality projects provide the reference patterns: Quality owns Git hook
launchers, Commitprompt owns commit messages, and package scripts own validation. `quality.yml`
delegates to `pre-commit` and `pre-push` rather than duplicating their commands. Pre-commit checks
the working tree without automatic fixes, so partially staged changes are never rewritten.
Pre-push checks the complete repository, browser behavior, and portable release packages.
`prepare` attempts installation with the pinned Quality CLI; `hooks:install` requires
it explicitly. Neither command downloads executables or overwrites another hook manager.
Installation requires the physical Git worktree root. Automatic setup skips source archives even
when extracted inside another repository, and explicit setup refuses a non-root directory before
invoking Quality, so an enclosing repository's hooks cannot be claimed accidentally.
Installer tests use temporary physical directories and fake tools, never live agent homes.

The reusable Check workflow is the single CI validation definition, following GitHub's
[reusable workflow contract](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows).
Pull requests call it directly; main pushes enter Deploy website, which requires it before the
production job. Release publication calls it too. This avoids duplicate main-push checks while
keeping deployment credentials out of validation jobs. Deployment and release use their own checkout after validation and reuse matching Turbo
outputs through toolchain-isolated caches; no untrusted PR artifacts are promoted into production. Production
deployments are serialized, and the public smoke check verifies the deployed commit. Releases
remain an explicit workflow dispatch because package publication has a separate approval boundary.
Both initial publication and retries download the published archives and verify asset sizes,
checksums and file payloads against the checked revision before reporting success. A successful
upload command or matching tag alone does not establish that the release assets are complete.
Remote submission ZIPs share this verification path with the three existing tar archives. ZIP
members are checked in memory for CRCs, sizes, paths, collisions and regular-file types before
comparison with the locally generated payload. `yauzl` and `yazl` are development-only archive
dependencies; they are not included in the published CLI or Worker runtime.

## V1 hosted catalog and marketplace delivery

`mcp-server.ts` owns the three shared catalog tools. `mcp.ts` supplies stdio; `http.ts` supplies
stateless Streamable HTTP with a 32 KiB request limit, host/origin validation, no subscriptions,
and no application request logging. The immutable catalog is validated once per Worker isolate.
`worker.ts` routes only `/mcp` to that handler and delegates website paths to the existing ASSETS
binding. The SDK handles both modern and legacy stateless protocol traffic. Localhost hosts are
accepted for local Wrangler verification; untrusted browser origins are rejected. There is no
browser CORS API: Codex and Claude connect through their MCP transports.

The existing protected production workflow deploys the Worker and website together. `pnpm check`
includes a Wrangler dry run. Post-deployment smoke checks require the expected commit, then check
HTTP catalog version and hash against the local release. Twelve bounded attempts allow edge
propagation before reporting a deployment failure.
The route smoke check includes support, privacy, and terms and validates each HTML route's canonical
URL, so a successful homepage fallback cannot masquerade as a working policy page.

The plugin builder also produces remote editions without local runtimes and a combined native
marketplace. After immutable release publication, GitHub Actions publishes the generated tree to
`plugin-marketplace` with GitHub's Git Data API. This generated distribution branch is an intentional
exception to development branch naming. Both native hosts discover their marketplace at its root.
The publisher requires merged main, a matching published version tag, a stable GitHub Release,
and existing branch ownership metadata. It rejects version regressions and different commits for
the same version, preserves history, verifies the complete generated Git tree on retry, and never force-updates a racing branch. Failed publication
is retried through the release workflow; runtime credentials and agent homes are never copied.
`packages/plugin/listing.json` and `review-cases.json` own the shared listing metadata and reviewer
scenarios. The builder copies the website SVG mark into every edition and keeps portable and Codex
compatibility metadata aligned. Artifact checks verify listing fields, scenario counts, safe asset
references, square icon dimensions, and generated policy routes. SDK tests exercise the scenarios'
tool contracts; host prompt behavior still requires an actual native-host walkthrough.
The website's support, privacy, and terms pages share its existing document layout and expose
their navigation in the footer. Their browser tests cover accessibility, links, mobile layout,
and increased text size. These pages describe public catalog requests and provider processing
without claiming that a host's conversation is private or that the hosted service has an SLA.
The remote editions remain submission candidates until immutable artifacts, publisher verification,
demo, and public endpoint acceptance are complete. See [submission evidence](./plugin-submission.md)
and the v1 plan for the remaining release and host-review boundaries.

## Quality v2 and repeated builds

The unfinished v1.0.0 release adopts Quality 2.0.0 and immutable shared setup Actions.
`.quality-version` documents the CLI pin; hook installation requires that exact version.
The impact policy records catalog, plugin, website and browser ownership in shadow mode.
Shared standards, generated-source scripts, lockfiles, unknown paths and missing comparison
history select the full graph. Release and manual runs always record full plans. Planning
runs independently of the existing full `pnpm verify` gate, and the stable `check` aggregate
requires both jobs to succeed, including on reusable workflow calls.

The check, deployment and release workflows persist `.turbo/cache` using Quality's shared
setup Action. Outer cache identities separate platform, declared Node version, lockfile and source revision.
`WAY_TASK_RUNTIME` additionally records the resolved Node and pnpm versions and platform in
Turbo task hashes; Turbo validates those hashes before restoring outputs.
This avoids repeated package, plugin and website compilation for unchanged inputs while
keeping full checks, release packaging and deployed-revision smoke checks active. Production
revisions are still written by `prepare-deployment.mjs` after the build. Deployment remains
serialized and credentials are loaded only in its protected job. Browser evidence names include
the run attempt so a rerun cannot collide with an immutable earlier upload.

The check workflow caches `~/.cache/ms-playwright` by operating system, architecture and the
resolved Playwright version. A restored browser skips the download; system packages are still
installed on every run. A Playwright upgrade changes the key and downloads a fresh browser.

The release workflow first asks the GitHub API whether the deployment workflow's push run on
`main` completed its `validate / check` aggregate successfully for the release commit. Only that
confirmed result skips the release's own check; a missing, failed, cancelled, in-progress or
unreadable result runs the full reusable check before publishing. The `revalidate` input repeats
it regardless. Release packaging, publication and recovery checks are unchanged.

Run `QUALITY_BINARY=/path/to/quality node --test scripts/quality-impact.node-test.mjs`
for committed-source policy fixtures. Existing measurements did not justify replacing the
full gate with affected execution; this rollout preserves that decision. Hosted timings and
production deployment remain separate verification steps. Recover by reverting the workflow
changes and rerunning the full gate; do not move a published version tag.

## Security qualification for v1

The development workspace and website require Node 22.23.4 for Astro 7.4.13.
The standalone CLI and offline plugin retain their existing Node 22.22.3 contract.
Compatible security updates preserve Undici's separate 7.x and 8.x consumer
lines (7.30.2 and 8.13.1), fast-uri 3.1.9 and Import-X 4.18.1. The import-rule
regression exercises the installed adapter's private-module matching after its
minimatch API migration. Astro's WASM checker adapter receives its matching stable
1.11.3 runtime instead of an incompatible inferred 2.x prerelease peer. No audit
exception, weakened rule or age override is added.

Hook setup compares the CLI to `.quality-version` before installation. Automatic
setup explains a missing or different version without claiming installation;
explicit setup fails until the pinned version is available. Hook conflicts and
broken tools remain errors. Validation uses temporary physical agent directories
and never changes live agent homes. Keep the full `pnpm verify`, Worker dry run
and packed-plugin checks before release; public v1 endpoint and host acceptance
remain separate release gates.
