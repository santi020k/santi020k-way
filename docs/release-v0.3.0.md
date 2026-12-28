# Way v0.3.0

Way now shares plain Markdown, local workflows and two portable agent plugins. The website uses Lumen 7.1 and the Dots preset. Search across the handbook with Cmd or Ctrl + K. Browse skills, trace a Git task, explore the ecosystem and read the changelog.

## Migrate from 0.2

The old setup CLI and MCP server are retired. The new installer only copies project files. See [project installation](../README.md#install-way-in-a-project). Before updating, review your existing setup and keep a private copy of any instructions you customized. Remove the Way MCP entry and only the managed Way block created by the old installer. Preserve unrelated settings. The old installer and its rollback commands are absent from this release.

From a persistent checkout, install with `pnpm install --frozen-lockfile`, run `pnpm build` and review the links described in the [README](../README.md). Run `pnpm run link` to connect instructions, skills and `git task`. Unrelated files are skipped. Disconnect with `pnpm run link --remove`. Live-operation guards are optional. Plugin-only users can choose the Codex or Claude archive instead.

The [shared Quality preset](implementation.md#shared-quality-policy) is versioned separately. Adopting it in another repository is a separate decision.

## Check and ship

1. Review the generated changelog and verify the catalog, website and both plugins identify as 0.3.0. Run `pnpm verify` and inspect all three archives and checksums in `dist/`. Review the website locally at <http://127.0.0.1:4328/> with both themes, mobile navigation, keyboard search and reduced motion.
2. After approval, push the release branch, open a PR into main, and check the exact head revision, required checks and review feedback. Obtain deployment approval before merging. A push to main automatically runs Deploy website after validation.
3. The protected production environment needs the Cloudflare account ID and the Infisical OIDC variables declared in [Deploy website](../.github/workflows/deploy-website.yml). Infisical supplies the Cloudflare deployment token. The static Worker owns way.santi020k.com and needs no database migration. Check the smoke test and match /version.json to the merged SHA.
4. With publication approval, dispatch [Release](../.github/workflows/release.yml) on that same main revision. Confirm the v0.3.0 and marketplace-v0.3.0 tags, both plugins, installer and SHA256SUMS on GitHub. Test the pinned native commands and GitHub installer from the README in temporary profiles.
5. Verify control of the npm scope and check `npm view @santi020k/way`. Inspect `npm publish --dry-run --access public ./dist/santi020k-way-0.3.0.tgz` against the verified release tarball. Only with separate npm approval, publish that same tarball with `npm publish --access public ./dist/santi020k-way-0.3.0.tgz`. Confirm the registry version, integrity and a clean project install with `npx @santi020k/way@0.3.0`. Never publish the private catalog directory.

## Recovery

If validation fails, correct the source and validate again before delivery. For a broken deployment, obtain approval to restore the last healthy Cloudflare deployment, check its revision and routes, then reconcile main through a reviewed revert or fix. Plugin users can select the previous release. Never replace an existing tag or archive. Use a new patch version for published corrections.
