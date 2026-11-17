# Way v1.0.0 release plan

## Goal and integration

Start from the released v0.2.0 main commit, `a8ddcebbb964a4fb976a8b045db9fa45636fd90b`.
Integrate completed work locally into `release/v1.0.0`. The selected distribution is full
Codex and Claude marketplaces plus a public hosted MCP submission, approved on October 12, 2026.
This branch is a development candidate; it does not make v1 or its remote endpoint publicly available.

## First implementation milestone

- Reuse the three existing read-only catalog tools over bounded, stateless Streamable HTTP.
- Route `/mcp` through the existing website Cloudflare Worker, preserving static asset routing.
- Keep the bundled stdio plugins available for offline use.
- Generate a separate remote plugin with public HTTPS configuration and portable skills.
- Generate a combined Codex/Claude marketplace and publish its owned branch through the release workflow.
- Verify the HTTP contract with the actual SDK client, the Worker bundle, and release gates.
- Package both remote plugins as versioned ZIP candidates, preserving offline archives and verifying
  all published archive contents against the checked source revision.

## Local submission readiness

The generated editions now share validated listing metadata, bundled icons, and public support,
privacy, and terms pages. Remote manifests include five positive and three negative review cases;
SDK regression coverage verifies their catalog responses and read-only boundary. The policies and
listing URLs are local candidate output until the v1 website is deployed. Native-host prompt
acceptance, the recording, account verification, and directory review remain separate gates.
See [plugin submission evidence](./plugin-submission.md) for the walkthrough and source ownership.

## Remaining v1 release gates

- Exercise the automated Git marketplace publication from an authorized merged release and verify native installation from GitHub.
- Exercise ZIP publication and recovery checks from an authorized merged release; local ZIP packaging
  and corruption tests do not establish hosted release or portal acceptance.
- Verify the generated listing and policy URLs against the deployed public service.
- Validate the deployed HTTPS endpoint and both native host installation flows.
- Record the directory demo, verify the publisher identity, and submit through the host portals.
  Directory acceptance is controlled by OpenAI and Anthropic; a working marketplace is separate evidence.
- Review and freeze the CLI, catalog exports, setup receipt format, and MCP tool contracts before 1.0.
- Apply the major Changeset, complete independent review, and publish through a release PR and GitHub Actions.

No new credentials, databases, telemetry, or provider are introduced. The hosted service reads only
its built catalog; it does not inspect a caller's repository or global agent configuration. Clients
must avoid sending private code or secrets in search queries. Cloudflare processes network requests
under its hosting policies. Runtime input is bounded and is not logged by Way.

## Deployment and recovery

The existing protected production workflow will deploy the Worker and website together from merged
main. Before publication, verify the HTTP catalog version and hash against the released artifacts
and the deployed revision. A failed deployment must be diagnosed and retried through GitHub Actions.
Recover through a reviewed main revert and the deployment workflow; never move a published tag.
Existing offline plugin releases remain usable if the remote endpoint is unavailable.

## Quality v2 pipeline adoption

This release also pins Quality 2.0.0, requires version 2 for local hooks, records conservative
shadow impact plans and persists toolchain-isolated task caches across check, deployment and
release jobs. The full validation and publication requirements above remain mandatory.
See [implementation and cache boundaries](implementation.md#quality-v2-and-repeated-builds).
