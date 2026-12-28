// Keep this check before any build, upload or migration in a live package script.
// The local override is scoped to this package and operation. Never persist it.
const env = process.env

const hosted =
  (env.GITHUB_ACTIONS === 'true' && Boolean(env.GITHUB_RUN_ID)) ||
  env.CF_PAGES === '1' ||
  env.WORKERS_CI === '1'

const target = process.argv[2]

if (!target || (!hosted && env.APPROVED_LIVE_ACTION !== target)) {
  const action = target || 'a configured target'

  process.stderr.write(
    `Stopped before a live operation. Use the release workflow or get explicit approval for this command.
For one approved invocation only, set APPROVED_LIVE_ACTION to ${action}.
`
  )

  process.exitCode = 1
}
