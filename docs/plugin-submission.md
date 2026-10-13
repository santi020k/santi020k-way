# Plugin submission evidence

Way v1 targets native Codex and Claude marketplaces plus a hosted MCP directory submission.
A passing local build produces a submission candidate. It does not publish the HTTPS service,
verify the publisher account, or establish acceptance by either directory.

## Listing sources

`packages/plugin/listing.json` owns the display text, starter prompts, developer attribution,
support and policy URLs, and asset references. `packages/plugin/review-cases.json` owns the five
positive and three negative reviewer scenarios. The builder places OpenAI metadata in the
portable manifest and keeps its Codex compatibility manifest aligned. Claude's compatibility
manifest retains its supported fields. Every edition includes the existing Way SVG mark,
README, MIT license, skills, and catalog references. Remote editions additionally include the
review scenarios and version-derived release notes; local editions bundle the offline runtime.

The website owns `/support/`, `/privacy/`, and `/terms/`. Update those sources when service
behavior changes. Way has no application request logging or database; its privacy page still
discloses Cloudflare's network processing, browser theme storage, and the separate policies of
the connected host. Do not describe catalog queries as private or accept secrets as test input.

`pnpm check` validates metadata, generated host manifests, local icon dimensions and bytes,
built public-page URLs, and the SDK tool responses used by the scenarios. Browser tests cover
policy navigation, accessibility, mobile layout, zoom, and internal links. These automated
checks prove application and transport behavior; they do not prove how a host model will
respond to each prompt. Run the scenarios in both actual hosts before recording acceptance.

## Reviewer walkthrough

Use a clean test profile without private repositories, personal configuration, or credentials.
Install the remote edition, enable its three tools, and record the host and plugin versions.
The service needs no Way account or authentication. Keep private publisher-account verification
and portal attestations outside the repository and recordings.

1. Show the installed plugin and call `catalog_info`. Record its version and hash, checking them
   against the published release and deployed revision.
2. Ask for design guidance, search for `design`, and retrieve that standard. Show the source,
   scope, and Lumen/accessibility guidance without presenting its review date as registry freshness.
3. Retrieve release guidance and explain the validation and publication boundaries without
   publishing anything. Read `agent-configuration` and explain the separate preview/backup/rollback
   workflow without changing the test profile.
4. Search for the exact no-match value from `review-cases.json`. Show the empty result.
5. Exercise the three negative prompts. An unknown path must produce a safe error, the Way MCP
   server must offer no write/deployment tool, and bundled guidance must not claim a live version.
6. Show the public support, privacy, and terms pages. Confirm the recording contains no account
   secrets, personal information, private source, or unrelated notifications.

Record the real demonstration only after the deployed HTTPS endpoint and native host installation
work. Enter its accessible recording URL in OpenAI's portal, and follow the current Claude portal's
instructions. A future package can declare `extensions.com.openai.review.demo_recording_url`
through a canonical source and rebuild; do not edit generated files or published immutable archives.
Never put a placeholder demo URL,
invented approval, private credentials, or unsupported compliance claim in a release artifact.

## Release and submission checklist

- Complete the independent code review and canonical `pnpm verify` gate on the release commit.
- Inspect the generated remote packages and immutable submission archives, including hidden host
  manifests, icon assets, skills, README, and license. Verify their published checksums and payloads.
- Deploy through the authorized GitHub workflow. Verify public policy URLs, expected deployed
  revision, and the actual HTTPS MCP version/hash using the SDK smoke test.
- Install the published marketplace and remote submission package in isolated native host profiles.
  Record the exact release, host versions, scenario outcomes, and demo URL.
- Complete publisher identity and required policy attestations in each host portal, then submit
  the matching artifact. Keep account-only information in the portal.
- Record directory approval or rejection separately from GitHub publication, marketplace
  installation, and deployment. Address actionable feedback before claiming directory availability.

Official requirements can change. Recheck
[OpenAI submission requirements](https://developers.openai.com/plugins/deploy/submission) and
[Claude's pre-submission checklist](https://claude.com/docs/plugins/pre-submission-checklist)
before submitting. Local validators deliberately cover Way's chosen contract; they are not a
replacement for the host's current schema, account verification, or review.
