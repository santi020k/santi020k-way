# Way v0.3.0

Way now shares plain Markdown, local workflows and two portable agent plugins. The website uses Lumen 7.1 and the Dots preset. Search across the handbook with Cmd or Ctrl + K. Browse skills, trace a Git task, explore the ecosystem and read the changelog.

## Migrate from 0.2

The old setup CLI and MCP server are retired. The new installer only copies project files. See [project installation](../README.md#install-way-in-a-project). Before updating, review your existing setup and keep a private copy of any instructions you customized. Remove the Way MCP entry and only the managed Way block created by the old installer. Preserve unrelated settings. The old installer and its rollback commands are absent from this release.

From a persistent checkout, install with `pnpm install --frozen-lockfile`, run `pnpm build` and review the links described in the [README](../README.md). Run `pnpm run link` to connect instructions, skills and `git task`. Unrelated files are skipped. Disconnect with `pnpm run link --remove`. Live-operation guards are optional. Plugin-only users can choose the Codex or Claude archive instead.

The [shared Quality preset](implementation.md#shared-quality-policy) is versioned separately. Adopting it in another repository is a separate decision.

## Set up npm before the first release

The Release workflow publishes the installer automatically after both GitHub tags succeed. Obtain approval for GitHub **and** npm publication before dispatching it. No push to a branch starts this workflow.

1. Use `npm whoami --registry=https://registry.npmjs.org` and verify that the account controls the `@santi020k` scope. A public 404 or successful dry run does not establish permission. For an existing package, review its owners, publishing access and version history first.
2. If the package has no settings page yet, bootstrap it with a real prerelease of the checked installer. This is a separate, public publication requiring approval. After `pnpm verify`, work in a temporary directory so the stable archive stays untouched.

   ```sh
   preview=$(mktemp -d)
   tar -xzf dist/santi020k-way-0.3.0.tgz -C "$preview"
   cd "$preview/package"
   npm version 0.3.0-rc.0 --no-git-tag-version --ignore-scripts
   npm publish --dry-run --access public --tag next --ignore-scripts
   ```

   Review the preview. Only with prerelease approval, run `npm publish --access public --tag next --ignore-scripts --registry=https://registry.npmjs.org` in that temporary package. Leave 0.3.0 for Actions. Never publish the workspace catalog.

3. In npm package settings, add a [GitHub Actions trusted publisher](https://docs.npmjs.com/trusted-publishers/) for owner `santi020k`, repository `santi020k-way`, workflow filename `release.yml` and environment `release`. Allow direct publishing. The job needs no stored npm token or separate dist-tag management rights. Configure it shortly before launch since npm requires the first successful publish within two days.
4. Check that GitHub restricts the `release` environment to `main`. Use a GitHub-hosted runner and npm 11.5.1 or later. The npm job downloads the checked GitHub tarball, verifies its SHA-256, publishes with provenance and checks the registry SHA-512 integrity.

## Prepare plugin submissions

Run `pnpm build` and `pnpm package:release` with tar, zip and unzip installed. Inspect the two ZIPs in `dist/submissions/` or download the workflow’s `plugin-submissions-<attempt>` artifact and extract its outer wrapper. Each ZIP starts at the plugin root and includes a README, icon, skills and local references. The GitHub release tarballs contain the marketplace wrappers.

Use temporary agent homes to test the pinned commands in the [README](../README.md#native-plugins). Check that way-review can read its bundled references. Run `claude plugin validate dist/marketplace/santi020k-way --profile directory` in a temporary Claude profile. The local validator does not perform the directory’s policy review.

Official directories require separate approval and submission. For [OpenAI](https://developers.openai.com/plugins/deploy/submission), use the Codex ZIP as a skills-only plugin under the verified publishing identity. For Claude Code, provide the versioned marketplace and the `santi020k-way` plugin folder. Keep the GitHub installation route available during review.

## Check and ship

1. Review the generated changelog and verify the catalog, website and both plugins identify as 0.3.0. Run `pnpm verify` and inspect all three archives and checksums in `dist/`. Review the website locally at <http://127.0.0.1:4328/> with both themes, mobile navigation, keyboard search and reduced motion.
2. After approval, push the release branch, open a PR into main, and check the exact head revision, required checks and review feedback. Obtain deployment approval before merging. A push to main automatically runs Deploy website after validation.
3. The protected production environment needs the Cloudflare account ID and the Infisical OIDC variables declared in [Deploy website](../.github/workflows/deploy-website.yml). Infisical supplies the Cloudflare deployment token. The static Worker owns way.santi020k.com and needs no database migration. Check the smoke test and match /version.json to the merged SHA.
4. With GitHub and npm publication approval, dispatch [Release](../.github/workflows/release.yml) on that same main revision. Confirm the v0.3.0 and marketplace-v0.3.0 tags, both plugins, installer and SHA256SUMS on GitHub. Test the pinned native commands and GitHub installer from the README in temporary profiles.
5. Confirm `npm view @santi020k/way@0.3.0 dist.integrity`, the latest tag and provenance. Test `npx @santi020k/way@0.3.0` in an empty project.

## Recovery

If npm fails after GitHub succeeds, fix the publisher settings or registry issue and rerun the failed job on the same revision. Matching package bytes are accepted on retry. A checksum mismatch stops publication. Investigate unexpected versions before issuing a patch.

If validation fails, correct the source and validate again before delivery. For a broken deployment, obtain approval to restore the last healthy Cloudflare deployment, check its revision and routes, then reconcile main through a reviewed revert or fix. Plugin users can select the previous release. Never replace an existing tag or archive. Use a new patch version for published corrections.
