# Way MCP

The public endpoint at https://way.santi020k.com/mcp serves the same 13 documents as the Way handbook. Each request gets a fresh stateless MCP server. The catalog and search index are bundled with the Worker. The server has no repository connection, database, or write tools.

Use public topic words only. Do not send source code, paths, credentials, or personal details.

| Tool                | Example                                   | Result                                      |
| ------------------- | ----------------------------------------- | ------------------------------------------- |
| search_standards    | `{"query":"lint warnings","limit":3}`     | Ranked matches with excerpts, IDs and links |
| read_standard       | `{"id":"quality","offset":0,"limit":500}` | Standard text and the next character offset |
| repository_guidance | `{"task":"release","kind":"library"}`     | Suggested practices from relevant standards |

Repository kinds include library, website, service, native and other. Compare the guidance with the project's local rules.

## Verify locally

From the workspace root, run `pnpm build`, then `pnpm --filter @santi020k/way-mcp test`. Run `pnpm exec wrangler dev --local --config apps/website/wrangler.jsonc` to test the complete Worker and static routes. The endpoint accepts Streamable HTTP POST requests. Requests above 32 KiB are rejected. The rate limiter allows 120 requests per minute per client IP at each Cloudflare location.

## Directory releases

The website deployment builds the catalog and deploys the Worker from main. Check the public tools before submitting the ZIP. To package the Codex directory edition from a checked commit, run `git archive --format=zip -o /tmp/way-codex.zip HEAD:packages/codex-directory`. The optional WAY_OPENAI_CHALLENGE binding serves OpenAI's domain verification text only at its dedicated verification path.

Claude follows `packages/claude-directory` on main. Validate with a temporary Claude profile and confirm the new revision appears in the directory dashboard. The two directory editions have independent versions. The installer and the full GitHub marketplace keep their existing release process.
