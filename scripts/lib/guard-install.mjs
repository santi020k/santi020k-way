import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const guardEntry = root => {
  const script = join(root, 'hooks/live-command.mjs')
  const command = `node '${script.replaceAll('\'', '\'\\\'\'')}'`

  return { matcher: 'Bash|PowerShell|exec_command', hooks: [{ type: 'command', command }] }
}

// `previousRoots` lists checkouts this script linked before, so their exact hook is replaced after a move.
export const updateGuards = (home, root, remove, previousRoots = []) => {
  const entry = guardEntry(root)
  const known = new Set([root, ...previousRoots].map(base => JSON.stringify(guardEntry(base))))

  for (const name of ['.claude/settings.json', '.codex/hooks.json']) {
    const file = join(home, name)

    if (!existsSync(file) && remove) continue

    if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink())
      throw new Error(`Refusing to replace linked ${name}`)

    const original = existsSync(file) ? readFileSync(file, 'utf8') : '{}'
    const settings = JSON.parse(original)
    const current = settings.hooks?.PreToolUse ?? []
    const others = current.filter(item => !known.has(JSON.stringify(item)))

    if (remove && current.length === others.length) continue

    settings.hooks ??= {}

    settings.hooks.PreToolUse = remove ? others : [...others, entry]

    const updated = `${JSON.stringify(settings, null, 2)}\n`

    if (updated !== original) {
      mkdirSync(dirname(file), { recursive: true })

      writeFileSync(file, updated, { mode: 0o600 })
    }
  }
}
