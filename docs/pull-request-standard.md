# Semantic pull request titles

Pull request titles follow Conventional Commits so squash merges produce useful history and release
automation can understand intent.

## The standard

- Use `feat`, `fix`, `docs`, `style`, `chore`, `refactor`, `perf`, `test`, `ci`, `build`, or
  `revert`.
- Start the subject with a lowercase letter.
- Use `!` before the colon for a breaking change, such as `feat!: replace the public API`.
- Add a scope only when it improves meaning, such as `fix(vscode): restore revision navigation`.
- Do not maintain a global scope allowlist. Each repository owns its vocabulary, and an omitted
  scope is valid for repository-wide work.
- Ignore Changesets release pull requests carrying the `autorelease: pending` label.

The workflow uses `pull_request_target` so it can validate titles from forked pull requests. It must
remain metadata-only: never add checkout, cache, build, or execution steps to this workflow.

## Install or update

Copy [`templates/pr-title.yml`](../templates/pr-title.yml) to
`.github/workflows/pr-title.yml` in the target repository.

Run the sibling audit from this repository:

```bash
pnpm run audit:pull-requests
pnpm run check
```

Repositories may opt out when their local `AGENTS.md` documents a stronger constraint. The audit
contains the matching named exception and reason so exclusions stay deliberate and reviewable.

The audit parses YAML and checks the canonical semantic-title action configuration: all six
events above, the allowed types, optional scopes, a lowercase ASCII first letter, and the
`autorelease: pending` exemption. Equivalent block and flow YAML formatting is accepted.
Validation must run unconditionally and its failures must remain blocking. Checkout, cache, shell
steps, job containers, services and unrelated actions are rejected in this metadata-only workflow.
Trigger filters cannot omit validation for selected branches or paths. Custom validators and
conditional workflows require review and a documented exception; matching words in comments or
unrelated configuration never establish readiness.
The effective job permissions must grant only pull-request read and status write access; other
permissions can be explicitly `none`. The action uses the built-in GitHub token expression,
inherited from workflow or job environment settings or supplied at the step.
