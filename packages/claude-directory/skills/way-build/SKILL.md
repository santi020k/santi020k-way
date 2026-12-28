---
name: way-build
description: Implement a feature or fix inside an existing repository with focused changes, strict typing, behavioral tests, and the repository's own zero-warning checks. Use when asked to build, add, change, or fix code.
---

# Build with evidence

Implement exactly what was requested within the existing architecture. Prove the result with the checks the repository already defines.

## 1. Read the project first

Before editing, review these sources.

- The project's own contributor guidance and its readme.
- The declared runtime version, dependency list, and the tooling the project already uses.
- The code nearest to the change and its existing tests.
- The current state of the working tree, so unrelated changes stay untouched.

Keep the project's existing tooling. Reuse existing code or a current dependency whenever it already covers the need. Before adding a new dependency, confirm its current version and read its migration notes.

## 2. Plan the smallest sound change

- Fix the root cause. Skip speculative abstractions and unrelated refactors.
- Keep business rules in the consuming application. Shared libraries stay generic.
- When a public contract changes, update its types, schemas, tests, docs, and every consumer in the repository in the same change.
- Ask before material changes to architecture, behavior, security, cost, data, or external state. Decide routine, reversible choices from evidence.

## 3. Implement with strict types

- Use precise domain types. Treat genuinely unknown input as unknown and narrow it through validation or type guards.
- Leave checks at full strength. Escape-hatch types, unsafe casts, forced non-null claims, inline suppression comments, wider ignore patterns, and lowered rule severity all hide real problems.
- A narrow suppression is acceptable only when the root cause cannot be fixed safely. Explain the reason next to it and leave a tracking reference.
- Handle errors at boundaries with useful context. Keep secrets and sensitive personal data out of logs and error messages.

Example. A user payload arrives from a request as unknown data. Write a type guard that confirms an identifier and an email are both present as text. The parser returns the typed user when the guard passes and throws a clear error naming the missing fields when it fails. No cast is needed anywhere.

## 4. Test behavior

Add the narrowest useful tests while implementing. Cover the successful path, relevant failures, boundaries, and the regression being fixed. Assert observable behavior over internal details.

Example. For the payload parser above, one test confirms a complete payload comes back unchanged. A second test confirms a payload without an email is rejected with the invalid payload error. Write both with the test runner the repository already uses.

## 5. Verify with the repository's gates

Use the check names the project defines. Run them from narrow to broad, starting with lint and type checking, then focused tests for the changed area, then the full repository gate.

Every check must finish successfully. Lint must report zero warnings and the type checker zero diagnostics. A single warning is unfinished work. Fix it at the source and rerun.

For UI changes, also inspect the rendered result at desktop and phone widths, with keyboard navigation, in every supported theme, and with reduced motion. Reuse the project's existing components and design tokens.

## 6. Report

Close with a short report covering these points.

- **Outcome.** Added payload validation to the user parser. Invalid input now fails with a clear error.
- **Files.** The parser module and its test file.
- **Checks run.** Lint with zero warnings, type checking with zero errors, two passing tests, and a passing full gate.
- **Not verified.** Production behavior. Nothing was pushed or deployed.

Claim a check passed only when it actually ran. When a check cannot run, name the check, quote the error, and say whether the change caused it.

This skill covers local edits only. Pushing, opening pull requests, deploying, publishing, and sending messages each need explicit permission from the user.
