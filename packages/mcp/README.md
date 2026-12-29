# Way MCP

The public endpoint at https://way.santi020k.com/mcp serves the same 13 documents as the Way handbook. Each request gets a fresh stateless MCP server. The catalog and search index are bundled with the Worker. The server has no repository connection, database, or write tools.

Use public topic words only. Do not send source code, paths, credentials, or personal details.

| Tool                | Example                                   | Result                                      |
| ------------------- | ----------------------------------------- | ------------------------------------------- |
| search_standards    | `{"query":"lint warnings","limit":3}`     | Ranked matches with excerpts, IDs and links |
| read_standard       | `{"id":"quality","offset":0,"limit":500}` | Standard text and the next character offset |
| repository_guidance | `{"task":"release","kind":"library"}`     | Suggested practices from relevant standards |

Repository kinds include library, website, service, native and other. Compare the guidance with the project's local rules.

## Ranking and guidance

Search weighs titles, tags, summaries and content. Words that appear in fewer standards count more. Results that cover more of the query rank higher, and adjacent query words count as a phrase. A search for `keyboard navigation` ranks the passage with that phrase above pages that mention only `keyboard`. Each excerpt shows the passage that contains the most query words, preferring exact phrases, and starts at a sentence or list item.

Guidance ranks standards by the task first. The repository kind can refine that ranking, but it can never count for more than the task itself. Practices come from list items and short paragraphs. Long paragraphs are split into sentences. Each standard leads with the practice that best matches the task and keeps one place for a practice specific to the repository kind. A practice already shown under a higher-ranked standard is not repeated. If nothing matches, the guidance returns the shared working agreements.

## Verify locally

From the workspace root, run `pnpm build`, then `pnpm --filter @santi020k/way-mcp test`. Run `pnpm exec wrangler dev --local --config apps/website/wrangler.jsonc` to test the complete Worker and static routes. The endpoint accepts Streamable HTTP POST requests. Requests above 32 KiB are rejected. The rate limiter allows 120 requests per minute per client IP at each Cloudflare location.

After each deployment, `scripts/smoke-website.mjs` checks the public endpoint through `scripts/lib/mcp-smoke.mjs`. It sends `initialize`, lists the tools and calls all three with generic public topics. It also confirms that an email-shaped query is rejected. The check validates results, not just status codes: the exact tool set, read-only annotations, input schemas, ranking and URLs, excerpts, page bounds, non-repeating guidance and the `no-store` cache header. Each request has a 15-second timeout, and the whole check has a 60-second limit. `scripts/lib/mcp-smoke.test.mjs` runs the same check offline against the bundled Worker and against fixtures that simulate broken deployments.

## Directory releases

The website deployment builds the catalog and deploys the Worker from main. Check the public tools before submitting the ZIP. To package the Codex directory edition from a checked commit, run `git archive --format=zip -o /tmp/way-codex.zip HEAD:packages/codex-directory`. The optional WAY_OPENAI_CHALLENGE binding serves OpenAI's domain verification text only at its dedicated verification path.

Claude follows `packages/claude-directory` on main. Validate with a temporary Claude profile and confirm the new revision appears in the directory dashboard. The two directory editions have independent versions. The installer and the full GitHub marketplace keep their existing release process.
