# Repository release audit

## Local snapshot on 2026-12-29

The four Way audits examined 32 direct Git directories, including the primary Way checkout.
These counts describe local files at the time of the audit. A match is a prompt for review,
not evidence of a hosted check, a tag or a deployment. Project names and individual reports stay local.

| Audit               | Observed result                                                                                                          | Follow-up                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Release workflows   | 19 deployment only, 10 deployment with manual release, one deployment with tags, one with all three, one automation only | No Changesets action detected. Check each project's actual delivery workflow before drawing conclusions. |
| Presentation        | 32 findings across root and package checks, including 11 missing README license sections                                 | Confirm licensing decisions with owners and fill in missing package metadata.                            |
| Quality             | 19 policy markers present, 13 missing. No direct ESLint command findings                                                 | Check whether each project already inherits the policy before adding a local copy.                       |
| Pull request titles | One match, one documented exemption, 30 missing or different                                                             | Compare the active provider and current equivalent checks before proposing changes.                      |

Run the audits separately from the persistent checkout with `pnpm audit:releases`,
`pnpm audit:presentation`, `pnpm audit:quality` and `pnpm audit:pull-requests`. The combined
command stops at the first failure. The workflow classifier uses matching text and filenames.
A reference to deployment in a workflow can be enough to match.

For repeatable adoption tracking, run the packaged doctor against the same workspace each time.
Use `--save` and `--compare` with separate snapshot files. Doctor checks project configuration
and installed skills. Its results cover different questions from these four audits.

## Historical inventory on 2026-07-26

The rows below preserve the previous inventory and its release decisions.

| Repository            | Release family                      | Gate and destination                                          | Standardization result                                                  |
| --------------------- | ----------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `aaronmgz`            | Deployment-only                     | Reviewed `main` to changed Cloudflare targets                 | Kept project-specific; no package release                               |
| `astro-doctor`        | Changesets                          | Release PR to npm, VS Marketplace, Open VSX, GitHub tags      | Uses optional `CHANGESETS_TOKEN` with built-in-token fallback           |
| `coolstead`           | Tagged native                       | Reviewed tag to signed/notarized DMG, Sparkle, Homebrew       | Kept tag gate and immutable asset checks                                |
| `dep-beacon`          | Changesets                          | Release PR to npm and extension registries                    | Added retry and concurrency; uses existing `GH_TOKEN`                   |
| `eslint-config-basic` | Changesets                          | Release PR to npm, GitHub Releases, and published docs        | Restored release PR using existing `PA_TOKEN`                           |
| `homebrew-tap`        | Distribution downstream             | Updated by native application release workflows               | Kept as a destination, not a release orchestrator                       |
| `lumen`               | Changesets                          | Release PR to npm and repository version tag                  | Added optional `CHANGESETS_TOKEN` contract with built-in-token fallback |
| `memudo.ai`           | Deployment-only                     | Reviewed `main` to Cloudflare Workers and Pages               | Kept project-specific; no package release                               |
| `observatory`         | No GitHub release workflow          | Local/private application                                     | Documented; no release mechanism invented                               |
| `postlens`            | Tagged native plus deployment       | Reviewed tag to TestFlight; `main` to website                 | Kept protected environment and preflight                                |
| `santi020k-theme`     | Changesets plus downstream releases | Release PR to npm, VS Marketplace, Open VSX, Chrome, Terminal | Added optional `CHANGESETS_TOKEN` contract with built-in-token fallback |
| `santi020k-way`       | Standards and audit automation      | Pull-request check for sibling release-workflow drift         | Created reusable guidance, templates, inventory, and executable audit   |
| `website`             | Versioned private application       | Release PR to semantic tag and GitHub Release                 | Added optional `CHANGESETS_TOKEN` contract with built-in-token fallback |
| `workspace-organizer` | Tagged native                       | Reviewed tag to signed/notarized app, Sparkle, Homebrew       | Kept tag gate and immutable asset policy                                |

## Shared baseline

Changesets repositories should satisfy:

- reviewable version and changelog pull request;
- non-cancelling release concurrency;
- manual retry;
- the documented project token when configured, otherwise the built-in token;
- project-owned publish command;
- npm provenance where applicable;
- downstream publication gated on successful package publication.

Tagged native repositories should satisfy:

- semantic tag input;
- exact-tag checkout;
- tag-to-version validation;
- repository validation before signing;
- immutable versioned assets;
- safe retry without replacement;
- downstream update only after primary publication.

Deployment-only repositories are intentionally excluded from Changesets.
