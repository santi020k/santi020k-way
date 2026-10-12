#!/usr/bin/env node

import { access, readFile, readdir } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const ignoredDirectories = new Set([
  '.git',
  '.next',
  '.turbo',
  'build',
  'dist',
  'fixtures',
  'node_modules',
])

const pathExists = async (filePath) => {
  try {
    await access(filePath)
    return true
  }
  catch {
    return false
  }
}

const collectPackageFiles = async (directory, packageFiles = []) => {
  const entries = await readdir(directory, { withFileTypes: true })

  for (const entry of entries) {
    if (ignoredDirectories.has(entry.name)) continue

    const entryPath = resolve(directory, entry.name)
    if (entry.isDirectory()) {
      await collectPackageFiles(entryPath, packageFiles)
    }
    else if (entry.name === 'package.json') {
      packageFiles.push(entryPath)
    }
  }

  return packageFiles
}

// Tokenize direct shell commands without executing them. Quoted separators stay in words.
const shellCommands = (command) => {
  const commands = [[]]
  const pattern = /(#[^\n]*)|((?:[^\s;&|()"'\\]|\\[\s\S]|"(?:\\[\s\S]|[^"\\])*"|'[^']*')+)|([;&|()\n]+)/gu

  for (const match of command.matchAll(pattern)) {
    if (match[1]) continue
    if (match[3]) {
      commands.push([])
      continue
    }

    const word = match[2]?.replace(/\\([\s\S])|"((?:\\[\s\S]|[^"\\])*)"|'([^']*)'/gu,
      (_match, escaped, doubleQuoted, singleQuoted) => {
        if (escaped !== undefined) return escaped === '\n' ? '' : escaped
        if (singleQuoted !== undefined) return singleQuoted
        return doubleQuoted.replace(/\\(["\\$`\n])/gu, (_escape, character) => character === '\n' ? '' : character)
      })

    if (word) commands.at(-1).push(word)
  }

  return commands
}

const invocationIssues = (words) => {
  if (words[0] === 'echo' || words[0] === 'printf') return []

  const executable = words.findIndex(word => /^(?:.*[/\\])?eslint(?:\.cmd|\.js)?$/u.test(word))
  if (executable === -1) return []

  let budget
  let quiet = false

  for (let index = executable + 1; index < words.length; index++) {
    const argument = words[index]
    if (argument === '--') break
    if (argument === '--quiet' || argument === '--quiet=true') quiet = true
    if (argument === '--max-warnings') budget = words[++index]
    else if (argument.startsWith('--max-warnings=')) budget = argument.slice('--max-warnings='.length)
  }

  const issues = []
  if (quiet) issues.push('uses --quiet')
  if (budget !== '0') issues.push('missing --max-warnings=0')
  return issues
}

const commandIssues = (command) => typeof command === 'string'
  ? [...new Set(shellCommands(command).flatMap(invocationIssues))]
  : []

const lintStagedCommands = (lintStaged = {}) =>
  Object.entries(lintStaged).flatMap(([pattern, value]) =>
    (Array.isArray(value) ? value : [value]).map(command => ({
      location: `lint-staged ${pattern}`,
      command,
    })),
  )

export const auditRepository = async (repositoryDirectory) => {
  const root = resolve(repositoryDirectory)
  if (!(await pathExists(root))) throw new Error(`Repository does not exist: ${root}`)

  const packageFiles = await collectPackageFiles(root)
  const findings = []

  for (const packageFile of packageFiles) {
    const packageJson = JSON.parse(await readFile(packageFile, 'utf8'))
    const scriptCommands = Object.entries(packageJson.scripts ?? {})
      .map(([scriptName, command]) => ({ location: `script ${scriptName}`, command }))
    const commands = [...scriptCommands, ...lintStagedCommands(packageJson['lint-staged'])]

    for (const { location, command } of commands) {
      for (const issue of commandIssues(command)) {
        findings.push({
          file: relative(root, packageFile) || 'package.json',
          location,
          issue,
          command,
        })
      }
    }
  }

  return findings
}

const isDirectRun = import.meta.url === pathToFileURL(process.argv[1] ?? '').href
if (isDirectRun) {
  const repositoryDirectory = resolve(process.argv[2] ?? '.')
  const findings = await auditRepository(repositoryDirectory)

  if (findings.length === 0) {
    console.log('ESLint command audit passed: zero-warning budgets are explicit.')
  }
  else {
    for (const finding of findings) {
      console.error(
        `${finding.file} (${finding.location}): ${finding.issue}\n  ${finding.command}`,
      )
    }
    process.exitCode = 1
  }
}
