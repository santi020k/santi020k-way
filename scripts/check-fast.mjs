import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { cachedCheck, parallelChecks, pushKey } from './parallel-hooks.mjs'

const cwd = process.cwd()
const env = process.env
const pushing = env.QUALITY_HOOK === 'pre-push' && !env.CI
const checks = ['check:policy', 'check:incremental', 'check:spelling', 'format:check']

const check = script => {
  const args = ['run', script]
  const run = () => spawnSync(process.execPath, [env.npm_execpath, ...args], { stdio: ['ignore', 'inherit', 'inherit'] }).status ?? 1

  // Only the offline planner reads a closed set of tracked inputs and produces no build outputs.
  if (!pushing || script !== 'check:incremental') return run()

  const record = process.stdin.isTTY ? undefined : readFileSync(0, 'utf8')
  const runtime = () => [
    process.version, process.platform, process.arch, env.npm_config_user_agent, env.NODE_OPTIONS,
    execFileSync('quality', ['--version'], { encoding: 'utf8' }).trim()
  ]
  const identity = () => pushKey({
    cwd, env, args, record, runtime,
    independent: ['apps', 'packages', 'docs', 'tests']
  })

  return cachedCheck({
    directory: join(cwd, 'node_modules', '.cache', 'way-pre-push'),
    args, identity, maxAge: 10 * 60 * 1000
  }, run)
}

process.exitCode = await parallelChecks(checks, check, 1)
