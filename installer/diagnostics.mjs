// Read-only project diagnostics. Never runs commands, never follows links out of the project and
// never reports paths or file contents: findings name only well-known locations and bundled skills.
import { createHash } from 'node:crypto'
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, normalize, relative } from 'node:path'

import { validateManifest } from './manifest.mjs'

const maxBytes = 262_144
const maxFiles = 400
const hosts = [
  { id: 'codex', name: 'Codex', folder: '.agents', files: ['AGENTS.md'] },
  { id: 'claude', name: 'Claude Code', folder: '.claude', files: ['CLAUDE.md', '.claude/CLAUDE.md'] }
]

const check = (id, label, status, detail, action = '') => ({ id, label, status, detail, action })
const entry = path => lstatSync(path, { throwIfNoEntry: false })
const inside = (root, target) => {
  const path = relative(root, target)

  return !path.startsWith('..') && !isAbsolute(path)
}
// Resolves a path only when it and every linked parent stay inside the project.
const local = (root, path) => {
  try {
    const target = realpathSync(path)

    return inside(root, target) ? target : undefined
  } catch {
    return null
  }
}
const list = (root, path) => entry(path)?.isDirectory() && local(root, path) ? readdirSync(path, { withFileTypes: true }) : []
const names = items => items.length ? items.join(', ') : 'none'
const decode = value => {
  try {
    return decodeURI(value)
  } catch {
    return value
  }
}

// Reads a small text file. Links are followed only when they resolve inside the project.
const readText = (root, file) => {
  const path = join(root, file)

  if (!entry(path)) return { state: 'missing' }

  const target = local(root, path)
  const stat = target && statSync(target, { throwIfNoEntry: false })

  return !stat?.isFile() || stat.size > maxBytes ? { state: 'skipped' } : { state: 'ok', text: readFileSync(target, 'utf8').replaceAll('\r\n', '\n') }
}

const readJson = (root, file) => {
  const { text } = readText(root, file)

  try {
    return text === undefined ? undefined : JSON.parse(text)
  } catch {
    // A malformed package file has no trustworthy fields.
  }
}

// Hashes a skill tree without following links; links and oversized files are compared by marker.
const snapshot = directory => {
  const files = new Map()
  let text = ''
  const visit = folder => {
    for (const item of readdirSync(join(directory, folder), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (files.size >= maxFiles || item.name === '.DS_Store') continue

      const file = folder ? `${folder}/${item.name}` : item.name
      const path = join(directory, file)

      if (item.isDirectory()) visit(file)
      else if (!item.isFile()) files.set(file, 'link')
      else if (entry(path).size > maxBytes * 4) files.set(file, `large:${entry(path).size}`)
      else {
        const bytes = readFileSync(path)

        files.set(file, createHash('sha256').update(bytes).digest('hex'))

        if (file === 'SKILL.md') text = bytes.toString('utf8').replaceAll('\r\n', '\n')
      }
    }
  }

  visit('')

  return { files, text }
}

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const noManifest = state => ({ state, files: new Map(), skills: {} })

// Reads .way/manifest.json only from a physical folder and file. Links are never followed and
// manifest values are used for comparison only; findings never echo them.
const readManifest = root => {
  const folder = entry(join(root, '.way'))
  const path = join(root, '.way', 'manifest.json')
  const file = folder?.isDirectory() ? entry(path) : undefined

  if (!folder || (folder.isDirectory() && !file)) return noManifest('missing')
  if (!file?.isFile() || file.size > maxBytes) return noManifest('skipped')

  let data
  let files

  try {
    data = JSON.parse(readFileSync(path, 'utf8'))
    files = validateManifest(data)
  } catch {
    return noManifest('invalid')
  }

  const skills = isObject(data.skills) ? data.skills : {}

  return {
    state: 'ok',
    starter: data.starter,
    files: new Map(files.map(([key, value]) => [key, value.sha256])),
    skills: Object.fromEntries(hosts.map(host => [host.id, Array.isArray(skills[host.id]) ? skills[host.id].filter(name => typeof name === 'string') : []]))
  }
}

const versionOf = text => /^---\n([\s\S]*?)\n---/.exec(text)?.[1].match(/^\s*version:\s*["']?([\w.+-]+)/m)?.[1]

const missingLinks = ({ files, text }) => [...text.matchAll(/\]\((?![a-z]+:|#|\/)([^)\s#?]+)/gi)]
  .map(match => normalize(decode(match[1])).replaceAll('\\', '/'))
  .filter(file => !file.startsWith('..') && !files.has(file))

const same = (left, right) => left.size === right.size && [...left].every(([file, hash]) => right.get(file) === hash)

// `recorded` holds the manifest checksums for this skill; a match means Way wrote it unchanged.
const classify = (installed, bundled, recorded) => {
  const packaged = new Set(missingLinks(bundled))

  if (missingLinks(installed).some(file => !packaged.has(file))) return 'missing'
  if (same(installed.files, bundled.files)) return 'current'
  if (recorded.size) return same(installed.files, recorded) ? 'outdated' : 'modified'

  const version = versionOf(installed.text)
  const expected = versionOf(bundled.text)

  return (version || expected) && version !== expected ? 'unknown' : 'modified'
}

const bundledSkills = skillsDirectory => {
  const base = realpathSync(skillsDirectory)

  return new Map(list(base, base)
    .filter(item => item.isDirectory() && entry(join(base, item.name, 'SKILL.md'))?.isFile())
    .map(item => [item.name, snapshot(join(base, item.name))]))
}

const recordedFiles = (manifest, prefix) => new Map([...manifest.files]
  .filter(([path]) => path.startsWith(prefix))
  .map(([path, hash]) => [path.slice(prefix.length), hash]))

const inspectSkills = (root, host, bundled, manifest) => {
  const folder = join(root, host.folder)
  const skills = join(folder, 'skills')
  const linked = Boolean(entry(folder)?.isSymbolicLink() || entry(skills)?.isSymbolicLink() || (entry(skills) && !local(root, skills)))
  const groups = { current: [], missing: [], outdated: [], unknown: [], modified: [], linked: [] }

  if (!linked) {
    for (const item of list(root, skills)) {
      if (!bundled.has(item.name)) continue

      if (item.isDirectory()) {
        const recorded = recordedFiles(manifest, `${host.folder}/skills/${item.name}/`)

        groups[classify(snapshot(join(skills, item.name)), bundled.get(item.name), recorded)].push(item.name)
      } else {
        groups.linked.push(item.name)
      }
    }
  }

  const installed = Object.values(groups).flat().sort()
  // Only bundled names are reported, so arbitrary manifest entries are never echoed.
  const managed = linked ? [] : manifest.skills[host.id] ?? []
  const absent = [...new Set(managed)].filter(name => bundled.has(name) && !installed.includes(name)).sort()

  return { present: Boolean(entry(skills)) || linked || absent.length > 0, linked, groups, installed, absent }
}

const skillCheck = (host, state, total) => {
  const id = `${host.id}-skills`
  const label = `${host.name} skills`
  const { current, missing, outdated, unknown, modified, linked } = state.groups
  const { absent } = state

  if (state.linked) return check(id, label, 'skip', `${host.folder}/skills is a symbolic link and was not inspected.`, 'Inspect the linked skills from their own checkout.')
  if (!state.installed.length && !absent.length) return check(id, label, 'skip', `No bundled Way skills are installed in ${host.folder}/skills.`)

  const detail = [`${current.length} of ${total} bundled skills match this release`]
  const findings = [
    ['missing references', missing],
    ['managed but not installed', absent],
    ['out of date and unmodified', outdated],
    ['unrecognized version', unknown],
    ['differs from the bundled copy', modified]
  ].filter(([, items]) => items.length)

  for (const [name, items] of findings) detail.push(`${name}: ${names(items)}`)
  if (linked.length) detail.push(`linked and not inspected: ${names(linked)}`)
  if (!findings.length) return check(id, label, linked.length ? 'skip' : 'pass', `${detail.join('; ')}.`)

  const actions = ['Preview with npx @santi020k/way upgrade --dry-run first; it updates unmodified managed files and keeps local edits.']

  if (missing.length || absent.length) actions.push(`Reinstall missing skills with npx @santi020k/way ${host.id} <skill> and restore referenced files from the bundled copy.`)
  if (unknown.length || modified.length) actions.push('Keep intended local edits and merge the bundled changes by hand.')

  return check(id, label, 'review', `${detail.join('; ')}.`, actions.join(' '))
}

const manifestCheck = manifest => {
  const label = 'Way manifest'

  if (manifest.state === 'skipped') return check('manifest', label, 'skip', '.way/manifest.json is linked, not a regular file or too large, so it was not inspected.')
  if (manifest.state === 'invalid') return check('manifest', label, 'review', '.way/manifest.json is not a valid schema 1 Way manifest.', 'Restore the manifest from version control; Way commands stop while it is invalid.')

  return check('manifest', label, 'pass', '.way/manifest.json records the managed files.')
}

const instructionCheck = (root, host, state, bundled) => {
  const id = `${host.id}-instructions`
  const label = `${host.name} instructions`
  const found = host.files.map(file => ({ file, ...readText(root, file) })).find(file => file.state !== 'missing')

  if (!found) {
    if (!state.present) return check(id, label, 'skip', `${host.name} is not set up in this project.`)
    if (state.installed.length < bundled.size) return check(id, label, 'pass', `No ${host.files[0]}; selected skills were installed without instructions.`)

    const imports = host.id === 'claude' && readText(root, 'AGENTS.md').state !== 'missing'

    return check(id, label, 'review', `${host.name} skills are installed without ${host.files[0]}.`, imports
      ? 'Add CLAUDE.md with an @AGENTS.md line so Claude Code reads the shared instructions.'
      : `Add ${host.files[0]} describing how this project uses the installed skills.`)
  }

  if (found.state === 'skipped') return check(id, label, 'skip', `${found.file} links outside the project or is too large, so it was not inspected.`)
  if (!found.text.trim()) return check(id, label, 'review', `${found.file} is empty.`, 'Describe the project checks and conventions agents should follow.')

  const imported = host.id === 'claude' && /^@AGENTS\.md\s*$/m.test(found.text) ? readText(root, 'AGENTS.md').text ?? '' : ''
  const text = `${found.text}\n${imported}`
  const cited = [...bundled.keys()].filter(name => new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(text))
  const absent = state.linked ? [] : cited.filter(name => !state.installed.includes(name))

  if (absent.length) {
    return check(id, label, 'review', `${found.file} cites Way skills not installed for ${host.name}: ${names(absent)}.`, 'Install those skills for this host, confirm the native plugin provides them, or update the instructions.')
  }

  return check(id, label, 'pass', `${found.file} is present${cited.length ? ' and its cited Way skills are available' : ''}.`)
}

const hostCheck = states => {
  const active = hosts.filter(host => states[host.id].present || host.files.some(file => states.files.has(file)))

  if (!active.length) return check('hosts', 'Agent hosts', 'review', 'No agent instructions or Way skills were found.', 'Run the Way installer from the project root, optionally for a single host.')
  if (active.length === 1) return check('hosts', 'Agent hosts', 'pass', `Set up for ${active[0].name} only.`)

  const [codex, claude] = [states.codex.installed, states.claude.installed]
  const differ = codex.length && claude.length && codex.join() !== claude.join()

  return differ
    ? check('hosts', 'Agent hosts', 'review', 'Codex and Claude Code have different Way skills installed.', 'Confirm the difference is intentional or install the same skills for both hosts.')
    : check('hosts', 'Agent hosts', 'pass', 'Set up for Codex and Claude Code.')
}

const has = (root, file) => Boolean(entry(join(root, file)))
const hasAny = (root, files) => files.some(file => has(root, file))
const configs = (stem, extensions = ['mjs', 'js', 'cjs', 'ts', 'mts']) => extensions.map(extension => `${stem}.${extension}`)
const dependsOn = (pkg, deps) => deps.some(dep => pkg?.dependencies?.[dep] || pkg?.devDependencies?.[dep])

// Project markers in priority order: an app shell wins over a website, a website over a server.
const markers = {
  native: {
    files: ['Package.swift', 'src-tauri', 'pubspec.yaml', 'build.gradle', 'build.gradle.kts', 'ios', 'android'],
    deps: ['react-native', 'expo', 'electron', '@tauri-apps/api', '@capacitor/core']
  },
  website: {
    files: ['astro', 'next', 'nuxt', 'svelte', 'gatsby', 'remix'].flatMap(stem => configs(`${stem}.config`)),
    deps: ['astro', 'next', 'nuxt', '@sveltejs/kit', 'gatsby', '@remix-run/react']
  },
  service: {
    files: ['wrangler.toml', 'wrangler.json', 'wrangler.jsonc', 'Dockerfile', 'fly.toml', 'Procfile'],
    deps: ['hono', 'express', 'fastify', 'koa', '@nestjs/core']
  },
  library: { files: ['.changeset', 'pyproject.toml', 'Cargo.toml', 'go.mod'], deps: [] }
}

// A starter recorded by `way init` names the kind until project markers exist.
const detectKind = (root, pkg, top, starter) => {
  if (top.some(name => /\.(xcodeproj|xcworkspace)$/.test(name))) return 'native'

  const kind = Object.keys(markers).find(name => hasAny(root, markers[name].files) || dependsOn(pkg, markers[name].deps))

  return kind ?? starter ?? (pkg?.name && pkg.private !== true ? 'library' : 'other')
}

const commands = pkg => {
  const staged = Object.values(pkg?.['lint-staged'] ?? {}).flat()

  return [...Object.values(pkg?.scripts ?? {}), ...staged].filter(value => typeof value === 'string')
    .flatMap(script => script.split(/&&|\|\||;|\|/)).filter(part => /(?:^|[\s/])eslint(?=\s|$)/.test(part))
}

const lockfileCheck = (root, pkg) => {
  const label = 'Package manager lockfile'

  if (pkg === undefined) return check('package-manager', label, 'skip', 'No readable package.json.')
  if (hasAny(root, ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb'])) return check('package-manager', label, 'pass', 'A lockfile selects the package manager.')

  return check('package-manager', label, 'review', 'package.json has no lockfile.', 'Commit the lockfile produced by the project package manager.')
}

const qualityCheck = root => {
  const label = 'Quality preset'
  const quality = ['quality.yml', 'quality.yaml'].map(file => readText(root, file)).find(file => file.state !== 'missing')

  if (!quality) return check('quality-preset', label, 'review', 'No quality.yml was found.', 'Add quality.yml with version: 1 and extends: "@santi020k/way".')
  if (quality.state === 'skipped') return check('quality-preset', label, 'skip', 'quality.yml links outside the project or is too large, so it was not inspected.')

  const preset = quality.text.match(/^extends:[ \t]*(?:\n[ \t]*-[ \t]*)?["']?([^"'\s#]+)/m)?.[1]

  if (!preset) return check('quality-preset', label, 'review', 'quality.yml does not extend a preset.', 'Extend "@santi020k/way" or the team preset, then compare quality config show before and after.')
  if (/^(?:@santi020k\/way(?:@\d+)?|santi020k@\d+)$/.test(preset)) return check('quality-preset', label, 'pass', 'quality.yml extends the Way preset.')

  return check('quality-preset', label, 'pass', 'quality.yml extends a custom preset.')
}

const lintCheck = (pkg, top) => {
  const label = 'Zero-warning lint'
  const eslint = commands(pkg)
  const loose = eslint.filter(command => !/--max-warnings(?:=|\s+)0(?!\d)/.test(command) || /--quiet\b/.test(command))

  if (!eslint.length && !dependsOn(pkg, ['eslint']) && !top.some(name => /^eslint\.config\.[cm]?[jt]s$/.test(name))) return check('lint-warnings', label, 'skip', 'ESLint is not used.')
  if (loose.length) return check('lint-warnings', label, 'review', `${loose.length} ESLint command(s) in package.json allow warnings.`, 'Pass --max-warnings=0 to every ESLint command and remove --quiet.')
  if (eslint.length) return check('lint-warnings', label, 'pass', 'Every direct ESLint command fails on warnings.')
  if (Object.keys(pkg?.scripts ?? {}).some(name => name.startsWith('lint'))) return check('lint-warnings', label, 'pass', 'Lint delegates to another tool; it should run ESLint with --max-warnings=0.')

  return check('lint-warnings', label, 'review', 'ESLint is configured without a lint script.', 'Add a lint script that runs eslint --max-warnings=0.')
}

const typeCheck = (root, pkg) => {
  const label = 'Type checking'
  const scripts = Object.entries(pkg?.scripts ?? {})

  if (!has(root, 'tsconfig.json') || pkg === undefined) return check('typecheck', label, 'skip', 'No TypeScript package configuration.')
  if (scripts.some(([name, script]) => /^(typecheck|type-check|types|check:types)$/.test(name) || /\b(tsc|tsgo|vue-tsc|astro check)\b/.test(String(script)))) return check('typecheck', label, 'pass', 'A type-checking script was detected.')

  return check('typecheck', label, 'review', 'tsconfig.json has no type-check script.', 'Add a typecheck script and run it in CI.')
}

const toolingChecks = (root, pkg, top) => [lockfileCheck(root, pkg), qualityCheck(root), lintCheck(pkg, top), typeCheck(root, pkg)]

const releaseCheck = (root, kind, pkg, workflows) => {
  const named = pattern => workflows.some(name => pattern.test(name))
  const label = 'Release and deployment'

  if (kind === 'library') {
    return has(root, '.changeset') || named(/release|publish/i)
      ? check('release', label, 'pass', 'Package releases are versioned through Changesets or a release workflow.')
      : check('release', label, 'review', 'No Changesets directory or release workflow was found.', 'Version with Changesets and publish only from a reviewed release workflow.')
  }

  if (kind === 'website' || kind === 'service') {
    const target = hasAny(root, ['wrangler.toml', 'wrangler.json', 'wrangler.jsonc', 'vercel.json', 'netlify.toml', 'fly.toml', 'render.yaml', 'Dockerfile']) || named(/deploy/i)

    if (!target) return check('release', label, 'review', `No deployment target was found for this ${kind}.`, 'Record the deployment target in the repository and deploy from CI after the full check.')
    if (pkg && pkg.private !== true) return check('release', label, 'review', 'The deployed package is not marked private.', 'Set "private": true unless the package is also released to a registry.')

    return check('release', label, 'pass', 'Deployment is configured separately from package releases.')
  }

  if (kind === 'native') {
    return named(/release|tag|archive|testflight|notar/i)
      ? check('release', label, 'pass', 'A native release workflow name was detected. Verify its tag and signing checks.')
      : check('release', label, 'review', 'No native release workflow was found.', 'Use tagged releases with signed, verified artifacts, following the Way tagged native release checklist.')
  }

  return check('release', label, 'skip', 'No release or deployment convention applies to this project type.')
}

export const inspectProject = (directory, skillsDirectory) => {
  const root = realpathSync(directory)

  if (!statSync(root).isDirectory()) throw new Error('Project path must be a directory.')

  const bundled = bundledSkills(skillsDirectory)
  const top = readdirSync(root)
  const pkg = readJson(root, 'package.json')
  const manifest = readManifest(root)
  const kind = detectKind(root, pkg, top, manifest.starter)
  const workflows = list(root, join(root, '.github', 'workflows')).filter(item => item.isFile() && /\.ya?ml$/.test(item.name)).map(item => item.name)
  const states = Object.fromEntries(hosts.map(host => [host.id, inspectSkills(root, host, bundled, manifest)]))

  states.files = new Set(hosts.flatMap(host => host.files).filter(file => has(root, file)))

  return {
    kind,
    checks: [
      hostCheck(states),
      ...(manifest.state === 'missing' ? [] : [manifestCheck(manifest)]),
      ...hosts.flatMap(host => [instructionCheck(root, host, states[host.id], bundled), skillCheck(host, states[host.id], bundled.size)]),
      ...toolingChecks(root, pkg, top),
      workflows.length
        ? check('ci', 'Continuous integration', 'pass', 'GitHub Actions workflows are present.')
        : check('ci', 'Continuous integration', 'review', 'No GitHub Actions workflow was found.', 'Run the project check in CI on pull requests.'),
      releaseCheck(root, kind, pkg, workflows)
    ]
  }
}
