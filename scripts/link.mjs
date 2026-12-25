// Connects this checkout to the agents on this computer, so every tool reads the same rules.
// Run it again after moving the checkout. `--remove` undoes it. It never replaces a file it did not create.

import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, readlinkSync, rmSync, symlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const home = homedir()
const remove = process.argv.includes('--remove')
const instructions = path.join(root, 'instructions/AGENTS.md')
const skill = path.join(root, 'skills/merge-into-release')
const alias = `!node "${path.join(skill, 'scripts/git-task.mjs')}"`

// Claude, Codex, Zed and Antigravity. Codex and Zed share ~/.agents/skills.
const links = [
  ['.claude/CLAUDE.md', instructions],
  ['.codex/AGENTS.md', instructions],
  ['.config/zed/AGENTS.md', instructions],
  ['.gemini/config/AGENTS.md', instructions],
  ['.claude/skills/merge-into-release', skill],
  ['.agents/skills/merge-into-release', skill],
  ['.gemini/config/skills/merge-into-release', skill]
]

const linkTarget = file => {
  try {
    return lstatSync(file).isSymbolicLink() ? readlinkSync(file) : ''
  } catch {
    return undefined
  }
}

let refused = 0

for (const [name, target] of links) {
  const file = path.join(home, name)
  const current = linkTarget(file)
  // A link to the same file in an older checkout is ours too.
  const ours = Boolean(current?.endsWith(path.relative(root, target)))

  if (current !== undefined && !ours) {
    refused += 1

    console.error(`Skipped ~/${name}: something else is already there.`)
  } else if (remove) {
    if (ours) rmSync(file)

    console.log(`Removed ~/${name}`)
  } else {
    if (ours) rmSync(file)

    mkdirSync(path.dirname(file), { recursive: true })

    symlinkSync(target, file)

    console.log(`Linked ~/${name}`)
  }
}

const git = args => {
  try {
    return execFileSync('git', ['config', '--global', ...args], { encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

const existing = git(['--get', 'alias.task'])

if (existing && !existing.includes('git-task.mjs')) {
  refused += 1

  console.error('Skipped the git task command: you already have another alias with that name.')
} else if (remove) {
  if (existing) git(['--unset', 'alias.task'])

  console.log('Removed git task')
} else {
  git(['alias.task', alias])

  console.log('Added git task')
}

process.exitCode = refused > 0 ? 1 : 0
