import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(process.argv[2] ?? '.')
const report = []
const ports = new Map()
const read = file => existsSync(file) ? readFileSync(file, 'utf8') : ''

for (const dir of readdirSync(root, { withFileTypes: true })) {
  const cwd = path.join(root, dir.name)
  const file = name => path.join(cwd, name)

  if (!dir.isDirectory() || dir.name.startsWith('.') || !existsSync(file('.git'))) continue

  const run = (exe, ...args) => {
    const result = spawnSync(exe, args, { cwd, encoding: 'utf8', timeout: 60000, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } })

    return result.status === 0 ? result.stdout.trim() : null
  }

  const release = run('git', 'task', 'release')
  const tip = release && run('git', 'rev-parse', '--short', release)
  const status = run('git', 'task', 'audit') === null ? 'review' : 'clean'
  const problems = []
  const config = read(file('.agents/launch.json')) || read(file('.claude/launch.json'))

  if (!release) problems.push('Check release selection')

  const agents = read(file('AGENTS.md'))
  const claude = read(file('CLAUDE.md'))

  if (!agents || Buffer.byteLength(agents) > 32768) problems.push('Review AGENTS.md')

  if (claude && claude !== agents && !/^@AGENTS\.md$/mu.test(claude)) problems.push('Missing Claude import')

  if (config) {
    try {
      for (const profile of JSON.parse(config).configurations) {
        const { port } = profile

        if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('Invalid port')
        else if (ports.has(port)) problems.push(`Port ${port} also in ${ports.get(port)}`)
        else ports.set(port, dir.name)
      }
    } catch {
      problems.push('Invalid launch profile')
    }
  } else if (existsSync(file('package.json'))) problems.push('Review launch configuration')

  let stack = 'unchecked'

  if (process.argv.includes('--stack') && existsSync(file('quality.yml')))
    stack = run('quality', 'stack', 'check') === null ? 'review' : 'pass'

  report.push({ project: dir.name, release, tip, status, stack, problems })
}

console.log(JSON.stringify(report, null, 2))

if (report.some(item => item.problems.length || item.status !== 'clean' || item.stack === 'review')) process.exitCode = 1
