#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { isSkillPath, manifestFile, skillOf, validateManifest } from './manifest.mjs'
import { starterFiles, starters } from './starters.mjs'

const here = fileURLToPath(new URL('./', import.meta.url))
const source = join(here, 'skills')
const skills = readdirSync(source, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort()
const skillName = /^[a-z0-9][a-z0-9-]*$/u
const hosts = { codex: { root: '.agents', template: 'AGENTS.md' }, claude: { root: '.claude', template: 'CLAUDE.md' } }
const hostNames = host => (host === 'both' ? ['codex', 'claude'] : [host])
const isHost = value => ['codex', 'claude', 'both'].includes(value)

const usage = [
  'Usage:',
  '  way [codex|claude|both] [skill ...]                 Add skills and starter instructions',
  '  way list                                            List packaged skills',
  '  way upgrade [codex|claude|both] [skill ...] [--dry-run]',
  '  way init <library|website|service|native> [--dry-run] [--print <file>]',
  '  way doctor [--workspace DIR] [--compare FILE] [--save FILE] [--dashboard FILE] [--json] [--check]'
].join('\n')

const report = message => process.stdout.write(`${message}\n`)
const warn = message => process.stderr.write(`${message}\n`)
const sha256 = data => createHash('sha256').update(data).digest('hex')
const parentOf = path => path.split('/').slice(0, -1).join('/')
const prefixes = path => path.split('/').map((_, index, parts) => parts.slice(0, index + 1).join('/'))
const byPath = ([left], [right]) => (left < right ? -1 : 1)

const readVersion = () => {
  try {
    return JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')).version ?? 'unknown'
  } catch {
    return 'unknown'
  }
}

const version = readVersion()

// Classifies a project path without following a symlink anywhere along it.
const inspect = path => {
  for (const current of prefixes(path)) {
    const stat = lstatSync(current, { throwIfNoEntry: false })
    const last = current === path

    if (!stat) return { state: 'missing' }
    if (stat.isSymbolicLink()) return { state: 'unsafe', reason: `${current} is a symlink` }
    if (!last && !stat.isDirectory()) return { state: 'unsafe', reason: `${current} is not a directory` }
    if (last && stat.isDirectory()) return { state: 'directory' }
    if (last && !stat.isFile()) return { state: 'unsafe', reason: `${current} is not a regular file` }
  }

  return { state: 'file', hash: sha256(readFileSync(path)) }
}

// Never follow project symlinks into another checkout or the user's home.
const ensureDirectory = path => {
  for (const current of prefixes(path)) {
    const existing = lstatSync(current, { throwIfNoEntry: false })

    if (!existing) mkdirSync(current)
    else if (!existing.isDirectory()) throw new Error(`Expected a directory: ${current}`)
  }
}

// New files are created exclusively; replacements go through a sibling temporary file and a rename.
const writeFile = (path, data, replace) => {
  const directory = parentOf(path)

  if (directory) ensureDirectory(directory)

  if (!replace) {
    writeFileSync(path, data, { flag: 'wx' })

    return
  }

  const staged = `${path}.way-${randomUUID()}.tmp`

  writeFileSync(staged, data, { flag: 'wx' })

  try {
    renameSync(staged, path)
  } catch (error) {
    rmSync(staged, { force: true })
    throw error
  }
}

const listFiles = (directory, prefix = '') => readdirSync(prefix ? join(directory, prefix) : directory, { withFileTypes: true })
  .flatMap(entry => {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name

    if (entry.isDirectory()) return listFiles(directory, path)
    if (entry.isFile()) return [path]
    throw new Error(`Unexpected packaged entry: ${path}`)
  })
  .sort()

const packaged = new Map()

const packagedFiles = skill => {
  if (!packaged.has(skill)) {
    const directory = join(source, skill)

    packaged.set(skill, new Map(listFiles(directory).map(path => [path, readFileSync(join(directory, path))])))
  }

  return packaged.get(skill)
}

// A whole skill is staged next to its target and renamed into place, so a failure leaves no partial folder.
const addSkill = (target, files) => {
  ensureDirectory(parentOf(target))

  const staged = `${target}.way-${randomUUID()}.tmp`

  try {
    for (const [path, data] of files) writeFile(`${staged}/${path}`, data, false)

    if (lstatSync(target, { throwIfNoEntry: false })) throw new Error(`${target} appeared during installation`)

    renameSync(staged, target)
  } catch (error) {
    rmSync(staged, { recursive: true, force: true })
    throw error
  }
}

const readManifest = () => {
  const state = inspect(manifestFile)

  if (state.state === 'missing') return
  if (state.state !== 'file') throw new Error(`Refusing to read ${manifestFile}: ${state.reason ?? 'not a file'}`)

  let data

  try {
    data = JSON.parse(readFileSync(manifestFile, 'utf8'))
  } catch {
    throw new Error(`${manifestFile} is not valid JSON. Restore it from version control.`)
  }

  const files = validateManifest(data)

  return {
    starter: typeof data.starter === 'string' ? data.starter : undefined,
    files: new Map(files)
  }
}

const saveManifest = (files, starter) => {
  const sorted = [...files].sort(byPath)
  const tracked = { codex: [], claude: [] }

  for (const [path, entry] of sorted) {
    if (entry.kind !== 'skill') continue

    const { host, skill } = skillOf(path)

    if (!tracked[host].includes(skill)) tracked[host].push(skill)
  }

  const data = {
    schema: 1,
    package: '@santi020k/way',
    version,
    ...(starter ? { starter } : {}),
    skills: tracked,
    files: Object.fromEntries(sorted.map(([path, entry]) => [path, { sha256: entry.sha256, kind: entry.kind }]))
  }

  writeFile(manifestFile, `${JSON.stringify(data, null, 2)}\n`, inspect(manifestFile).state === 'file')
}

const checkSkillsDirectory = host => {
  const directory = `${hosts[host].root}/skills`
  const state = inspect(directory)

  if (state.state === 'unsafe' || state.state === 'file') throw new Error(`Expected a directory: ${state.reason ?? directory}`)

  return state.state === 'directory'
}

// Copies skill folders and files that do not exist yet. Existing paths are never touched.
const install = ({ hostList, names, extras, dryRun = false, starter }) => {
  const manifest = readManifest()
  const files = manifest?.files ?? new Map()
  const prefix = dryRun ? 'Would add' : 'Added'
  const replacing = dryRun ? 'Would replace unmodified' : 'Replaced unmodified'
  let changed = false

  if (starter && manifest?.starter && starter !== manifest.starter)
    throw new Error(`A ${manifest.starter} starter already owns this setup. Use --print to compare starter files.`)

  for (const host of hostList) checkSkillsDirectory(host)

  for (const host of hostList) {
    if (!dryRun) ensureDirectory(`${hosts[host].root}/skills`)

    for (const skill of names) {
      const target = `${hosts[host].root}/skills/${skill}`

      if (lstatSync(target, { throwIfNoEntry: false })) {
        report(`Skipped existing ${target}`)

        continue
      }

      if (!dryRun) {
        const content = packagedFiles(skill)

        addSkill(target, content)

        for (const [path, data] of content) files.set(`${target}/${path}`, { sha256: sha256(data), kind: 'skill' })

        changed = true
      }

      report(`${prefix} ${target}`)
    }
  }

  const kept = []

  for (const { path, data, kind } of extras) {
    const current = inspect(path)
    const entry = files.get(path)
    // A starter may replace the generic template only while it is exactly what Way wrote.
    const replace = kind === 'starter' && entry?.kind === 'template' && current.state === 'file' && current.hash === entry.sha256

    if (current.state !== 'missing' && !replace) {
      report(current.state === 'unsafe' ? `Skipped ${path}: ${current.reason}` : `Skipped existing ${path}`)
      kept.push(path)

      continue
    }

    if (!dryRun) {
      writeFile(path, data, replace)
      files.set(path, { sha256: sha256(data), kind })
      changed = true
    }

    report(`${replace ? replacing : prefix} ${path}`)
  }

  if (changed) saveManifest(files, starter ?? manifest?.starter)

  return kept
}

const conflict = (unit, message) => unit.conflicts.push(message)

const planFile = (unit, path, data, kind, tracked) => {
  const hash = sha256(data)
  const current = inspect(path)

  if (current.state === 'unsafe') conflict(unit, current.reason)
  else if (current.state === 'directory') conflict(unit, `${path} is a directory`)
  else if (current.state === 'missing') unit.actions.push({ type: 'add', path, data, hash, kind })
  else if (current.hash === hash) {
    if (tracked?.sha256 !== hash || tracked.kind !== kind) unit.actions.push({ type: 'track', path, hash, expected: hash, kind })
  } else if (!tracked) conflict(unit, `${path} is untracked and differs from Way ${version}`)
  else if (tracked.sha256 === current.hash) {unit.actions.push({ type: 'update', path, data, hash, expected: current.hash, kind })}
  else {conflict(unit, `${path} was modified after Way installed it`)}
}

const planRemoval = (unit, path, entry) => {
  const current = inspect(path)

  if (current.state === 'missing') unit.actions.push({ type: 'forget', path })
  else if (current.state === 'file' && current.hash === entry.sha256) unit.actions.push({ type: 'remove', path, expected: current.hash })
  else conflict(unit, `${current.reason ?? `${path} was modified after Way installed it`}; Way ${version} no longer ships it`)
}

const planSkill = (host, skill, files) => {
  const target = `${hosts[host].root}/skills/${skill}`
  const unit = { label: target, host, skill, actions: [], conflicts: [], notes: [], legacy: false }
  const owned = [...files].filter(([path]) => path.startsWith(`${target}/`))
  const state = inspect(target)

  if (state.state === 'unsafe' || state.state === 'file') {
    conflict(unit, state.reason ?? `${target} is not a directory`)

    return unit
  }

  if (state.state === 'missing') {
    unit.notes.push(owned.length
      ? `Missing ${target}. Reinstall it with \`way ${host} ${skill}\`.`
      : `Not installed: ${target}. Add it with \`way ${host} ${skill}\`.`)
    unit.actions.push(...owned.map(([path]) => ({ type: 'forget', path })))

    return unit
  }

  if (!skills.includes(skill)) {
    for (const [path, entry] of owned) planRemoval(unit, path, entry)

    unit.notes.push(`Obsolete ${target}: Way ${version} no longer ships it.`)

    return unit
  }

  const content = packagedFiles(skill)

  unit.legacy = !owned.length

  for (const [path, data] of content) planFile(unit, `${target}/${path}`, data, 'skill', files.get(`${target}/${path}`))

  if (unit.legacy && unit.actions.some(action => action.type === 'add'))
    conflict(unit, `${target} is incomplete and has no recorded checksums`)

  for (const [path, entry] of owned) if (!content.has(path.slice(target.length + 1))) planRemoval(unit, path, entry)

  return unit
}

const planTemplate = (host, files) => {
  const path = hosts[host].template
  const entry = files.get(path)

  if (entry?.kind !== 'template') return

  const unit = { label: path, host, actions: [], conflicts: [], notes: [], legacy: false }
  if (!lstatSync(join(here, path), { throwIfNoEntry: false })?.isFile()) {
    unit.actions.push({ type: 'forget', path })
    unit.notes.push(`Kept ${path}. The current package no longer ships this template.`)

    return unit
  }

  const data = readFileSync(join(here, path))
  const current = inspect(path)

  if (current.state === 'missing') {
    unit.actions.push({ type: 'forget', path })
    unit.notes.push(`${path} was removed; Way no longer manages it.`)
  } else if (current.state === 'file' && current.hash !== entry.sha256 && current.hash !== sha256(data)) {
    unit.actions.push({ type: 'forget', path })
    unit.notes.push(`Kept your customized ${path}; Way no longer manages it.`)
  } else planFile(unit, path, data, 'template', entry)

  return unit
}

const prune = (directory, stop) => {
  let current = directory

  while (current.length >= stop.length && inspect(current).state === 'directory' && !readdirSync(current).length) {
    rmdirSync(current)
    current = parentOf(current)
  }
}

// Every write rechecks the path first, so a file edited after planning is never replaced.
const apply = (unit, files) => {
  for (const action of unit.actions) {
    if (action.type === 'forget') {
      files.delete(action.path)

      continue
    }

    const current = inspect(action.path)
    const unchanged = action.expected === undefined ? current.state === 'missing' : current.hash === action.expected

    if (!unchanged) throw new Error(`${action.path} changed during the upgrade; nothing else in ${unit.label} was written after it`)

    if (action.type === 'remove') {
      unlinkSync(action.path)
      files.delete(action.path)
      prune(parentOf(action.path), unit.label)
    } else {
      if (action.type !== 'track') writeFile(action.path, action.data, action.type === 'update')

      files.set(action.path, { sha256: action.hash, kind: action.kind })
    }
  }
}

const verbs = {
  add: ['Added', 'Would add'],
  update: ['Updated', 'Would update'],
  remove: ['Removed obsolete', 'Would remove obsolete'],
  track: ['Tracked unchanged', 'Would track unchanged']
}

const advise = unit => {
  if (!unit.skill) return `Kept ${unit.label}. Restore it or remove its entry from ${manifestFile}.`

  if (!skills.includes(unit.skill)) return `Kept ${unit.label}. Review your local changes before retiring this skill.`

  const reinstall = `save your edits, remove ${unit.label} and run \`way ${unit.host} ${unit.skill}\``

  return unit.legacy ? `Kept ${unit.label}, installed without a manifest. To upgrade it, ${reinstall}.` : `Kept ${unit.label} unchanged. Restore the files above, or ${reinstall}.`
}

const parseSelection = args => {
  const [first, ...more] = args
  const explicit = isHost(first)

  return { host: explicit ? first : 'both', explicit, selection: explicit ? more : args }
}

const upgrade = args => {
  const dryRun = args.includes('--dry-run')
  const { host, explicit, selection } = parseSelection(args.filter(arg => arg !== '--dry-run'))
  const manifest = readManifest()
  const files = manifest?.files ?? new Map()
  const trackedSkills = new Set([...files.keys()].filter(isSkillPath).map(path => skillOf(path).skill))

  if (selection.some(name => !skillName.test(name) || (!skills.includes(name) && !trackedSkills.has(name)))) {
    warn(usage)
    process.exitCode = 1

    return
  }

  const units = []
  const available = []

  for (const name of hostNames(host)) {
    const { root } = hosts[name]
    const owned = new Set([...files.keys()].filter(isSkillPath).map(skillOf).filter(entry => entry.host === name).map(entry => entry.skill))
    const present = checkSkillsDirectory(name)
      ? readdirSync(`${root}/skills`).filter(entry => skills.includes(entry) || owned.has(entry))
      : []
    const installed = new Set([...owned, ...present])
    const chosen = selection.length ? [...new Set(selection)] : [...installed].sort()

    if (!chosen.length) {
      if (explicit && host !== 'both') report(`No Way skills found in ${root}/skills. Install them with \`way ${name}\`.`)

      continue
    }

    units.push(...chosen.map(skill => planSkill(name, skill, files)))

    const template = selection.length ? undefined : planTemplate(name, files)

    if (template) units.push(template)

    const missing = skills.filter(skill => !installed.has(skill))

    if (!selection.length && missing.length)
      available.push(`Available but not installed in ${root}/skills: ${missing.join(', ')}. Add one with \`way ${name} <skill>\`.`)
  }

  if (!units.length) {
    report('No Way installation found here. Install it with `way`.')

    return
  }

  if (!manifest) report(`No ${manifestFile} found, so this is a legacy install. Files identical to Way ${version} will be tracked; others are kept.`)

  let changes = 0
  let failed = false
  let applied = false

  try {
    for (const unit of units) {
      if (unit.conflicts.length) {
        failed = true

        for (const message of unit.conflicts) warn(`Conflict: ${message}`)

        warn(advise(unit))

        continue
      }
      if (!dryRun && unit.actions.length) {
        applied = true

        try {
          apply(unit, files)
        } catch (error) {
          failed = true
          warn(`Conflict: ${error instanceof Error ? error.message : String(error)}`)
          warn(advise(unit))

          continue
        }
      }

      for (const action of unit.actions) {
        if (action.type === 'forget') continue

        changes += 1
        report(`${verbs[action.type][dryRun ? 1 : 0]} ${action.path}`)
      }

      for (const note of unit.notes) report(note)
    }
  } finally {
    if (applied) saveManifest(files, manifest?.starter)
  }

  for (const line of available) report(line)

  if (manifest?.starter) report('Starter files belong to your project. Use init --print to compare the current templates.')
  if (!changes && !failed) report(`Way ${version} skills are up to date.`)
  if (dryRun) report('Dry run: no files changed.')
  if (failed) process.exitCode = 1
}

const init = args => {
  const dryRun = args.includes('--dry-run')
  const printIndex = args.indexOf('--print')
  const printed = printIndex === -1 ? undefined : args[printIndex + 1]
  const rest = args.filter((arg, index) => arg !== '--dry-run' && (printIndex === -1 || (index !== printIndex && index !== printIndex + 1)))
  const [type, ...extra] = rest

  if (!Object.hasOwn(starters, type ?? '') || extra.length || (printIndex !== -1 && !printed)) {
    warn(usage)
    process.exitCode = 1

    return
  }

  const { names, files } = starterFiles(type, skills)

  if (printed !== undefined) {
    if (Object.hasOwn(files, printed)) {process.stdout.write(files[printed])} else {
      warn(`Unknown starter file ${printed}. Choose one of: ${Object.keys(files).join(', ')}`)
      process.exitCode = 1
    }

    return
  }

  const kept = install({
    hostList: ['codex', 'claude'],
    names,
    extras: Object.entries(files).map(([path, data]) => ({ path, data, kind: 'starter' })),
    dryRun,
    starter: type
  })

  const steps = [
    'Review AGENTS.md and CLAUDE.md, adjust the commands to this project, then commit them with .way/manifest.json and the skill folders.',
    ...['AGENTS.md', 'CLAUDE.md'].filter(path => kept.includes(path))
      .map(path => `Your ${path} was kept. Print the starter with \`npx @santi020k/way init ${type} --print ${path}\` and merge what applies.`),
    'Adopt Quality: `pnpm add -D @santi020k/quality`, then compare `pnpm exec quality config show` with `pnpm exec quality check --dry-run`.',
    ...(kept.includes('quality.yml')
      ? ['Your quality.yml was kept. Preview `pnpm exec quality config simplify --extends @santi020k/way@1 --compact` and review it against the original before applying.']
      : []),
    starters[type].next,
    'Keep skills current with `npx @santi020k/way upgrade --dry-run`, then `npx @santi020k/way upgrade`.'
  ]

  report(`\nNext steps for this ${type}:`)
  steps.forEach((step, index) => report(`${index + 1}. ${step}`))
  if (dryRun) report('Dry run: no files changed.')
}

const doctor = async args => {
  let loaded

  // Loaded on demand so install, upgrade and init never depend on the doctor module.
  try {
    loaded = await import('./doctor.mjs')
  } catch (error) {
    if (error?.code === 'ERR_MODULE_NOT_FOUND') throw new Error('way doctor is not available in this package.', { cause: error })
    throw error
  }

  const { runDoctor } = loaded

  await runDoctor(args)
}

const [command = 'both', ...rest] = process.argv.slice(2)

try {
  if (command === 'list') report(skills.join('\n'))
  else if (['--help', '-h', 'help'].includes(command)) report(usage)
  else if (command === 'upgrade') upgrade(rest)
  else if (command === 'init') init(rest)
  else if (command === 'doctor') await doctor(process.argv.slice(3))
  else if (!isHost(command) || rest.some(name => !skills.includes(name))) {
    warn(usage)
    process.exitCode = 1
  } else {
    install({
      hostList: hostNames(command),
      names: rest.length ? rest : skills,
      extras: rest.length ? [] : hostNames(command).map(host => {
        const path = hosts[host].template

        return { path, data: readFileSync(join(here, path)), kind: 'template' }
      })
    })
  }
} catch (error) {
  warn(`way: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
