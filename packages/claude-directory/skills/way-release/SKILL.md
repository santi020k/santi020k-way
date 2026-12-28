---
name: way-release
description: Review or design a release process for packages, signed native apps, or hosted deployments, and prepare a release branch locally with versioning, migration notes, recovery guidance, and verification. Use when planning, auditing, or preparing a release.
---

# Release safely

A release is complete only when the published result is verified, not when a build turns green. Preparing a release locally is allowed; pushing, opening pull requests, merging remotely, tagging remotely, publishing, and deploying each require explicit permission from the user.

## 1. Classify the release

Different targets have different boundaries:

- Versioned packages and extensions: changes accumulate through change files, such as Changesets, and ship through a reviewed release pull request into the main branch. Automation publishes from the merged commit.
- Signed native applications: an immutable, reviewed semantic-version tag on the merged main commit drives build, signing, notarization, and distribution.
- Hosted applications: deploy continuously from the main branch; they do not need artificial package versions.

## 2. Select the version and base

Resolve the exact version from evidence before branching: manifests, changelog, release docs, existing tags, and open release branches. Reuse an active release branch for that version rather than creating a competing one. If the version is ambiguous, ask; never invent one.

```bash
git fetch --tags
git tag --list 'v*' --sort=-v:refname | head -n 5
git branch --all --list '*release/*'
git status --short
```

Example interpretation:

```text
Latest tag: v0.2.0. Open branch: release/v0.3.0. Pending change files: 3 minor.
Decision: continue on release/v0.3.0; do not create release/v0.2.1.
```

Name release branches release/v followed by the semantic version, for example release/v1.4.0 or release/v1.4.0-beta.1.

## 3. Prepare the release locally

- Run the versioning step on the release branch and commit final versions, changelogs, lockfile updates, migration notes, and consumed change files together.
- Preserve unrelated work and keep Git hooks enabled.
- Write migration notes for every externally visible breaking change, even on pre-1.0 versions.
- Write a recovery plan. Published versions and tags are immutable, so recovery means a new fix version, not replacing the old one.

```markdown
## Migration

- The config option cacheDir was renamed to cacheDirectory. Rename it in your config file.

## Recovery

- If 1.4.0 is faulty, publish 1.4.1 with the fix. Do not unpublish or move the v1.4.0 tag.
```

Then run the repository's full gate:

```bash
pnpm run check
```

Expected result: exit status 0 with zero lint warnings and zero type diagnostics.

## 4. Review before the first push

Before the release branch is first pushed or proposed, get an independent review of the complete diff against the release base, focused on correctness, regressions, security, data safety, compatibility, tests, docs, migrations, and release automation. Give every finding a disposition: fix it and rerun affected checks, or reject it with technical evidence. If no independent reviewer is available, say so explicitly instead of claiming the release was reviewed.

## 5. Audit release automation

When reviewing an existing workflow, check that it:

- publishes only from the reviewed, merged main commit, never from a developer machine or unreviewed working tree;
- runs one release at a time and never cancels a release in progress;
- grants only required permissions and keeps credentials out of files, logs, and examples;
- is safe to rerun: it checks the destination first, skips existing identical versions, and treats a mismatched existing version as a failure;
- never force-moves or replaces published tags or artifacts;
- verifies registry metadata, tags, artifacts, and a smoke test after publishing;
- skips downstream steps when nothing was published.

Report gaps as findings:

```text
[Required] release workflow — Publication can run concurrently
Evidence: no concurrency group; two merges in quick succession start two publish jobs.
Fix: add a release concurrency group with cancel-in-progress disabled.
```

## 6. Report status honestly

```text
Prepared locally: release/v0.3.0 — versions, changelog, migration notes, recovery plan.
Checks: pnpm run check passed on the release commit.
Review: independent review done, 2 findings fixed, 1 rejected with evidence.
Not done (needs your permission): push, pull request, merge, publish, post-release verification.
```

Keep local integration distinct from publication. Report concrete blockers instead of bypassing failing gates, hooks, or reviews.
