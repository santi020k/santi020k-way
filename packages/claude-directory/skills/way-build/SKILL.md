---
name: way-build
description: Implement a feature or fix inside an existing repository with focused changes, strict typing, behavioral tests, and the repository's own zero-warning checks. Use when asked to build, add, change, or fix code.
---

# Build with evidence

Implement exactly what was requested, using the repository's existing architecture, and prove it with the repository's own checks.

## 1. Read the project first

Before editing, inspect:

- project instructions such as AGENTS.md, CLAUDE.md, CONTRIBUTING.md, and the README;
- the package manifest, lockfile, and declared runtime version;
- the code nearest to the change and its existing tests;
- the working tree status, so unrelated changes stay untouched.

Use the declared package manager. Never switch from one package manager to another, and never add a dependency when existing code or an installed package already covers the need. Verify any new dependency's current version and migration notes before adding it.

## 2. Plan the smallest sound change

- Solve the root cause; avoid speculative abstractions and unrelated refactors.
- Keep business rules in the consuming application, not in shared libraries.
- When a public contract changes, update its types, schemas, tests, docs, and every in-repository consumer in the same change.
- Ask before material changes to architecture, behavior, security, cost, data, or external state. Decide routine, reversible choices from evidence.

## 3. Implement with strict types

- Use precise domain types. Treat genuinely unknown input as unknown and narrow it with validation or type guards.
- Do not add any, unsafe casts, non-null assertions, ts-ignore, ts-expect-error, eslint-disable, wider ignore patterns, or lowered rule severity to make a check pass.
- A narrow suppression is acceptable only when the root cause cannot be fixed safely; explain why in a comment and leave a tracking reference.
- Handle errors at boundaries with useful context. Never log secrets, tokens, or sensitive personal data.

Example of narrowing unknown input instead of casting:

```ts
type User = { id: string; email: string }

const isUser = (value: unknown): value is User =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  typeof value.id === 'string' &&
  'email' in value &&
  typeof value.email === 'string'

export const parseUser = (payload: unknown): User => {
  if (!isUser(payload))
    throw new Error('Invalid user payload: expected id and email strings')
  return payload
}
```

## 4. Test behavior

Add the narrowest useful tests while implementing: the successful path, relevant failures, boundaries, and the regression being fixed. Prefer tests of observable behavior over implementation details.

```ts
import { describe, expect, it } from 'vitest'
import { parseUser } from './parse-user'

describe('parseUser', () => {
  it('accepts a valid payload', () => {
    expect(parseUser({ id: 'u1', email: 'a@example.test' })).toEqual({
      id: 'u1',
      email: 'a@example.test'
    })
  })

  it('rejects a payload without an email', () => {
    expect(() => parseUser({ id: 'u1' })).toThrow('Invalid user payload')
  })
})
```

Use the test runner the repository already has; the example above assumes Vitest.

## 5. Verify with the repository's gates

Use the script names from the manifest and instructions. A typical loop, from narrow to broad:

```bash
pnpm run lint -- --max-warnings=0
pnpm run typecheck
pnpm run test -- parse-user
pnpm run check
```

Expected result: every command exits with status 0, lint reports zero warnings, and the type checker reports zero diagnostics. One warning is unfinished work; fix it at the source and rerun.

For UI changes, also check the rendered result at desktop and phone widths, keyboard navigation, supported themes, and reduced motion. Reuse the project's existing components and design tokens rather than creating a second design system.

## 6. Report

Summarize in this shape:

```text
Outcome: Added payload validation to parseUser; invalid input now fails with a clear error.
Files: src/parse-user.ts, src/parse-user.test.ts
Checks run: lint (0 warnings), typecheck (0 errors), tests (2 passed), check (passed)
Not verified: production behavior; nothing was pushed or deployed.
```

Never claim a check passed unless it ran. If a check cannot run, report the exact command and error, and say whether the failure is caused by the change or is unrelated.

This skill authorizes local edits only. Pushing, opening pull requests, deploying, publishing, and sending messages require explicit permission from the user.
