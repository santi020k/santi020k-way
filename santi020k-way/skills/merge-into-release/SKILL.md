---
name: merge-into-release
description: Start, merge and clean up work through one release branch per repository. Use before changing files in any repository, when a task is done, and when asked to merge all branches or worktrees, merge everything into the release, check who is working on what, avoid conflicts, or clean old branches and worktrees.
---

# Merge into the release

Every repository has one open release branch. A task starts from it, gets its own folder, and goes back
into it as soon as it is done. Then its folder and branch disappear. The owner decides when the release
branch reaches `main`.

`git task` does the Git steps. It never pushes, never rewrites commits and never forces a removal. If
the alias is missing, run `node <this skill>/scripts/git-task.mjs` with the same arguments.

## A task

1. **Start** in the repository: `git task start fix/short-title`. It prints the new folder and the other
   open tasks. Work only in that folder, and install its dependencies there first.
2. **Commit** on the task branch as you go. Small commits, only this task's files.
3. **Finish** in that folder: `git task finish --check "<the project's check>"`. It merges the latest
   release into the task, runs the check on the result, moves the release branch forward, and removes
   the folder and the branch.
4. **Report** what landed and in which release branch. Nothing was pushed.

Finish each task when it is done, not at the end of the day. Short tasks are what keeps conflicts small.

| Exit code | Meaning                                   | Next step                                                        |
| --------- | ----------------------------------------- | ---------------------------------------------------------------- |
| 1         | Refused. Nothing landed                   | Read the message and fix that cause. Don't work around it        |
| 2         | Conflicts, waiting in the task folder     | Keep what both sides wanted, commit, run the check, finish again |
| 3         | Other work landed first and was merged in | Run the project's check in the task folder, then finish again    |

- **Uncommitted files in the main folder** block a merge only if it changes the same files. They belong
  to someone else: leave them, say which files are waiting, and keep the task open.
- **"Kept the folder"** means a program still uses it. Stop what you started, then run the command it
  prints.
- **"Kept its ignored files"** means the folder is gone, but it had files that Git ignores and that exist
  nowhere else, such as `.env` or exports. They are in the `.kept` folder it prints. Delete that folder only
  if you made those files and the project can generate them again. Otherwise tell the owner.
- **A folder that the app made for this session** stays until the session ends. That is expected.
- **Only `AGENTS.md` changed, with a Turborepo block:** Turborepo adds it when an agent runs it. Restore the
  file and add `"agentGuidance": false` to `turbo.json` as part of the task.

## Merge everything

For requests such as "merge all branches and worktrees":

1. Run `git task status`. It lists each task, its uncommitted files, who is using it and the files that
   more than one task changes.
2. Leave alone any task that is in use or has uncommitted files you didn't write. Name them in the report.
3. Finish the others one at a time, oldest first: `git task finish <branch> --check "<check>"`.
4. Run `git task clean` and show the list. Use `--apply` after the owner agrees, or if they already
   asked for the clean-up.
5. Report what landed, what was removed, and what is still open and why.

Never merge a branch named `backup/…`: it would delete the project's files.

## Clean up

Run `git task audit` in the primary checkout after finishing. It reports extra branches and worktrees,
loose edits, hidden index entries, stashes, backup and snapshot refs, and files left in this project's
task directory. It exits 1 when something needs review. It does not delete anything or scan other
locations for archives. A finding can belong to a concurrent task. Leave that work alone.

Keep work in the task folder and commit it there. Avoid parking unfinished work in stashes, backup
branches, patches or sibling copies. If a check blocks a merge, report the named task and failing
check so the next session can resume it. Verify the release contains the work before cleanup.

- Your own finished task: `git task finish` removes it. No question needed.
- Work from other sessions: `git task clean` lists what is fully merged, unused and older than a day.
  Removing it with `--apply` needs the owner's yes, once for each request.
- Stashes, unmerged branches and copies on GitHub are never touched. Deleting those always needs a yes.
- A removed branch can come back: `.git/task-removed.log` has its name and last commit, for
  `git branch <name> <commit>`.

## The release branch

- `git task release` shows it. If a repository has several open ones, the owner chooses once with
  `git task release <name>`. Use `git task start <branch> --into <name>` for work on another version.
- After a release, open the next one with `git task release release/vX.Y.Z`. Check the tags and the
  registry for the version first. The command refuses while another release is still waiting.
- Use a version in the name. `release/next` on GitHub belongs to Quality's release command, which
  force-pushes it.
