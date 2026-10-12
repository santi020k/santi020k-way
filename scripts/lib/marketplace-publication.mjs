import assert from 'node:assert/strict'

const branch = 'plugin-marketplace'
const owner = 'way-release'

const versionParts = version => {
  assert.match(version, /^\d+\.\d+\.\d+$/u, 'Marketplace version must be stable semver.')

  return version.split('.').map(part => BigInt(part))
}

const compare = (left, right) => {
  const a = versionParts(left)
  const b = versionParts(right)

  for (let index = 0; index < 3; index++) {
    if (a[index] > b[index]) return 1

    if (a[index] < b[index]) return -1
  }

  return 0
}

// request returns undefined only for a missing GET resource; all other HTTP errors throw.
export const publishMarketplace = async ({ request, files, version, commit }) => {
  versionParts(version)

  assert.match(commit, /^[a-f\d]{40}$/u, 'Marketplace source must be a full commit SHA.')

  const ref = await request('GET', `git/ref/heads/${branch}`)
  const previous = ref?.object?.sha
  let unchanged = false

  if (ref) {
    assert.match(previous, /^[a-f\d]{40}$/u, 'Invalid marketplace branch state.')

    const file = await request('GET', `contents/version.json?ref=${previous}`)

    assert.equal(file?.encoding, 'base64', 'Existing branch has no generated ownership metadata.')

    const metadata = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'))

    assert.equal(metadata.generatedBy, owner, 'Existing branch is not owned by the Way release workflow.')

    const order = compare(version, metadata.version)

    assert.ok(order >= 0, 'Refusing to replace a newer marketplace version.')

    if (order === 0) {
      assert.equal(metadata.sourceCommit, commit, 'This marketplace version belongs to another source commit.')

      unchanged = true
    }
  }

  const metadata = JSON.stringify({ generatedBy: owner, version, sourceCommit: commit }, null, 2) + '\n'

  const tree = await request('POST', 'git/trees', {
    tree: [...files, ['version.json', metadata]].map(([path, content]) => ({ path, mode: '100644', type: 'blob', content }))
  })

  assert.match(tree?.sha, /^[a-f\d]{40}$/u, 'Invalid generated tree response.')

  if (unchanged) {
    const existing = await request('GET', `git/commits/${previous}`)

    assert.equal(existing?.tree?.sha, tree.sha, 'Existing marketplace payload differs from the generated release.')

    return { status: 'unchanged', commit: previous }
  }

  const created = await request('POST', 'git/commits', {
    message: `chore(plugins): distribute way ${version}`,
    tree: tree.sha,
    parents: previous ? [previous] : []
  })

  assert.match(created?.sha, /^[a-f\d]{40}$/u, 'Invalid generated commit response.')

  if (previous)
    await request('PATCH', `git/refs/heads/${branch}`, { sha: created.sha, force: false })
  else
    await request('POST', 'git/refs', { ref: `refs/heads/${branch}`, sha: created.sha })

  return { status: 'published', commit: created.sha }
}
