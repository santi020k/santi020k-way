---
name: way-review
description: Review a diff, branch, architecture proposal, or repository for correctness, compatibility, quality, security, and data safety, reporting evidence-backed findings with concrete fixes. Use when asked to review or audit code without changing it.
---

# Review with evidence

Find real problems, prove them, and propose concrete fixes. A review grants no permission to edit code, send messages, publish, or change production.

## 1. Establish scope

- Read the project's own guidance and documented exceptions first. They take priority over general preferences.
- Identify exactly what is under review. It may be a diff against a base branch, a set of files, or a written proposal.
- Read the changed code together with its callers, tests, and types.
- Inspect history and differences in read-only ways that leave the working tree as it was.

## 2. Check what matters

### Correctness and regressions

- The change does what it claims, including failure, empty, and boundary cases.
- Every caller and consumer is updated when a contract changes.

### Compatibility

- Stable released contracts stay backward compatible by default. These include exports, command flags, configuration options, links, events, and stored formats.
- Pre-1.0 or explicitly experimental contracts may break when the break is deliberate, applied to every consumer, and documented with migration notes.

### Quality

- No new escape-hatch types, unsafe casts, forced non-null claims, or suppressions that hide diagnostics.
- Lint gates fail on a single warning, and no quiet mode hides output.
- Tests assert behavior and cover the changed paths and the regression.

### Security and data safety

- Untrusted input is validated at the boundary.
- Secrets, access credentials, and personal data stay out of code, logs, fixtures, and screenshots.
- Destructive or irreversible data changes have a verified recovery path. They ship separately from application rollout whenever mixed versions can run.

### Design and architecture

- The change reuses existing patterns and components and avoids parallel abstractions.
- For visual changes, inspect the rendered result when available, including keyboard access, themes, and reduced motion.

## 3. Write findings

Each finding states evidence, impact, and a fix. Group required fixes, preferences, and accepted project exceptions separately. Report only problems you can support, and keep recommendations within the scope of the change.

Example of a required finding about an unvalidated request body in the users API handler.

- **Evidence.** The handler passes the request body straight to the database insert. The existing user schema goes unused here.
- **Impact.** Malformed or oversized input reaches the database, and the email field can be missing.
- **Fix.** Parse the body with the existing user schema before the insert and return a client error on failure. Add a test for a missing email.

Example of a preference about duplicate spacing values in a card component.

- **Evidence.** The padding is hardcoded while the theme exposes a spacing token.
- **Fix.** Use the spacing token. This is not blocking.

End with a short verdict. State readiness and the count of findings by group. Name the evidence used, such as the number of files in the diff and any local test run. List what remains unverified, such as continuous integration status and deployed behavior.

## 4. Re-review revisions

When the author updates the change, give every earlier finding an explicit disposition.

1. Unvalidated request body. Fixed in the latest revision, with a new passing test.
2. Duplicate spacing values. Declined by the author because this package has not adopted design tokens yet. This is a documented exception.

Verify each fix against the current revision before marking it resolved. A passing local check is local evidence only. Continuous integration and production behavior need their own confirmation.
