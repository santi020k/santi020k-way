---
name: work-across-projects
description: Coordinate one change across multiple repositories, inventory project status or check a stack rollout across a workspace.
---

# Work across projects

Enumerate direct Git roots once, resolving symlinks. Exclude task directories, archived copies and generated artifacts. Read each selected project's AGENTS.md, release, check and local status. Run `node <skill-folder>/scripts/inventory.mjs <workspace>` for a read-only inventory.

Compare `checkout` in the primary folder with the selected `release`. The inventory reads instructions, pull request templates and launch profiles from the release tip. When no tip resolves, it flags the selection and uses local files for guidance. The audit always describes local work. The optional `--stack` flag runs `quality stack check` in the primary folder where configured and skips it when a different branch is checked out.

For standards adoption, Way 0.4 adds a separate local configuration check. From a private reports folder, use `way doctor --workspace <workspace> --save first.json`. After changes, compare the same folders with `way doctor --workspace <workspace> --compare first.json --save next.json --dashboard health.html`. Keep reports local. Verify recurring findings against the owning repository before recommending edits.

Split by repository and dependency order. Pilot one representative consumer, check it, then repeat in small batches. Avoid competing builds on shared ports, caches or simulators. Use separate agents only when authorized. Skip overlapping edits, preserve each named task and do not change unrelated branches.

Use the release workflow in each repository. Verify the selected release contains the checked revision. Report one row per repository with the tip, check result and any remaining work. Count actual Git roots and separate untested projects from failures.
