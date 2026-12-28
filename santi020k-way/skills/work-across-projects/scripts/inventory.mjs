import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(process.argv.slice(2).find(arg => arg !== '--stack') ?? '.')
const report = []
const ports = new Map()
const read = file => existsSync(file) ? readFileSync(file, 'utf8') : ''

const recordPorts = (config, project, problems) => {
  try {
    for (const { port } of JSON.parse(config).configurations) {
      if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('Invalid port')
      else if (ports.has(port)) problems.push(`Port ${port} also in ${ports.get(port)}`)
      else ports.set(port, project)
    }
  } catch {
    problems.push('Invalid launch profile')
  }
}

for (const dir of readdirSync(root, { withFileTypes: true })) {
  const cwd = path.join(root, dir.name)
  const file = name => path.join(cwd, name)

  if (!dir.isDirectory() || dir.name.startsWith('.') || !existsSync(file('.git'))) continue

  const run = (exe, ...args) => {
    const result = spawnSync(exe, args, { cwd, encoding: 'utf8', timeout: 60000, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } })

    return result.status === 0 ? result.stdout.trim() : null
  }

  const checkout = run('git', 'branch', '--show-current')
  const release = run('git', 'task', 'release')
  const tip = release && run('git', 'rev-parse', '--short', release)
  const status = run('git', 'task', 'audit') === null ? 'review' : 'clean'
  const problems = []
  const profile = name => tip ? run('git', 'show', `${tip}:${name}`) ?? '' : read(file(name))
  const config = profile('.agents/launch.json') || profile('.claude/launch.json')

  if (tip) {
    const templates = run('git', 'ls-tree', '-r', '--name-only', tip, '.github') ?? ''

    if (!/^\.github\/pull_request_template(?:\.md|\/.+\.md)$/imu.test(templates))
      problems.push('Review pull request template')
  } else problems.push('Check release selection')

  const agents = profile('AGENTS.md')
  const claude = profile('CLAUDE.md')

  if (!agents || Buffer.byteLength(agents) > 32768) problems.push('Review AGENTS.md')

  if (claude && claude !== agents && !/^@AGENTS\.md$/mu.test(claude)) problems.push('Missing Claude import')

  if (config) recordPorts(config, dir.name, problems)
  else if (profile('package.json')) problems.push('Review launch configuration')

  const checkStack = () => run('quality', 'stack', 'check') === null ? 'review' : 'pass'
  let stack = 'unchecked'

  if (process.argv.includes('--stack') && profile('quality.yml'))
    stack = tip && checkout === release ? checkStack() : 'skipped'

  report.push({ project: dir.name, checkout, release, tip, status, stack, problems })
}

console.log(JSON.stringify(report, null, 2))

if (report.some(item => item.problems.length || item.status !== 'clean' || item.stack === 'review')) process.exitCode = 1
