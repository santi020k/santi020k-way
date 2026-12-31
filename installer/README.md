# @santi020k/way

Run `npx @santi020k/way` in a project with Node 22.23.4 or later. This adds
Codex and Claude Code skills and starter instructions to this directory.
Choose one host with `npx @santi020k/way claude` or install just one skill with
`npx @santi020k/way codex way-review`. Use `npx @santi020k/way list` to see all names.

Existing files and skill folders are skipped. Review the added paths before
committing them together with `.way/manifest.json`.

## Start a project

`npx @santi020k/way init <library|website|service|native>` adds project-specific
`AGENTS.md` and `CLAUDE.md`, a `quality.yml` that extends `@santi020k/way`, tooling
files for that kind of project and the matching skills for both hosts. Existing
files are kept except for unchanged generic instruction templates previously added by Way. Add `--dry-run` to preview, or `--print AGENTS.md` to print one
starter file so you can merge it into your own. The command ends with next steps
for adopting Quality.

## Upgrade

`npx @santi020k/way upgrade [codex|claude|both] [skill ...]` updates installed
skills to the packaged version. Preview with `--dry-run` first.

- A file is replaced only when its checksum still matches the manifest.
- Modified, untracked or symlinked files are never overwritten. The whole skill
  is then kept as it is and the command exits with status 1.
- Skills that Way no longer ships are removed only when unmodified.
- Missing skills and packaged skills you have not installed are reported.
- Installs from 0.3 or earlier have no manifest. Files identical to the package
  are adopted; for any skill reported as a conflict, save your edits, remove
  its folder and run `npx @santi020k/way <host> <skill>`.

Run `npx @santi020k/way doctor` to check an installation.

## Repository health

Run `npx @santi020k/way doctor` from a project or use `--workspace DIR` for the direct
Git directories inside a workspace. Checks read local project markers and compare skills
against this package. They do not run scripts or contact a service. Review findings
against each project's actual CI and delivery policy.

```sh
npx @santi020k/way doctor --workspace ../projects --save first.json
npx @santi020k/way doctor --workspace ../projects --compare first.json --save next.json --dashboard health.html
```

Use fresh filenames and keep reports private. They contain folder names. Open the dashboard
locally or use `--json` to send a report to standard output. Snapshot comparisons match
folder names and check IDs. Absent projects and skipped checks cannot resolve a finding.
Use `--check` to exit with status 1 on findings. Invalid input exits with status 2.

## Manifest schema

`.way/manifest.json` records what the installer wrote. Commit it. Paths are
relative to the project root and use `/`.

```json
{
  "schema": 1,
  "package": "@santi020k/way",
  "version": "0.4.0",
  "starter": "library",
  "skills": { "codex": ["way-review"], "claude": [] },
  "files": {
    ".agents/skills/way-review/SKILL.md": {
      "sha256": "<64 hex>",
      "kind": "skill"
    },
    "AGENTS.md": { "sha256": "<64 hex>", "kind": "template" }
  }
}
```

- `schema` is `1`. Readers must refuse other values.
- `version` is the package version that last wrote the manifest.
- `starter` is present only after `way init`.
- `skills` is derived from `files` and lists tracked skills per host, sorted.
- `files` maps each managed file to the SHA-256 of the bytes Way wrote.
- `kind` is `skill` (under `.agents/skills/<name>/` or `.claude/skills/<name>/`),
  `template` (`AGENTS.md` or `CLAUDE.md` from a plain install, upgraded while
  unmodified) or `starter` (written by `init`, owned by the project and never
  upgraded).
- Paths never contain `..`, `.`, empty segments, `\` or `:`. Invalid manifests
  stop every command before it writes anything.
- The file is rewritten atomically, with keys sorted, only after a change.

[Handbook and native plugins](https://way.santi020k.com/start/)
