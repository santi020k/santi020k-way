# Plugin distribution for v1

## Development packages

Build with `pnpm install --frozen-lockfile` and `pnpm build`. The generated outputs are:

| Directory under `packages/plugin/dist/` | Purpose                                               |
| --------------------------------------- | ----------------------------------------------------- |
| `codex/`                                | Offline Codex marketplace with bundled stdio runtime  |
| `claude/`                               | Offline Claude marketplace with bundled stdio runtime |
| `marketplace/`                          | Combined Git marketplace discovered by both hosts     |
| `codex-remote/`                         | Codex submission candidate using hosted MCP           |
| `claude-remote/`                        | Claude submission candidate using hosted MCP          |

Local marketplaces require Node >=22.22.3. Remote editions need the deployed HTTPS service and
are not ready for public use before v1 deployment. Choose one edition per host to avoid duplicate
MCP registrations. Installation does not apply the separate `way setup` global instruction changes.

Test the combined marketplace from a temporary physical agent profile, never your live home:

```sh
# With CODEX_HOME and CLAUDE_CONFIG_DIR pointing to separate empty test directories:
codex plugin marketplace add ./packages/plugin/dist/marketplace
codex plugin add santi020k-way@santi020k-way
claude plugin validate --strict ./packages/plugin/dist/marketplace
claude plugin validate --strict ./packages/plugin/dist/claude-remote/santi020k-way
claude plugin marketplace add ./packages/plugin/dist/marketplace
claude plugin install santi020k-way@santi020k-way --scope user
```

## Git marketplace after publication

These commands become usable when the v1 release workflow creates the generated distribution branch:

```sh
codex plugin marketplace add santi020k/santi020k-way --ref plugin-marketplace
codex plugin add santi020k-way@santi020k-way
claude plugin marketplace add santi020k/santi020k-way#plugin-marketplace
claude plugin install santi020k-way@santi020k-way --scope user
```

The `plugin-marketplace` branch contains generated regular files only. Both marketplace catalogs
point to their host's offline plugin. `version.json` records the immutable source release commit.
GitHub Actions publishes it after verifying that release; an older release cannot overwrite a newer
marketplace. A matching-version retry verifies the entire generated tree before succeeding.
Keep update preferences under user control; the publisher does not edit agent settings.

## Hosted MCP and directory submission

`https://way.santi020k.com/mcp` is the intended public endpoint. It exposes `catalog_info`,
`search_standards`, and `get_standard`. No authentication is needed for this public catalog.
Way does not scan repositories or log request payloads. Hosting network processing is subject to
Cloudflare's policies. Do not include private material in search queries.

To test the actual runtime locally after `pnpm build`:

```sh
pnpm exec wrangler dev --local --config apps/website/wrangler.jsonc --ip 127.0.0.1 --port 4337
```

Use an MCP SDK client at `http://127.0.0.1:4337/mcp`; GET is intentionally not a health check and
returns 405. The full gate checks the Worker bundle without uploading it. The production workflow
checks the SDK connection, catalog provenance, public routes, and exact deployed revision.

Directory listing is a separate manual boundary. Before submitting, complete the remaining
[v1 release gates](release-v1.0.0.md), including ZIP packaging, legal/support metadata, icons,
positive and negative test cases, publisher identity verification, and a demo recording. Do not
claim approval or listing until the host confirms it. Submission requirements are maintained in
[OpenAI's packaging guide](https://developers.openai.com/plugins/build/plugins),
[OpenAI's submission guide](https://developers.openai.com/plugins/deploy/submission), and
[Claude's publishing guide](https://code.claude.com/docs/en/plugins/publish).
