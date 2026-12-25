# Keep machine configuration local

- Status: accepted
- Scope: Agent setup in The santi020k Way
- Owner: Santiago Molina
- Date: 2026-10-12, revised 2026-12-25
- Supersedes: none

## Decision

Link the shared instructions and skills from this checkout into each agent's home folder. Never replace a file, link, or Git alias that the link script did not create, and undo only its own links.

Runtime permission settings, model preferences, trust decisions, integrations, credentials, and histories are outside the script's write scope.

## Consequences

Every tool reads the same file, and an edit reaches them all at once. Git holds the history, so going back is a normal revert. The checkout must stay in place; run the script again after moving it.

The first version copied a managed block into each agent's file, with approval hashes, backups, and rollback receipts. It was removed on 2026-12-25, because links leave no copies to update or restore.
