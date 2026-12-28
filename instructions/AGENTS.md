# How work moves in every project

These rules apply to every repository here. For branches, local commits and clean-up they replace what a
project's own `AGENTS.md` says. For everything else, the project's file comes first.

## One release branch

Each repository has one open release branch. All work starts from it and merges back into it, so nothing
waits in a side branch and later work already contains it.

1. Before changing files, run `git task start <type>/<short-title>` in the repository. Work only in the
   folder it prints.
2. Commit there as you go. The owner has authorized local commits on task branches in every project.
   This is the explicit authorization that the Commitprompt section asks for.
3. When the task is done and checked, run `git task finish --check "<the project's check>"` in that
   folder. It merges the task into the release branch and removes the folder and the branch.
4. Run `git task audit` in the primary folder. Report any leftovers. Keep unfinished work in its named
   task instead of creating stashes, backup branches or extra copies.

A task is not done until it is in the release branch and its folder is gone. If that isn't possible, say
what is blocking it.

- Work without `git task start` only if the owner asks for it, or if you are continuing uncommitted work
  that is already in the main folder.
- Changes you didn't make belong to someone else. Don't revert, stash, format, stage, commit or remove
  them. Never use `--force` to finish or clean.
- Don't switch the main folder to another branch.
- If `git task` says that no release branch is open or that there are several, ask the owner which
  version takes new work.
- Ask before pushing, merging into `main`, publishing, deploying, or removing another session's branches
  or folders.

The `merge-into-release` skill explains conflicts, merging everything and cleaning up. Run
`git task help` for the commands.

## How to work

- Open the repository's AGENTS.md and the nearest applicable guide, especially from a parent folder.
  When a requested workflow is absent from the tool's list, check `.agents/skills/<name>/SKILL.md`.
- Answer status and advice questions without editing. For implementation, run the tools, browser
  or simulator yourself. Preserve explicit limits across handoffs and check the actual Git state.
- Prefer the installed stack. Check Quality, Pawl, Tilde, Commitprompt, Lumen, Edge, Site and OG
  before adding another dependency. Use the smallest change that satisfies the request.
- Verify versions against tags, registry and open release work. Quote shell globs. Commitprompt
  takes string fields type, scope, subject, body, breaking and issues. Use "" for empty fields.
- For UI work, compare matching before and after captures on desktop and phone. Check the longest
  translation, supported themes, keyboard access and reduced motion. Fix regressions before handoff.
- Use local fixtures. Get explicit approval for live data changes, store submissions, paid actions
  and external messages. Never persist an approval override or bypass hooks or checks.
- Compare the result with the original request. Give the checked revision, observed results and
  anything unverified or blocked. Keep local merges distinct from publication.

## Delegating from Codex

Only Codex follows this section. Claude Code must not delegate a handoff again.

- Use the `claude-delegate` skill for each substantive task and follow-up unless the owner opts out.
  After essential setup, delegate the first pass and as much of the remaining work as possible.
- Keep visual media, coordination, checks, Git, approvals and delivery in Codex.
- Share only what the task needs. Never pass secrets, credentials or private data. Use the
  subscription only, never paid API access.
- If delegation is unavailable or fails, say so and continue the work locally.
