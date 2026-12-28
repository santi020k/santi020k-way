---
name: way-review
description: Review a diff, branch, architecture proposal, or repository for correctness, compatibility, quality, security, and data safety, reporting evidence-backed findings with concrete fixes. Use when asked to review or audit code without changing it.
---

# Review with evidence

Find real problems, prove them, and propose concrete fixes. A review does not authorize edits, messages, publication, or production changes.

## 1. Establish scope

- Read the project's own instructions and documented exceptions first; they override general preferences.
- Identify exactly what is under review: a diff against a base branch, a set of files, or a written proposal.
- Read the changed code together with its callers, tests, and types, not the diff lines alone.

To inspect a branch locally without changing anything:

```bash
git diff --stat main...HEAD
git diff main...HEAD
git log --oneline main..HEAD
```

## 2. Check what matters

Correctness and regressions:

- Does the change do what it claims, including failure, empty, and boundary cases?
- Are all callers and consumers updated when a contract changed?

Compatibility:

- Stable released contracts such as exports, CLI flags, config, URLs, events, and stored formats stay backward compatible by default.
- Pre-1.0 or explicitly experimental contracts may break, but the break must be deliberate, applied to every consumer, and documented with migration notes.

Quality:

- No new any, unsafe casts, non-null assertions, or suppressions hiding diagnostics.
- Lint gates fail on a single warning; quiet flags must not hide output.
- Tests assert behavior and cover the changed paths and the regression.

Security and data safety:

- Untrusted input is validated at the boundary.
- Secrets, tokens, authorization headers, and personal data never reach code, logs, fixtures, or screenshots.
- Destructive or irreversible data changes have a verified recovery path and are separated from application rollout when mixed versions can run.

Design and architecture:

- The change reuses existing patterns and components instead of adding a parallel abstraction.
- For visual changes, inspect the rendered result when available, including keyboard access, themes, and reduced motion.

## 3. Write findings

Each finding states evidence, impact, and a fix. Separate required fixes from preferences and from accepted project exceptions. Do not invent findings to fill a checklist, and do not recommend unrelated migrations.

```text
[Required] src/api/users.ts:42 — Unvalidated request body
Evidence: req.body is passed to db.insert without parsing; the schema in src/schema.ts is unused here.
Impact: Malformed or oversized input reaches the database; the email field can be missing.
Fix: Parse with the existing UserSchema before insert and return 400 on failure; add a test for a missing email.

[Preference] src/ui/Card.tsx:10 — Duplicate spacing values
Evidence: Hardcoded 16px padding while the theme exposes a spacing token.
Fix: Use the spacing token. Not blocking.
```

End with a short verdict:

```text
Verdict: Not ready — 1 required finding, 1 preference.
Evidence used: diff main...HEAD (4 files), local test run passed (local evidence only).
Not verified: CI status, deployed behavior.
```

## 4. Re-review revisions

When the author updates the change, give every earlier finding an explicit disposition:

```text
1. Unvalidated request body — Fixed in a3f9c21; test added and passing.
2. Duplicate spacing values — Declined by author: design tokens are not adopted in this package yet (documented exception).
```

Verify each fix against the current revision before marking it resolved. A passing local check is local evidence only; it does not prove CI or production behavior.
