#!/usr/bin/env node
import { copyFileSync, cpSync, lstatSync, mkdirSync, readdirSync, constants } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const report = message => process.stdout.write(`${message}\n`)
const source = fileURLToPath(new URL('./skills/', import.meta.url))
const skills = readdirSync(source).sort()
const [host = 'both', ...selection] = process.argv.slice(2)
const usage = 'Usage: way [codex|claude|both] [skill ...] or way list'

const install = (parent, template) => {
  // Never follow project symlinks into another checkout or the user's home.
  for (const directory of [parent, join(parent, 'skills')]) {
    const existing = lstatSync(directory, { throwIfNoEntry: false })

    if (!existing) mkdirSync(directory)
    else if (!existing.isDirectory()) throw new Error(`Expected a directory: ${directory}`)
  }

  for (const skill of selection.length ? selection : skills) {
    const target = join(parent, 'skills', skill)

    if (lstatSync(target, { throwIfNoEntry: false })) {
      report(`Skipped existing ${target}`)

      continue
    }

    cpSync(join(source, skill), target, { recursive: true, force: false, errorOnExist: true })
    report(`Added ${target}`)
  }

  if (selection.length) return

  if (lstatSync(template, { throwIfNoEntry: false })) {
    report(`Skipped existing ${template}`)

    return
  }

  copyFileSync(new URL(template, import.meta.url), template, constants.COPYFILE_EXCL)
  report(`Added ${template}`)
}

if (host === 'list') report(skills.join('\n'))
else if (host === '--help') report(usage)
else if (!['codex', 'claude', 'both'].includes(host) || selection.some(name => !skills.includes(name))) {
  process.stderr.write(`${usage}\n`)
  process.exitCode = 1
} else {
  if (host !== 'claude') install('.agents', 'AGENTS.md')
  if (host !== 'codex') install('.claude', 'CLAUDE.md')
}
