import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

import { installerArchive, npmPublishArgs, publishInstaller, verifyNpmRecovery } from './lib/npm-release.mjs'

const repository = 'santi020k/santi020k-way'
const env = process.env
const git = args => execFileSync('git', args, { encoding: 'utf8' }).trim()

if (
  env.GITHUB_ACTIONS !== 'true' ||
  env.GITHUB_REPOSITORY !== repository ||
  env.GITHUB_REF !== 'refs/heads/main' ||
  env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
  env.GITHUB_WORKFLOW_REF !== `${repository}/.github/workflows/release.yml@refs/heads/main` ||
  !env.ACTIONS_ID_TOKEN_REQUEST_URL ||
  git(['rev-parse', 'HEAD']) !== env.GITHUB_SHA
) throw new Error('npm publication requires the checked main revision and Release workflow identity.')

if (!['true', 'false'].includes(env.RECOVER_NPM)) throw new Error('RECOVER_NPM must be true or false.')

const { version } = JSON.parse(await readFile('packages/way/package.json', 'utf8'))

if (!/^\d+\.\d+\.\d+$/u.test(version)) throw new Error('Expected a stable release version.')

const recover = env.RECOVER_NPM === 'true'
const checksum = recover ? verifyNpmRecovery({ version, checksum: env.INSTALLER_SHA256, git }) : env.INSTALLER_SHA256
const archive = installerArchive(version)

await publishInstaller({
  version,
  bytes: await readFile(archive),
  checksum,
  publish: () => execFileSync('npm', npmPublishArgs(archive), { stdio: 'inherit' })
})

console.log(`Verified @santi020k/way@${version} against the GitHub installer${recover ? ' (npm recovery)' : ''}.`)
