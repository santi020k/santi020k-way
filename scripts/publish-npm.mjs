import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

import { publishInstaller } from './lib/npm-release.mjs'

const repository = 'santi020k/santi020k-way'
const env = process.env

if (
  env.GITHUB_ACTIONS !== 'true' ||
  env.GITHUB_REPOSITORY !== repository ||
  env.GITHUB_REF !== 'refs/heads/main' ||
  env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
  env.GITHUB_WORKFLOW_REF !== `${repository}/.github/workflows/release.yml@refs/heads/main` ||
  !env.ACTIONS_ID_TOKEN_REQUEST_URL ||
  execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() !== env.GITHUB_SHA
) throw new Error('npm publication requires the checked main revision and Release workflow identity.')

const { version } = JSON.parse(await readFile('packages/way/package.json', 'utf8'))

if (!/^\d+\.\d+\.\d+$/u.test(version)) throw new Error('Expected a stable release version.')

const archive = `dist/santi020k-way-${version}.tgz`

await publishInstaller({
  version,
  bytes: await readFile(archive),
  checksum: env.INSTALLER_SHA256,
  publish: () => execFileSync('npm', [
    'publish', archive, '--access', 'public', '--provenance', '--ignore-scripts',
    '--registry=https://registry.npmjs.org'
  ], { stdio: 'inherit' })
})

console.log(`Verified @santi020k/way@${version} against the GitHub installer.`)
