import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// A dedicated immutable tag exposes both built manifests at the Git root.
// Use a temporary index so the release checkout and its index stay untouched.
const { version } = JSON.parse(readFileSync('dist/installer/package.json', 'utf8'))
const ref = `refs/tags/marketplace-v${version}`
const directory = mkdtempSync(join(tmpdir(), 'way-index-'))
const git = (...args) => execFileSync('git', args, {
  encoding: 'utf8',
  env: { ...process.env, GIT_INDEX_FILE: join(directory, 'index') }
}).trim()

try {
  git('--work-tree', resolve('dist/marketplace'), 'add', '--all', '.')
  const tree = git('write-tree')

  for (const file of ['.claude-plugin/marketplace.json', '.agents/plugins/marketplace.json', 'santi020k-way/skills/way-review/references/quality.md'])
    git('cat-file', '-e', `${tree}:${file}`)

  if (process.argv.includes('--publish')) {
    if (process.env.GITHUB_ACTIONS !== 'true' || process.env.GITHUB_REF !== 'refs/heads/main' || git('rev-parse', 'HEAD') !== process.env.GITHUB_SHA)
      throw new Error('Publish only from the checked main revision.')

    if (git('ls-remote', '--tags', 'origin', ref)) {
      git('fetch', 'origin', ref)

      if (git('rev-parse', 'FETCH_HEAD^{tree}') !== tree)
        throw new Error('Existing marketplace differs from this build.')
    } else {
      const commit = git('-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit-tree', tree, '-m', `Way marketplace ${version} from ${process.env.GITHUB_SHA}`)

      git('push', 'origin', `${commit}:${ref}`)
    }
  }

  console.log(`Verified ${ref} tree ${tree}`)
} finally {
  rmSync(directory, { recursive: true, force: true })
}
