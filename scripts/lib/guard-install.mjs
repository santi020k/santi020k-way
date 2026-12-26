import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const updateGuards = (home, root, remove) => {
  const script = join(root, 'hooks/live-command.mjs')
  const command = 'node \'' + script.replaceAll('\'', '\'\\\'\'') + '\''
  const entry = { matcher: 'Bash|PowerShell|exec_command', hooks: [{ type: 'command', command }] }

  for (const name of ['.claude/settings.json', '.codex/hooks.json']) {
    const file = join(home, name)

    if (!existsSync(file) && remove) continue

    if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink())
      throw new Error(`Refusing to replace linked ${name}`)

    const original = existsSync(file) ? readFileSync(file, 'utf8') : '{}'
    const settings = JSON.parse(original)
    const current = settings.hooks?.PreToolUse ?? []
    const others = current.filter(item => JSON.stringify(item) !== JSON.stringify(entry))

    if (remove && current.length === others.length) continue

    settings.hooks ??= {}

    settings.hooks.PreToolUse = remove ? others : [...others, entry]

    const updated = JSON.stringify(settings, null, 2) + '\n'

    if (updated !== original) {
      mkdirSync(dirname(file), { recursive: true })

      writeFileSync(file, updated, { mode: 0o600 })
    }
  }
}
