# Way v0.4.0

Way adds project starters, local diagnostics, snapshot comparison and managed skill upgrades.
The release includes the changes prepared on the 0.3.1 branch. The previous stable installer was
0.3.0. The public handbook, directory plugins and versioned GitHub marketplace have separate delivery steps.

## Upgrade a project

1. Review the project’s current files. Use `npx @santi020k/way@0.4.0 doctor` after publication
   or run `node dist/installer/way.mjs doctor` from a packaged checkout with an appropriate path.
2. Preview with `npx @santi020k/way@0.4.0 upgrade --dry-run`. Legacy installations have no checksum
   history. Matching copies can be adopted. Compare conflicts with the packaged source and preserve edits.
3. Run the same command without `--dry-run` to apply reviewed changes. Inspect the diff and commit
   the managed files and `.way/manifest.json` together. Check the project using its own commands.
4. For new projects use `init library`, `init website`, `init service` or `init native` instead.
   Preview the proposed files with `--dry-run`. Starter files remain project-owned.
   The bundled Quality policy is maintained in Quality and upgraded independently.

For pre-0.3 installations, first follow the [0.2 migration](release-v0.3.0.md#migrate-from-02).
The retired local MCP process is separate from the public read-only Worker used by the Codex
directory plugin. Keep private data out of public queries.

## Validate and deliver

- Run `pnpm verify` on the release candidate with the frozen lockfile and Chromium installed.
  Inspect the three versioned archives, `dist/SHA256SUMS` and marketplace tree.
  Exercise the extracted installer against temporary projects. Keep snapshots and local reports private.
- Review the project guide, sample report and upgrade instructions on desktop and phone in both themes.
  Confirm that the local Worker supports the three tools using the [MCP checks](../packages/mcp/README.md).
- With approval, push the release branch and open a PR. Review the exact head, checks and feedback.
  Merging into main requires approval for the resulting website deployment. Confirm the deployed
  revision, public pages and MCP tools in the smoke test.
- After separate GitHub and npm approval, dispatch Release from that main revision with recovery
  off. Verify `v0.4.0`, `marketplace-v0.4.0`, the release assets, npm integrity, provenance and latest tag.
  Test both marketplace commands in temporary profiles. The directory packages follow their own
  [submission steps](../packages/mcp/README.md#directory-releases) with separate approval.
- For a failed publication, rerun the original workflow on the same revision only after resolving
  the cause. Never move a tag or replace an archive. The historical 0.3.0 recovery option does
  not apply. For a faulty site, obtain approval to restore the last verified deployment and
  reconcile it with a reviewed change. Correct published package issues in a new version.
