---
name: way-release
description: Review or design a release process for packages, signed native apps, or hosted deployments, and prepare a release branch locally with versioning, migration notes, recovery guidance, and verification. Use when planning, auditing, or preparing a release.
---

# Release safely

A release is complete once the published result is verified. A green build alone is only a step along the way. Preparing a release locally is allowed. Pushing, opening pull requests, merging remotely, tagging remotely, publishing, and deploying each need explicit permission from the user.

## 1. Classify the release

Each target has its own boundaries.

- **Versioned packages and extensions.** Changes accumulate as change notes and ship through a reviewed release pull request into the main branch. Automation publishes from the merged commit.
- **Signed native applications.** An immutable, reviewed semantic version tag on the merged main commit drives build, signing, notarization, and distribution.
- **Hosted applications.** These deploy continuously from the main branch and need no artificial package versions.

## 2. Select the version and base

Resolve the exact version from evidence before branching. Look at manifests, the changelog, release docs, existing tags, open release branches, and the current state of the working tree. Reuse an active release branch for that version and avoid creating a competing one. When the version is ambiguous, ask the user and leave the choice open until they answer.

Example. The latest tag is version 0.2.0, a release branch for 0.3.0 is already open, and three pending change notes are all minor. The right move is to continue on the 0.3.0 branch and skip creating a 0.2.1 branch.

Name release branches after the semantic version they carry, with a release prefix. Examples include a branch for 1.4.0 or for the 1.4.0 beta 1 prerelease.

## 3. Prepare the release locally

- Run the versioning step on the release branch. Commit final versions, changelogs, dependency lock updates, migration notes, and consumed change notes together.
- Preserve unrelated work and keep repository hooks enabled.
- Write migration notes for every externally visible breaking change, even before version 1.0.
- Write a recovery plan. Published versions and tags are immutable, so recovery always means a new fix version.

Example migration note. A cache directory option was renamed, so users rename that option in their project setup.

Example recovery note. If 1.4.0 is faulty, publish 1.4.1 with the fix. Leave the 1.4.0 release and its tag in place.

Then run the repository's full quality gate. It must finish successfully with zero lint warnings and zero type diagnostics.

## 4. Review before the first push

Before the release branch is first pushed or proposed, get an independent review of the complete diff against the release base. Focus it on correctness, regressions, security, data safety, compatibility, tests, docs, migrations, and release automation. Give every finding a disposition. Either fix it and rerun the affected checks, or reject it with technical evidence. When no independent reviewer is available, say so plainly and make no claim that the release was reviewed.

## 5. Audit release automation

When reviewing an existing workflow, confirm each of these properties.

- It publishes only from the reviewed, merged main commit. Developer machines and unreviewed working trees never publish.
- It runs one release at a time and never cancels a release in progress.
- It grants only the permissions it needs and keeps credentials out of files, logs, and examples.
- It is safe to rerun. It checks the destination first, skips existing identical versions, and treats a mismatched existing version as a failure.
- It never moves or replaces published tags or artifacts.
- It verifies registry metadata, tags, artifacts, and a smoke test after publishing.
- It skips downstream steps when nothing was published.

Report gaps as findings. For example, a required finding notes that publication can run concurrently. The evidence is a workflow with no concurrency limit, where two quick merges start two publish jobs. The fix is a single release concurrency group that lets a running release finish.

## 6. Report status honestly

Close with a status report covering these points.

- **Prepared locally.** The 0.3.0 release branch with versions, changelog, migration notes, and a recovery plan.
- **Checks.** The full gate passed on the release commit.
- **Review.** Independent review done, with two findings fixed and one rejected with evidence.
- **Needs your permission.** Push, pull request, merge, publish, and post-release verification.

Keep local integration distinct from publication. When a gate, hook, or review fails, report the concrete blocker and leave the safeguard in place.
