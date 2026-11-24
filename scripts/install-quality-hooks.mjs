import { execFileSync } from 'node:child_process'
import { readFileSync, realpathSync } from 'node:fs'

const installHooks = () => {
  // Dependency installation in CI and published archives must not modify Git hooks.
  if (process.env.CI) return

  const automatic = process.argv.includes('--automatic')
  const requiredVersion = readFileSync(new URL('../.quality-version', import.meta.url), 'utf8').trim()

  const guidance = `Install Quality CLI ${requiredVersion} (https://github.com/santi020k/quality/releases), ` +
    'then run pnpm hooks:install.'

  let repositoryRoot

  try {
    repositoryRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: 'pipe' }).trim()
  } catch (error) {
    if (!automatic) throw error

    return
  }

  // Git searches parent directories; an extracted archive must not install their hooks.
  if (realpathSync(repositoryRoot) !== realpathSync(process.cwd())) {
    if (!automatic) throw new Error('Hook installation must run from the repository root.')

    return
  }

  let version

  try {
    version = execFileSync('quality', ['--version'], { encoding: 'utf8' }).trim()
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error

    if (!automatic) throw new Error(guidance, { cause: error })

    console.error(guidance)

    return
  }

  const match = /^quality (\d+)\.(\d+)\.(\d+)$/u.exec(version)

  if (!match || match.slice(1).join('.') !== requiredVersion) {
    if (!automatic) throw new Error(`Unsupported Quality CLI version. ${guidance}`)

    console.error(`Unsupported Quality CLI version. ${guidance}`)

    return
  }

  // Quality refuses custom hook managers and unmanaged hooks; never overwrite them.
  execFileSync('quality', ['hooks', 'install'], { stdio: 'inherit' })
}

installHooks()
