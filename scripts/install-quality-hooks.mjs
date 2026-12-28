import { execFileSync } from 'node:child_process'
import { readFileSync, realpathSync } from 'node:fs'

// The root manifest pins the exact Quality CLI; never duplicate that version here.
const readRequiredVersion = () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const required = manifest.devDependencies?.['@santi020k/quality']

  if (typeof required !== 'string' || !/^\d+\.\d+\.\d+$/u.test(required)) {
    throw new Error('package.json must pin an exact @santi020k/quality devDependency version.')
  }

  return required
}

const installHooks = () => {
  // Dependency installation in CI and published archives must not modify Git hooks.
  if (process.env.CI) return

  const automatic = process.argv.includes('--automatic')
  const required = readRequiredVersion()
  const guidance = `Quality CLI ${required} is required. Run pnpm install --frozen-lockfile, then pnpm hooks:install.`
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

  if (version !== `quality ${required}`) {
    const message = `Unsupported Quality CLI version (found ${JSON.stringify(version)}). ${guidance}`

    if (!automatic) throw new Error(message)

    console.error(message)

    return
  }

  // Quality refuses custom hook managers and unmanaged hooks; never overwrite them.
  execFileSync('quality', ['hooks', 'install'], { stdio: 'inherit' })
}

installHooks()
