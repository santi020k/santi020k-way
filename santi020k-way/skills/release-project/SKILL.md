---
name: release-project
description: Check what is missing for a release, prepare a version locally, or verify what actually shipped. Use for packages, native distribution and deployments.
---

# Prepare a release

Read the project release guide and workflow triggers. Start with `git task release`, `git task audit`, tags by version and the diff from the last shipped tag. Check the registry, open release PRs and CI for the exact revision when accessible. Record unknowns. A branch name alone cannot establish the version.

- For Quality, inspect `quality release status`, changes and required checks. For Changesets, inspect pending fragments. Respect generated versions and lockfiles.
- For libraries, verify the packed exports in a disposable consumer, including peer ranges. Order dependent releases from providers to consumers.
- For native builds, check the build number, signing identity availability, expiration, target platforms and rollback artifact without reading private keys or contacting a store.
- For sites and Workers, identify the environment, required bindings, migrations and rollback order. Test locally against fixtures.

Prepare only the authorized work through the repository task workflow. Separate release readiness, local integration, push, publication and deployment in the result. Give the exact blocker and evidence for each unverified step. A request to check readiness authorizes no external mutation.
