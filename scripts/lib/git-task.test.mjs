import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../../skills/merge-into-release/scripts/git-task.mjs', import.meta.url))
const temporary = name => realpathSync(mkdtempSync(path.join(tmpdir(), name)))
// One repository with a first commit. Every test works on its own copy.
let template
const environment = root => ({ ...process.env, GIT_CONFIG_GLOBAL: path.join(root, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' })

const execute = (args, cwd, root) => new Promise((resolve, reject) => {
  const child = spawn('git', args, { cwd, env: environment(root) })
  let out = ''
  let text = ''

  child.stdout.on('data', chunk => {
    out += chunk

    text += chunk
  })

  child.stderr.on('data', chunk => {
    text += chunk
  })

  child.on('error', reject)

  child.on('close', code => resolve({ code, out: out.trim(), text }))
})

const tools = root => {
  const repo = path.join(root, 'app')
  const git = (args, cwd = repo) => execute(args, cwd, root)

  const ok = async (args, cwd) => {
    const result = await git(args, cwd)

    assert.equal(result.code, 0, `git ${args.join(' ')}: ${result.text}`)

    return result.out
  }

  const commit = async (file, content, cwd = repo) => {
    writeFileSync(path.join(cwd, file), content)

    await ok(['add', file], cwd)

    await ok(['commit', '-qm', `feat: change ${file}`], cwd)
  }

  const start = async branch => {
    await ok(['task', 'start', branch])

    return path.join(root, '.worktrees/app', branch.replaceAll('/', '-'))
  }

  return { root, repo, git, ok, commit, start }
}

const setup = async (t, { release = 'release/v1.1.0' } = {}) => {
  const root = temporary('git-task-')

  t.after(() => rmSync(root, { recursive: true, force: true }))

  cpSync(template, root, { recursive: true })

  const all = tools(root)

  if (release) await all.ok(['switch', '-qc', release])

  return all
}

before(async () => {
  template = temporary('git-task-template-')

  writeFileSync(path.join(template, 'gitconfig'), `[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n[alias]\n\ttask = "!node ${script}"\n`)

  mkdirSync(path.join(template, 'app'))

  const { ok, commit, repo } = tools(template)

  await ok(['init', '-q'])

  writeFileSync(path.join(repo, 'shared.txt'), 'one\ntwo\nthree\n')

  await ok(['add', 'shared.txt'])

  await commit('.gitignore', 'node_modules/\n.env\nprivate/\n')
})

after(() => rmSync(template, { recursive: true, force: true }))

const exists = async (ok, branch) => await ok(['branch', '--list', branch]) !== ''

describe('git task', { concurrency: 8 }, () => {
  test('audit finds hidden work without modifying the checkout or stored refs', async t => {
    const { git, ok, repo, start } = await setup(t)

    assert.match(await ok(['task', 'audit']), /Clean on release\/v1\.1\.0/u)

    appendFileSync(path.join(repo, 'shared.txt'), 'saved\n')

    await ok(['stash', 'push', '-qm', 'saved'])

    await ok(['update-ref', 'refs/snapshots/draft', 'HEAD'])

    await ok(['update-index', '--skip-worktree', 'shared.txt'])

    const folder = await start('fix/title')
    const kept = path.join(path.dirname(folder), '.kept/previous')

    mkdirSync(kept, { recursive: true })

    writeFileSync(path.join(kept, 'record'), 'kept')

    writeFileSync(path.join(folder, 'loose'), 'unfinished')

    const result = await git(['task', 'audit'])

    assert.equal(result.code, 1)

    assert.match(result.text, /Branch fix\/title/u)

    assert.match(result.text, /Worktree .*fix-title/u)

    assert.match(result.text, /Uncommitted work/u)

    assert.match(result.text, /Hidden index entries/u)

    assert.match(result.text, /Stashes: 1/u)

    assert.match(result.text, /refs\/snapshots\/draft/u)

    assert.match(result.text, /\.kept/u)

    assert.equal(await ok(['rev-parse', 'refs/snapshots/draft']), await ok(['rev-parse', 'HEAD']))

    assert.match(await ok(['stash', 'list']), /saved/u)

    assert.equal(readFileSync(path.join(folder, 'loose'), 'utf8'), 'unfinished')

    assert.equal(readFileSync(path.join(kept, 'record'), 'utf8'), 'kept')
  })

  test('cleanup keeps a folder with skip-worktree or assume-unchanged entries', async t => {
    const { ok, commit, start } = await setup(t)
    const folder = await start('feat/hidden')

    await commit('hidden.txt', 'committed', folder)

    await ok(['merge', '-q', '--ff-only', 'feat/hidden'])

    const verifyHidden = async flag => {
      await ok(['update-index', flag, 'hidden.txt'], folder)

      writeFileSync(path.join(folder, 'hidden.txt'), 'local only')

      assert.match(await ok(['task', 'clean', 'feat/hidden', '--apply']), /feat\/hidden: 1 skip-worktree or assume-unchanged entry/u)

      assert.equal(readFileSync(path.join(folder, 'hidden.txt'), 'utf8'), 'local only')

      assert.ok(await exists(ok, 'feat/hidden'))

      await ok(['update-index', flag.replace('--', '--no-'), 'hidden.txt'], folder)

      await ok(['checkout', '--', 'hidden.txt'], folder)
    }

    await verifyHidden('--skip-worktree')

    await verifyHidden('--assume-unchanged')

    await ok(['task', 'clean', 'feat/hidden', '--apply'])

    assert.ok(!existsSync(folder))
  })

  test('lands only when the check leaves the task clean and its commit unchanged', async t => {
    const { git, ok, commit, start } = await setup(t)
    const folder = await start('feat/checked')

    await commit('checked.txt', 'x', folder)

    const releaseBefore = await ok(['rev-parse', 'release/v1.1.0'])

    const stray = await git(['task', 'finish', '--check', 'echo x > stray.txt'], folder)

    assert.equal(stray.code, 1, stray.text)

    assert.match(stray.text, /uncommitted or hidden changes[\s\S]*stray\.txt/u)

    rmSync(path.join(folder, 'stray.txt'))

    const moved = await git(['task', 'finish', '--check', 'git commit -q --allow-empty -m "chore: during check"'], folder)

    assert.equal(moved.code, 1, moved.text)

    assert.match(moved.text, /changed the commit/u)

    await ok(['update-index', '--assume-unchanged', 'checked.txt'], folder)

    const hidden = await git(['task', 'finish', '--check', 'true'], folder)

    assert.equal(hidden.code, 1, hidden.text)

    assert.match(hidden.text, /hidden changes[\s\S]*checked\.txt/u)

    assert.equal(await ok(['rev-parse', 'release/v1.1.0']), releaseBefore)

    assert.ok(existsSync(folder))

    await ok(['update-index', '--no-assume-unchanged', 'checked.txt'], folder)

    await ok(['task', 'finish', '--check', 'true'], folder)

    assert.ok(!existsSync(folder))
  })

  test('finishing preserves nested ignored directories exactly once', async t => {
    const { commit, ok, start } = await setup(t)
    const folder = await start('fix/nested')

    await commit('.gitignore', 'public/brand/\npublic/brand/downloads/\n', folder)

    mkdirSync(path.join(folder, 'public/brand/downloads'), { recursive: true })

    writeFileSync(path.join(folder, 'public/brand/downloads/file'), 'original')

    writeFileSync(path.join(folder, 'public/brand/icon'), 'icon')

    await ok(['task', 'finish', '--check', 'git diff --check'], folder)

    const saved = path.join(path.dirname(folder), '.kept/fix-nested/public/brand')

    assert.equal(readFileSync(path.join(saved, 'downloads/file'), 'utf8'), 'original')

    assert.equal(readFileSync(path.join(saved, 'icon'), 'utf8'), 'icon')

    assert.ok(!existsSync(folder))
  })

  test('starts from the release branch, lands and leaves nothing behind', async t => {
    const { root, git, ok, commit, start, repo } = await setup(t)
    const folder = await start('feat/title')

    await commit('title.txt', 'new', folder)

    // The alias must work from inside the task folder, where the agent is.
    const output = await ok(['task', 'finish'], folder)

    assert.match(output, /Merged feat\/title into release\/v1\.1\.0: 1 commit\. Nothing was pushed/u)

    assert.equal(readFileSync(path.join(repo, 'title.txt'), 'utf8'), 'new')

    assert.ok(!existsSync(folder))

    assert.ok(!existsSync(path.join(root, '.worktrees/app')))

    assert.ok(!await exists(ok, 'feat/title'))

    assert.equal(await ok(['status', '--porcelain']), '')

    assert.match(readFileSync(path.join(repo, '.git/task-removed.log'), 'utf8'), /feat\/title/u)

    assert.equal((await git(['config', '--get-regexp', '^branch\\.feat/title'])).out, '')
  })

  test('two tasks: the second gets the first one and needs a check before it lands', async t => {
    const { git, ok, commit, start, repo } = await setup(t)
    const one = await start('feat/one')
    const two = await start('feat/two')

    await commit('one.txt', '1', one)

    await commit('two.txt', '2', two)

    await ok(['task', 'finish'], one)

    const first = await git(['task', 'finish'], two)

    assert.equal(first.code, 3, first.text)

    assert.ok(existsSync(path.join(two, 'one.txt')))

    assert.ok(!existsSync(path.join(repo, 'two.txt')))

    await ok(['task', 'finish'], two)

    assert.ok(existsSync(path.join(repo, 'two.txt')))
  })

  test('a check runs on the merged result, and a failing one lands nothing', async t => {
    const { git, ok, commit, start, repo } = await setup(t)
    const one = await start('feat/one')
    const two = await start('feat/two')

    await commit('one.txt', '1', one)

    await commit('two.txt', '2', two)

    await ok(['task', 'finish'], one)

    const failed = await git(['task', 'finish', '--check', 'test -f one.txt && test -f missing.txt'], two)

    assert.equal(failed.code, 1)

    assert.match(failed.text, /check failed, so nothing landed/u)

    assert.ok(!existsSync(path.join(repo, 'two.txt')))

    await ok(['task', 'finish', '--check', 'test -f one.txt && test -f two.txt'], two)

    assert.ok(existsSync(path.join(repo, 'two.txt')))
  })

  test('a conflict stays in the task folder until it is resolved', async t => {
    const { git, ok, commit, start, repo } = await setup(t)
    const one = await start('fix/one')
    const two = await start('fix/two')

    await commit('shared.txt', 'one\nfrom one\nthree\n', one)

    await commit('shared.txt', 'one\nfrom two\nthree\n', two)

    await ok(['task', 'finish'], one)

    const conflict = await git(['task', 'finish'], two)

    assert.equal(conflict.code, 2, conflict.text)

    assert.match(conflict.text, /shared\.txt/u)

    assert.equal(await ok(['status', '--porcelain']), '')

    assert.equal((await git(['task', 'finish'], two)).code, 1, 'an unresolved merge must not land')

    writeFileSync(path.join(two, 'shared.txt'), 'one\nfrom one and two\nthree\n')

    await ok(['commit', '-qam', 'fix: keep both'], two)

    await ok(['task', 'finish'], two)

    assert.match(readFileSync(path.join(repo, 'shared.txt'), 'utf8'), /from one and two/u)
  })

  test('uncommitted work in the main folder survives, and blocks only the files it touches', async t => {
    const { git, ok, commit, start, repo } = await setup(t)
    const other = await start('feat/other')
    const same = await start('fix/same')

    writeFileSync(path.join(repo, 'shared.txt'), 'someone is editing this\n')

    writeFileSync(path.join(repo, 'draft.txt'), 'draft')

    await commit('other.txt', 'x', other)

    await ok(['task', 'finish'], other)

    assert.equal(readFileSync(path.join(repo, 'shared.txt'), 'utf8'), 'someone is editing this\n')

    assert.equal(readFileSync(path.join(repo, 'draft.txt'), 'utf8'), 'draft')

    await commit('shared.txt', 'mine\n', same)

    const releaseBefore = await ok(['rev-parse', 'release/v1.1.0'])
    const blocked = await git(['task', 'finish', '--check', 'true'], same)

    assert.equal(blocked.code, 1)

    assert.match(blocked.text, /Nothing landed[\s\S]*shared\.txt/u)

    assert.equal(await ok(['rev-parse', 'release/v1.1.0']), releaseBefore)

    assert.equal(readFileSync(path.join(repo, 'shared.txt'), 'utf8'), 'someone is editing this\n')

    assert.ok(existsSync(same))
  })

  test('refuses to finish with uncommitted or untracked files', async t => {
    const { git, start } = await setup(t)
    const folder = await start('feat/half')

    writeFileSync(path.join(folder, 'new.txt'), 'x')

    const result = await git(['task', 'finish'], folder)

    assert.equal(result.code, 1)

    assert.match(result.text, /1 uncommitted file[\s\S]*new\.txt/u)

    assert.ok(existsSync(path.join(folder, 'new.txt')))
  })

  test('saves ignored files that exist only in the task folder', async t => {
    const { ok, commit, start, repo } = await setup(t)
    const folder = await start('feat/secret')
    const kept = path.join(path.dirname(folder), '.kept/feat-secret')

    await commit('a.txt', 'a', folder)

    // Git ignores all of these. Only the last two are worth keeping.
    writeFileSync(path.join(repo, '.git/info/exclude'), 'node_modules\n.env*\noutputs\n')

    mkdirSync(path.join(folder, 'node_modules/x'), { recursive: true })

    mkdirSync(path.join(folder, 'outputs/december'), { recursive: true })

    writeFileSync(path.join(folder, 'node_modules/x/index.js'), '')

    writeFileSync(path.join(repo, '.env.shared'), 'SAME=1')

    writeFileSync(path.join(folder, '.env.shared'), 'SAME=1')

    writeFileSync(path.join(folder, '.env'), 'ONLY=here')

    writeFileSync(path.join(folder, 'outputs/december/post.zip'), 'zip')

    const text = await ok(['task', 'finish'], folder)

    assert.match(text, /Kept its ignored files in .*\.kept\/feat-secret/u)

    assert.match(text, /Removed the folder and the branch feat\/secret/u)

    assert.ok(!existsSync(folder))

    assert.equal(readFileSync(path.join(kept, '.env'), 'utf8'), 'ONLY=here')

    assert.equal(readFileSync(path.join(kept, 'outputs/december/post.zip'), 'utf8'), 'zip')

    assert.ok(!existsSync(path.join(kept, 'node_modules')))

    assert.ok(!existsSync(path.join(kept, '.env.shared')), 'the main folder has the same file')

    assert.ok(existsSync(path.join(repo, 'a.txt')))
  })

  test('keeps a folder that a program is using', async t => {
    const { ok, commit, start } = await setup(t)
    const folder = await start('feat/busy')

    await commit('b.txt', 'b', folder)

    const server = spawn('sleep', ['120'], { cwd: folder, stdio: 'ignore' })

    try {
      assert.match(await ok(['task', 'finish'], folder), /Kept the folder and branch: in use by sleep/u)

      assert.ok(existsSync(folder))
    } finally {
      server.kill()

      await new Promise(resolve => {
        server.once('exit', resolve)
      })
    }

    await ok(['task', 'clean', 'feat/busy', '--apply'])

    assert.ok(!existsSync(folder))
  })

  test('clean shows first, and never offers work that is not merged or just started', async t => {
    const { git, ok, commit, start, root } = await setup(t)
    const fresh = await start('feat/fresh')
    const open = await start('feat/open')

    await commit('open.txt', 'x', open)

    await ok(['branch', 'chore/old'])

    await ok(['worktree', 'add', '-q', '--detach', path.join(root, 'loose')])

    const preview = await ok(['task', 'clean'])

    assert.match(preview, /safe to remove:\n {2}chore\/old/u)

    assert.match(preview, /feat\/open: not merged, 1 commit only there/u)

    assert.match(preview, /feat\/fresh: just started/u)

    assert.match(preview, /loose: used in the last 24 hours/u)

    assert.ok(await exists(ok, 'chore/old'))

    const gitFolder = path.join(root, 'app/.git/worktrees/loose')
    const old = new Date(Date.now() - 3 * 86_400_000)

    for (const file of ['HEAD', 'index', 'logs/HEAD']) utimesSync(path.join(gitFolder, file), old, old)

    await ok(['task', 'clean', '--apply'])

    assert.ok(!await exists(ok, 'chore/old'))

    assert.ok(!existsSync(path.join(root, 'loose')))

    assert.ok(existsSync(fresh))

    assert.ok(existsSync(open))

    assert.match((await git(['task', 'clean', 'feat/open', '--apply'])).text, /not merged/u)

    assert.ok(existsSync(open), 'naming a branch does not skip the merge proof')
  })

  test('clean clears folders that no longer exist, but not their unmerged commits', async t => {
    const { ok, commit, start } = await setup(t)
    const gone = await start('feat/gone')
    const lost = await start('feat/lost')

    await commit('gone.txt', 'x', gone)

    await ok(['merge', '-q', '--ff-only', 'feat/gone'])

    await commit('lost.txt', 'x', lost)

    rmSync(gone, { recursive: true })

    rmSync(lost, { recursive: true })

    await ok(['task', 'clean', '--apply'])

    assert.ok(!await exists(ok, 'feat/gone'))

    assert.ok(await exists(ok, 'feat/lost'))
  })

  test('finishes a branch that sits in the main folder and returns it to the release', async t => {
    const { git, ok, commit, repo } = await setup(t)

    await ok(['switch', '-qc', 'chore/in-place'])

    await commit('c.txt', 'c')

    assert.match(await ok(['task', 'finish']), /The main folder is on release\/v1\.1\.0 now/u)

    assert.equal(await ok(['branch', '--show-current']), 'release/v1.1.0')

    assert.ok(existsSync(path.join(repo, 'c.txt')))

    assert.ok(!await exists(ok, 'chore/in-place'))

    assert.equal((await git(['task', 'finish'])).code, 1, 'the release branch is not a task')
  })

  test('finishes a branch that has no folder', async t => {
    const { git, ok, commit, repo } = await setup(t)

    await ok(['switch', '-qc', 'feat/parked'])

    await commit('parked.txt', 'p')

    await ok(['switch', '-q', 'release/v1.1.0'])

    await commit('later.txt', 'l')

    assert.equal((await git(['task', 'finish', 'feat/parked'])).code, 3)

    await ok(['task', 'finish', 'feat/parked'])

    assert.ok(existsSync(path.join(repo, 'parked.txt')))

    assert.ok(!await exists(ok, 'feat/parked'))
  })

  test('lands when the release branch is not checked out anywhere', async t => {
    const { ok, commit, start } = await setup(t)

    await ok(['switch', '-q', 'main'])

    const folder = await start('feat/away')

    await commit('away.txt', 'x', folder)

    await ok(['task', 'finish'], folder)

    assert.match(await ok(['ls-tree', '--name-only', 'release/v1.1.0']), /away\.txt/u)

    assert.ok(!existsSync(folder))
  })

  test('asks when several releases are open, and ignores released ones', async t => {
    const { git, ok, start } = await setup(t)

    await ok(['branch', 'release/v2.0.0'])

    const unclear = await git(['task', 'start', 'feat/x'])

    assert.equal(unclear.code, 1)

    assert.match(unclear.text, /2 open release branches/u)

    await ok(['task', 'release', 'release/v2.0.0'])

    await start('feat/x')

    assert.equal(await ok(['config', 'branch.feat/x.taskinto']), 'release/v2.0.0')

    await ok(['config', '--unset', 'task.release'])

    await ok(['tag', 'v1.1.0'])

    assert.equal(await ok(['task', 'release']), 'release/v2.0.0')
  })

  test('a task that outlives its release goes into the next one', async t => {
    const { git, ok, commit, start } = await setup(t)
    const folder = await start('feat/late')

    await commit('late.txt', 'x', folder)

    await ok(['tag', 'v1.1.0'])

    assert.match((await git(['task', 'finish'], folder)).text, /no open release branch/u)

    await ok(['branch', '-f', 'main', 'release/v1.1.0'])

    await ok(['task', 'release', 'release/v1.2.0'])

    await ok(['task', 'finish'], folder)

    assert.match(await ok(['ls-tree', '--name-only', 'release/v1.2.0']), /late\.txt/u)

    assert.doesNotMatch(await ok(['ls-tree', '--name-only', 'release/v1.1.0']), /late\.txt/u)
  })

  test('does not open a second release while one is waiting', async t => {
    const { git, ok, commit } = await setup(t)

    await commit('w.txt', 'w')

    const second = await git(['task', 'release', 'release/v1.2.0'])

    assert.equal(second.code, 1)

    assert.match(second.text, /Finish this release before opening another one:\n {2}release\/v1\.1\.0/u)

    assert.ok(!await exists(ok, 'release/v1.2.0'))
  })

  test('status names the files that more than one task changes', async t => {
    const { ok, commit, start, repo } = await setup(t)
    const one = await start('fix/one')
    const two = await start('fix/two')

    await commit('shared.txt', 'a\n', one)

    writeFileSync(path.join(two, 'shared.txt'), 'b\n')

    appendFileSync(path.join(repo, 'shared.txt'), 'c\n')

    assert.match(await ok(['task', 'status']), /shared\.txt: (?=.*fix\/one)(?=.*fix\/two)(?=.*uncommitted on release\/v1\.1\.0)/u)

    assert.match(await ok(['task', 'start', 'fix/three']), /Other open tasks[\s\S]*fix\/one: 1 file/u)
  })

  test('three tasks that finish at the same moment all land, one after another', async t => {
    const { git, ok, start, commit, repo } = await setup(t)
    const names = ['a', 'b', 'c']

    // Tasks share one repository, so they are prepared one after another.
    const prepare = async name => {
      const folder = await start(`feat/${name}`)

      await commit(`${name}.txt`, name, folder)

      return folder
    }

    const folders = [await prepare('a'), await prepare('b'), await prepare('c')]

    const results = await Promise.all(folders.map(folder => git(['task', 'finish', '--check', 'true'], folder)))

    for (const result of results) assert.equal(result.code, 0, result.text)

    for (const name of names) assert.equal(readFileSync(path.join(repo, `${name}.txt`), 'utf8'), name)

    assert.equal(await ok(['status', '--porcelain']), '')
  })

  test('says so when an earlier run stopped halfway', async t => {
    const { git, ok, commit, start, repo } = await setup(t)
    const folder = await start('feat/after-crash')

    await commit('z.txt', 'z', folder)

    // No process can have this number on macOS or Linux.
    writeFileSync(path.join(repo, '.git/task.lock'), '999999999')

    const stopped = await git(['task', 'finish'], folder)

    assert.equal(stopped.code, 1)

    assert.match(stopped.text, /stopped halfway[\s\S]*task\.lock/u)

    assert.ok(!existsSync(path.join(repo, 'z.txt')))

    rmSync(path.join(repo, '.git/task.lock'))

    await ok(['task', 'finish'], folder)

    assert.ok(existsSync(path.join(repo, 'z.txt')))

    assert.ok(!existsSync(path.join(repo, '.git/task.lock')))
  })

  test('keeps the folder of the session that runs the command', async t => {
    const { ok, commit, start, root, repo } = await setup(t)
    const folder = await start('feat/session')

    await commit('s.txt', 's', folder)

    // Stands in for an agent that was opened in the task folder and calls Git from there.
    const session = 'const { stdout } = require("node:child_process").spawnSync("git", ["task", "finish"], { encoding: "utf8" }); console.log(stdout)'

    const output = await new Promise(resolve => {
      const child = spawn(process.execPath, ['-e', session], { cwd: folder, env: environment(root) })
      let text = ''

      child.stdout.on('data', chunk => {
        text += chunk
      })

      child.on('close', () => resolve(text))
    })

    assert.match(output, /Merged feat\/session[\s\S]*Kept the folder and branch: in use by node/u)

    assert.ok(existsSync(path.join(repo, 's.txt')))

    await ok(['task', 'clean', 'feat/session', '--apply'])

    assert.ok(!existsSync(folder))
  })

  test('keeps the task when a post-merge hook commits to it after landing', async t => {
    const { git, ok, commit, start, repo } = await setup(t)
    const folder = await start('feat/hooked')

    await commit('hooked.txt', 'h', folder)

    const landed = await ok(['rev-parse', 'feat/hooked'])

    mkdirSync(path.join(repo, '.git/hooks'), { recursive: true })

    // Runs only on the release side, once, and adds a newer commit to the task.
    writeFileSync(path.join(repo, '.git/hooks/post-merge'), [
      '#!/bin/sh',
      '[ "$(git rev-parse --abbrev-ref HEAD)" = release/v1.1.0 ] || exit 0',
      `[ -e "${path.join(repo, '.git/hooked')}" ] && exit 0`,
      `touch "${path.join(repo, '.git/hooked')}"`,
      'unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE',
      `git -C "${folder}" commit -q --allow-empty -m "chore: after landing"`,
      ''
    ].join('\n'), { mode: 0o755 })

    await git(['task', 'finish'], folder)

    assert.ok(existsSync(path.join(repo, '.git/hooked')))

    assert.equal(readFileSync(path.join(repo, 'hooked.txt'), 'utf8'), 'h')

    assert.ok(await exists(ok, 'feat/hooked'))

    assert.ok(existsSync(folder))

    const tip = await ok(['rev-parse', 'feat/hooked'])

    assert.notEqual(tip, landed)

    assert.equal(await ok(['rev-parse', 'feat/hooked^'], folder), landed)

    assert.equal(await ok(['rev-parse', 'HEAD'], folder), tip)

    assert.equal((await git(['merge-base', '--is-ancestor', tip, 'release/v1.1.0'])).code, 1)
  })

  test('refuses protected names and repositories without a release branch', async t => {
    const { git } = await setup(t, { release: null })

    assert.match((await git(['task', 'start', 'feat/x'])).text, /no open release branch/u)

    assert.equal((await git(['task', 'start', 'main'])).code, 1)

    assert.equal((await git(['task', 'start', '-x'])).code, 1)

    assert.equal((await git(['task', 'finish'])).code, 1)
  })
})
