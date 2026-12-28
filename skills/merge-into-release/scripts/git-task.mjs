// git task: every task starts from the release branch, merges back into it, and cleans up after itself.
// It never pushes, never rewrites commits and never forces a removal.

import { spawnSync } from 'node:child_process'
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'

const HELP = `One release branch per repository. Every task starts from it and merges back into it.

  git task start <branch>     New folder and branch from the release branch
  git task status             Open tasks, and files that more than one task changes
  git task audit              Check for leftover work after finishing. Read-only, exits 1 if any remains
  git task finish [branch]    Merge the task into the release branch, then remove its folder and branch
  git task clean [name...]    List finished branches and folders. Add --apply to remove them
  git task release [name]     Show the release branch, choose one, or open the next one

  start  --into <release>     Use another release branch for this task
  finish --check "<command>"  Run this check on the merged result before it lands

Exit codes: 0 done, 1 refused, 2 conflicts to resolve, 3 merged result needs a check.`

const RECENT_HOURS = 24
const LOCK_WAIT = 90_000
const WORKTREES = '.worktrees'
const KEPT = '.kept'
const OPEN_NEXT = 'Open the next one: git task release release/vX.Y.Z'

// Ignored files that a build, a test run or an install creates again.
const REGENERATED = new Set([
  'node_modules',
  'dist',
  'dist-test',
  'build',
  'out',
  'target',
  'coverage',
  'test-results',
  'playwright-report',
  'blob-report',
  'DerivedData',
  'Pods',
  'xcuserdata',
  '__pycache__',
  '.astro',
  '.astro-doctor',
  '.build',
  '.cache',
  '.expo',
  '.gradle',
  '.kotlin',
  '.lighthouseci',
  '.next',
  '.open-next',
  '.output',
  '.quality',
  '.swiftpm',
  '.turbo',
  '.vite',
  '.wrangler',
  '.DS_Store',
  '.eslintcache',
  '.og-cache.json',
  'next-env.d.ts',
  'worker-configuration.d.ts',
  'generated',
  '.godot',
  '.pawl'
])

const REGENERATED_FILE = /\.(?:tsbuildinfo|log)$/u
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'fish', 'git', 'env', 'timeout'])

class Stop extends Error {
  constructor(message, code = 1) {
    super([message].flat().join('\n'))

    this.code = code
  }
}

const say = (...lines) => console.log(lines.join('\n'))
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

// Git sets these for aliases and hooks. They would point every command at the wrong folder.
for (const name of Object.keys(process.env)) {
  if (/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|PREFIX|COMMON_DIR|OBJECT_DIRECTORY)$/u.test(name)) delete process.env[name]
}

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...options })

  return {
    ok: result.status === 0,
    missing: result.error?.code === 'ENOENT',
    out: result.stdout ?? '',
    err: (result.stderr ?? '').trim()
  }
}

const tryGit = (args, cwd = process.cwd(), options = {}) => run('git', ['--no-optional-locks', ...args], { cwd, ...options })

const git = (args, cwd) => {
  const result = tryGit(args, cwd)

  if (!result.ok) throw new Stop(`git ${args[0]} failed: ${result.err}`)

  return result.out.trim()
}

const list = text => text.split('\0').filter(Boolean)
const oid = ref => tryGit(['rev-parse', '-q', '--verify', `${ref}^{commit}`]).out.trim()
const contains = (container, commit) => tryGit(['merge-base', '--is-ancestor', commit, container]).ok

const tryRead = file => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

const count = (...refs) => Number(git(['rev-list', '--count', ...refs]))
const config = key => tryGit(['config', '--get', key]).out.trim()
const local = branch => `refs/heads/${branch}`
const branches = (pattern = 'refs/heads') => git(['for-each-ref', '--sort=-committerdate', '--format=%(refname:lstrip=2)', pattern]).split('\n').filter(Boolean)

const worktrees = () => {
  const found = []

  for (const field of git(['worktree', 'list', '--porcelain', '-z']).split('\0')) {
    const [key, ...rest] = field.split(' ')
    const value = rest.join(' ')

    if (key === 'worktree') found.push({ folder: value, main: found.length === 0 })
    else if (key === 'HEAD') found.at(-1).head = value
    else if (key === 'branch') found.at(-1).branch = value.replace('refs/heads/', '')
    else if (key === 'locked') found.at(-1).locked = value || 'no reason given'
  }

  return found.map(tree => ({ ...tree, missing: !existsSync(tree.folder) }))
}

const changes = folder => list(tryGit(['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all'], folder).out)
  .map(entry => entry.slice(3))

// Skip-worktree and assume-unchanged entries hide changes from git status, so a folder with them is never clean.
const hiddenEntries = folder => {
  const result = tryGit(['ls-files', '-v', '-z'], folder)

  if (!result.ok) throw new Stop(`Could not check hidden index entries in ${folder}: ${result.err}`)

  return list(result.out).filter(entry => /^[a-zS] /u.test(entry)).map(entry => entry.slice(2))
}

const sample = (items, limit = 8) => [
  ...items.slice(0, limit).map(item => `  ${item}`),
  ...items.length > limit ? [`  and ${items.length - limit} more`] : []
].join('\n')

/* ---------- one change at a time ---------- */

const commonFolder = () => git(['rev-parse', '--path-format=absolute', '--git-common-dir'])
const sleep = time => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, time)

const isRunning = pid => {
  try {
    process.kill(pid, 0)

    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

// Two landings at once could mix their files in the main folder, so every change waits for its turn.
const inTurn = action => {
  const lock = path.join(commonFolder(), 'task.lock')
  const limit = Date.now() + LOCK_WAIT

  for (;;) {
    try {
      writeFileSync(lock, String(process.pid), { flag: 'wx' })

      break
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }

    const owner = existsSync(lock) ? tryRead(lock) : ''

    if (owner && !isRunning(Number(owner))) {
      throw new Stop([
        `An earlier git task stopped halfway (process ${owner}). Nothing was changed now.`,
        `Look at git status and git task status, then delete ${lock}`
      ])
    }

    if (Date.now() > limit) throw new Stop(`Another git task is still busy here (process ${owner}). Try again later.`)

    sleep(150)
  }

  try {
    return action()
  } finally {
    rmSync(lock, { force: true })
  }
}

/* ---------- release branch ---------- */

const compareVersions = (a, b) => a.map((part, index) => part - b[index]).find(Boolean) ?? 0
const versionOf = text => /^(?:release\/)?v?(\d+)\.(\d+)\.(\d+)$/u.exec(text)?.slice(1).map(Number)

// A release is over when its version, or a higher one, has a tag.
const isReleased = branch => {
  const version = versionOf(branch)

  return version ?
    git(['tag', '--list']).split('\n').map(versionOf)
      .some(tag => tag && compareVersions(tag, version) >= 0) :
    false
}

const openReleases = () => branches('refs/heads/release').filter(branch => !isReleased(branch))

const releaseBranch = () => {
  const chosen = config('task.release')

  if (chosen) {
    if (!oid(local(chosen))) {
      throw new Stop(`The chosen release branch ${chosen} is gone. Run: git task release <name>`)
    }

    if (isReleased(chosen)) throw new Stop([`${chosen} is already released.`, OPEN_NEXT])

    return chosen
  }

  const open = openReleases()

  if (open.length === 1) return open[0]

  if (open.length === 0) throw new Stop(['This repository has no open release branch.', OPEN_NEXT])

  throw new Stop([
    `This repository has ${open.length} open release branches:`,
    sample(open),
    'Choose the one that takes new work: git task release <name>'
  ])
}

let mainBranch

const defaultBranch = () => {
  mainBranch ??= tryGit(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).out.trim().replace('origin/', '') ||
    (oid('refs/heads/main') ? 'main' : 'master')

  return mainBranch
}

const isProtected = branch => branch === defaultBranch() || /^(?:main|master|release\/.+)$/u.test(branch)

const targetOf = branch => {
  const own = config(`branch.${branch}.taskinto`)

  // A task that outlives its release goes into the next one.
  return own && oid(local(own)) && !isReleased(own) ? own : releaseBranch()
}

const fetch = () => {
  if (!config('remote.origin.url')) return

  const result = tryGit(['fetch', '--quiet', 'origin'], process.cwd(), {
    timeout: 20_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  })

  if (!result.ok) say('Note: GitHub could not be reached, so this uses what is on this Mac.')
}

/* ---------- who else is working ---------- */

const mainFolder = () => worktrees()[0].folder

// Next to the repositories, so no tool scans a task's files as part of the project.
const folderFor = branch => {
  const main = mainFolder()

  return path.join(path.dirname(main), WORKTREES, path.basename(main), branch.replaceAll('/', '-'))
}

const taskFiles = (branch, tree) => {
  const target = targetOf(branch)
  const committed = list(tryGit(['diff', '--name-only', '-z', `${target}...${branch}`]).out)

  return new Set([...committed, ...tree && !tree.missing ? changes(tree.folder) : []])
}

const openTasks = () => {
  const trees = worktrees()

  return branches().filter(branch => !isProtected(branch)).map(branch => {
    const tree = trees.find(item => item.branch === branch)

    return { branch, tree, files: taskFiles(branch, tree) }
  })
}

const overlaps = groups => {
  const owners = new Map()

  for (const { name, files } of groups) {
    for (const file of files) owners.set(file, [...owners.get(file) ?? [], name])
  }

  return [...owners].filter(([, names]) => names.length > 1)
}

/* ---------- is it safe to remove? ---------- */

let processes

const readProcesses = () => {
  if (processes) return processes

  // Run from / so that lsof does not count itself as a user of the folder.
  const open = run('lsof', ['-a', '-d', 'cwd', '-Fpcn'], { cwd: '/' })

  if (open.missing) return processes = { unknown: true }

  const parents = new Map()

  for (const line of run('ps', ['-axo', 'pid=,ppid='], { cwd: '/' }).out.split('\n')) {
    const [pid, parent] = line.trim().split(/\s+/u).map(Number)

    parents.set(pid, parent)
  }

  const own = new Set()

  for (let pid = process.pid; pid > 1 && !own.has(pid); pid = parents.get(pid) ?? 0) own.add(pid)

  const users = []

  for (const line of open.out.split('\n')) {
    if (line.startsWith('p')) users.push({ pid: Number(line.slice(1)) })
    else if (line.startsWith('c')) users.at(-1).name = line.slice(1)
    else if (line.startsWith('n')) users.at(-1).folder = line.slice(1)
  }

  // The shell that runs this command may stand in the folder. The session or app above it may not.
  return processes = {
    users: users.filter(({ pid, name = '' }) => pid !== process.pid && !(own.has(pid) && SHELLS.has(path.basename(name).replace(/^-/u, ''))))
  }
}

const usersOf = folder => {
  const { unknown, users } = readProcesses()

  if (unknown) return ['cannot tell whether a program is using it, because lsof is missing']

  const root = realpathSync(folder)
  const inside = users.filter(user => user.folder === root || user.folder?.startsWith(`${root}/`))

  return inside.length > 0 ?
    [`in use by ${[...new Set(inside.map(user => `${user.name} (${user.pid})`))].slice(0, 4).join(', ')}`] :
    []
}

const sameInMain = (file, folder) => {
  try {
    return readFileSync(path.join(folder, file)).equals(readFileSync(path.join(mainFolder(), file)))
  } catch {
    return false
  }
}

const onlyCopyFiles = folder => {
  const result = tryGit(['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z'], folder)

  if (!result.ok) throw new Stop(`Could not check ignored files in ${folder}: ${result.err}`)

  // Git can return both an ignored directory and a nested directory. Moving the parent
  // already preserves its children, regardless of the order in which Git listed them.
  const files = new Set(list(result.out).filter(file => !file.split('/').some(part => REGENERATED.has(part)) && !REGENERATED_FILE.test(file)))

  return [...files].filter(file => {
    for (let at = file.indexOf('/'); at !== -1 && at < file.length - 1; at = file.indexOf('/', at + 1)) {
      if (files.has(file.slice(0, at + 1))) return false
    }

    return !sameInMain(file, folder)
  })
}

const blockersOf = tree => {
  if (tree.missing) return []

  if (tree.locked) return [`locked: ${tree.locked}`]

  const dirty = changes(tree.folder)

  if (dirty.length > 0) return [`${plural(dirty.length, 'uncommitted file')}`]

  const hidden = hiddenEntries(tree.folder)

  if (hidden.length > 0) {
    return [`${hidden.length} skip-worktree or assume-unchanged ${hidden.length === 1 ? 'entry' : 'entries'}`]
  }

  return usersOf(tree.folder)
}

const isRecent = tree => {
  if (tree.missing) return false

  const folder = git(['rev-parse', '--absolute-git-dir'], tree.folder)

  const times = ['HEAD', 'index', 'logs/HEAD']
    .map(name => path.join(folder, name)).filter(existsSync).map(file => statSync(file).mtimeMs)

  return Date.now() - Math.max(...times) < RECENT_HOURS * 3_600_000
}

const keptFolder = tree => {
  const folder = path.join(path.dirname(folderFor('x')), KEPT, (tree.branch ?? path.basename(tree.folder)).replaceAll('/', '-'))

  return existsSync(folder) ? `${folder}-${Date.now()}` : folder
}

const move = (from, to) => {
  mkdirSync(path.dirname(to), { recursive: true })

  try {
    renameSync(from, to)
  } catch (error) {
    if (error.code !== 'EXDEV') throw error

    // Another disk
    cpSync(from, to, { recursive: true, verbatimSymlinks: true })

    rmSync(from, { recursive: true })
  }
}

// Git deletes ignored files together with the folder, so files that exist nowhere else move out first.
const removeFolder = tree => {
  process.chdir(mainFolder())

  const only = tree.missing ? [] : onlyCopyFiles(tree.folder)
  const kept = keptFolder(tree)

  for (const file of only) move(path.join(tree.folder, file), path.join(kept, file))

  try {
    // Without --force, Git refuses if anything uncommitted appeared since the checks above.
    git(['worktree', 'remove', tree.folder])
  } catch (error) {
    for (const file of only) move(path.join(kept, file), path.join(tree.folder, file))

    rmSync(kept, { recursive: true, force: true })

    throw error
  }

  if (only.length > 0) {
    say(
      `Kept its ignored files in ${kept}:`, sample(only), 'Delete that folder if the project can generate them again.'
    )
  }

  const parent = path.dirname(tree.folder)

  if (path.basename(path.dirname(parent)) !== WORKTREES) return

  try {
    rmdirSync(parent)
  } catch {
    // Other tasks still have folders there.
  }
}

const removeBranch = (branch, tip) => {
  // Delete only if the branch still points at the commit that was proven to be merged.
  git(['update-ref', '-d', local(branch), tip])

  tryGit(['config', '--remove-section', `branch.${branch}`])

  appendFileSync(path.join(commonFolder(), 'task-removed.log'), `${new Date().toISOString()} ${tip} ${branch}\n`)
}

/* ---------- commands ---------- */

const release = name => {
  if (!name) return say(releaseBranch())

  if (!name.startsWith('release/')) throw new Stop('A release branch starts with release/, for example release/v1.2.0.')

  fetch()

  if (isReleased(name)) throw new Stop(`${name} is already released. Choose a higher version.`)

  if (!oid(local(name))) {
    const waiting = openReleases().filter(branch => !contains(`origin/${defaultBranch()}`, local(branch)))

    if (waiting.length > 0) {
      throw new Stop([
        'Finish this release before opening another one:',
        sample(waiting),
        `To keep using it, run: git task release ${waiting[0]}`
      ])
    }

    const base = [`origin/${name}`, `origin/${defaultBranch()}`, defaultBranch()].find(oid)

    git(['branch', '--no-track', name, base])

    say(`Opened ${name} from ${base}.`)
  }

  git(['config', 'task.release', name])

  say(`New tasks in this repository go into ${name}.`)
}

const start = (branch, { into }) => {
  if (!branch) throw new Stop('Name the branch, for example: git task start fix/short-title')

  if (!tryGit(['check-ref-format', '--branch', branch]).ok || isProtected(branch)) {
    throw new Stop(`${branch} can't be a task branch. Use a name such as feat/short-title or fix/short-title.`)
  }

  fetch()

  if (into && !oid(local(into))) throw new Stop(`${into} doesn't exist here.`)

  const target = into ?? releaseBranch()

  if (oid(local(branch))) throw new Stop(`${branch} already exists. Continue in its folder, or choose another name.`)

  const folder = folderFor(branch)

  if (existsSync(folder)) throw new Stop(`${folder} already exists. Choose another name.`)

  mkdirSync(path.dirname(folder), { recursive: true })

  inTurn(() => {
    git(['worktree', 'add', '--quiet', '--no-track', '-b', branch, folder, local(target)])

    git(['config', `branch.${branch}.taskinto`, target])

    git(['config', `branch.${branch}.taskstart`, oid(local(branch))])
  })

  say(`Task ${branch} is ready, from ${target}. Work only in this folder:`, folder)

  const remote = `origin/${target}`

  if (oid(remote) && !contains(local(target), remote)) {
    const missing = plural(count(`${target}..${remote}`), 'commit')

    say(`Note: ${remote} has ${missing} that ${target} doesn't have on this Mac.`)
  }

  if (existsSync(path.join(folder, 'package.json'))) say('Install its dependencies there first. The commit hooks need them.')

  const others = openTasks().filter(task => task.branch !== branch && task.files.size > 0)

  if (others.length > 0) {
    say(
      'Other open tasks. Stay out of their files, see git task status:', sample(others.map(task => `${task.branch}: ${plural(task.files.size, 'file')}`))
    )
  }
}

const audit = () => {
  const releaseName = releaseBranch()
  const home = defaultBranch()
  const findings = []
  const trees = worktrees()
  const tasks = path.dirname(folderFor('x'))

  if (trees[0].branch !== releaseName) findings.push(`Primary folder is on ${trees[0].branch ?? 'a detached commit'}. Expected ${releaseName}.`)

  for (const branch of branches()) {
    if (branch === releaseName || branch === home) continue

    const ahead = count(`${releaseName}..${branch}`)

    findings.push(`Branch ${branch} has ${plural(ahead, 'commit')} outside ${releaseName}.`)
  }

  for (const tree of trees) {
    if (!tree.main) findings.push(`Worktree ${tree.folder} (${tree.branch ?? tree.head}).`)

    if (tree.missing) continue

    const dirty = git(['status', '--porcelain', '--untracked-files=normal'], tree.folder)
    const hidden = hiddenEntries(tree.folder)

    if (dirty) findings.push(`Uncommitted work in ${tree.folder}.`)

    if (hidden.length) findings.push(`Hidden index entries in ${tree.folder}: ${hidden.length}.`)
  }

  const stashes = git(['stash', 'list', '--format=%gd']).split('\n').filter(Boolean)
  const refs = git(['for-each-ref', '--format=%(refname)', 'refs/backup', 'refs/backups', 'refs/snapshots'])

  if (stashes.length) findings.push(`Stashes: ${stashes.length}.`)

  if (refs) findings.push(`Backup or snapshot refs: ${refs.replaceAll('\n', ', ')}.`)

  if (existsSync(tasks)) {
    for (const entry of readdirSync(tasks)) {
      const folder = path.join(tasks, entry)

      if (trees.some(tree => tree.folder === folder)) continue

      if (entry === KEPT && statSync(folder).isDirectory() && !readdirSync(folder).length) continue

      findings.push(`Review leftover path ${folder}.`)
    }
  }

  if (findings.length) throw new Stop(['Review before handoff:', ...findings])

  say(`Clean on ${releaseName}. No outstanding tasks or saved changes found.`)
}

const status = () => {
  const target = releaseBranch()
  const trees = worktrees()
  const home = trees.find(tree => tree.branch === target)
  const loose = home && !home.missing ? changes(home.folder) : []
  const tasks = openTasks()

  say(`Release branch: ${target}${home ? ` in ${home.folder}` : ', not checked out'}`)

  if (loose.length > 0) say(`Uncommitted there: ${plural(loose.length, 'file')}`)

  say(tasks.length > 0 ? 'Open tasks:' : 'No open tasks.')

  for (const { branch, tree, files } of tasks) {
    const into = targetOf(branch)
    const waiting = count(`${into}..${branch}`)

    const details = [
      waiting > 0 ? `${plural(waiting, 'commit')} to merge into ${into}` : `nothing to merge into ${into}`,
      plural(files.size, 'changed file'),
      ...tree ? blockersOf(tree) : ['no folder']
    ]

    say(`  ${branch}: ${details.join(', ')}`)
  }

  const shared = overlaps([
    ...tasks.map(task => ({ name: task.branch, files: task.files })),
    { name: `uncommitted on ${target}`, files: new Set(loose) }
  ])

  if (shared.length > 0) {
    say('Changed in more than one place:', sample(shared.map(([file, names]) => `${file}: ${names.join(', ')}`), 15))
  }

  const stashes = tryGit(['stash', 'list']).out.split('\n').filter(Boolean)

  if (stashes.length > 0) say(`Stashes: ${stashes.length}. Nothing here removes them.`)
}

const mergeRelease = (tree, branch, target) => {
  const behind = count(`${branch}..${target}`)

  if (behind === 0) return false

  const merged = run('git', ['merge', '--no-edit', target], { cwd: tree.folder })

  if (merged.ok) {
    say(`Merged ${plural(behind, 'new commit')} from ${target} into ${branch}.`)

    return true
  }

  const conflicts = list(tryGit(['diff', '--name-only', '--diff-filter=U', '-z'], tree.folder).out)

  if (conflicts.length === 0) {
    throw new Stop([`Git could not merge ${target} into ${branch}:`, merged.err || merged.out.trim()])
  }

  throw new Stop([
    `${target} and ${branch} changed the same lines. Nothing landed.`,
    sample(conflicts, 20),
    `Resolve them in ${tree.folder} and keep what both sides wanted.`,
    'Commit, check the result, then run git task finish again.'
  ], 2)
}

const land = (branch, target, tip) => {
  const before = oid(local(target))
  const home = worktrees().find(tree => tree.branch === target && !tree.missing)

  if (oid(local(branch)) !== tip) throw new Stop(`${branch} moved after the check. Nothing landed. Run git task finish again.`)

  if (!contains(local(branch), before)) return false

  if (home) {
    // Git keeps every uncommitted file there, and refuses if the merge would touch one of them.
    const moved = run('git', ['merge', '--ff-only', '--quiet', tip], { cwd: home.folder })

    if (!moved.ok) {
      throw new Stop([
        `Nothing landed. ${home.folder} can't move to the new commit:`,
        moved.err || moved.out.trim(),
        `The task is safe in ${branch}. If those files belong to someone else, wait for them.`
      ])
    }
  } else {
    git(['update-ref', local(target), tip, before])
  }

  if (!contains(local(target), tip)) throw new Stop(`${target} does not contain ${branch}. Nothing was removed.`)

  return true
}

const tidy = (branch, tree, target) => {
  const tip = oid(local(branch))

  // Ordinary Git commits and post-merge hooks can advance the task outside the task lock.
  if (!tip || !contains(local(target), tip)) {
    return say(`Kept ${branch}: ${target} does not contain its latest commit. Run git task finish again.`)
  }

  if (tree?.main) {
    const taken = worktrees().find(item => item.branch === target)

    if (taken || tip !== oid(local(target))) {
      return say(`Kept ${branch}: it is checked out in the main folder ${tree.folder}.`)
    }

    // Both branches are the same commit, so no file changes.
    git(['switch', '--quiet', target], tree.folder)

    say(`The main folder is on ${target} now.`)
  } else if (tree) {
    const blockers = blockersOf(tree)

    if (blockers.length > 0) {
      return say(
        `Kept the folder and branch: ${blockers.join(', ')}.`, `When that is solved, run: git task clean ${branch} --apply`
      )
    }

    removeFolder(tree)
  }

  removeBranch(branch, tip)

  if (oid(`refs/remotes/origin/${branch}`)) say(`GitHub still has its own copy of ${branch}.`)

  say(`Removed ${tree && !tree.main ? 'the folder and ' : ''}the branch ${branch}.`, ...tree && !tree.main ? [`Continue in ${mainFolder()}`] : [])
}

// What lands is exactly what was checked: the release only moves to a commit that already contains it.
const landChecked = (branch, tree, target, check) => {
  const moved = mergeRelease(tree, branch, target)
  const tip = oid(local(branch))

  if (check) {
    say(`Checking: ${check}`)

    if (!run(check, [], { cwd: tree.folder, shell: true, stdio: 'inherit' }).ok) {
      throw new Stop(`The check failed, so nothing landed. Fix it in ${tree.folder} and run git task finish again.`)
    }
  } else if (moved) {
    throw new Stop([
      'Other work landed since this task started, and it is merged into the task now.',
      `Check the result in ${tree.folder}, then run git task finish again.`
    ], 3)
  }

  const head = tryGit(['rev-parse', '-q', '--verify', 'HEAD^{commit}'], tree.folder).out.trim()
  const current = tryGit(['symbolic-ref', '-q', '--short', 'HEAD'], tree.folder).out.trim()

  if (oid(local(branch)) !== tip || head !== tip || current !== branch) {
    throw new Stop(`The check changed the commit of ${branch} in ${tree.folder}, so nothing landed. Run git task finish again.`)
  }

  const dirty = changes(tree.folder)
  const hidden = hiddenEntries(tree.folder)

  if (dirty.length > 0 || hidden.length > 0) {
    throw new Stop([
      `The check left ${tree.folder} with uncommitted or hidden changes, so nothing landed:`,
      sample([...dirty, ...hidden]),
      'Commit what belongs to the task or remove what the check created, then run git task finish again.'
    ])
  }

  return inTurn(() => land(branch, target, tip))
}

const finish = (name, { check }) => {
  const trees = worktrees()
  const root = realpathSync(git(['rev-parse', '--show-toplevel']))
  const here = trees.find(tree => !tree.missing && realpathSync(tree.folder) === root)
  const branch = name ?? here?.branch

  if (!branch) throw new Stop('This folder is not on a branch. Create one first: git switch -c fix/short-title')

  if (isProtected(branch)) {
    throw new Stop(`${branch} is not a task. Run this in the task's folder, or name the task branch.`)
  }

  if (!oid(local(branch))) throw new Stop(`${branch} doesn't exist here.`)

  const target = targetOf(branch)
  let tree = trees.find(item => item.branch === branch)

  if (tree?.missing) {
    throw new Stop([
      `The folder of ${branch} is gone: ${tree.folder}`,
      `Its commits are safe. Run git worktree prune, then git task finish ${branch}`
    ])
  }

  if (tree) {
    const dirty = changes(tree.folder)

    if (dirty.length > 0) {
      throw new Stop([
        `${branch} has ${plural(dirty.length, 'uncommitted file')} in ${tree.folder}:`,
        sample(dirty),
        'Commit what belongs to the task first.'
      ])
    }

    if (tryGit(['rev-parse', '-q', '--verify', 'MERGE_HEAD'], tree.folder).ok) {
      throw new Stop(`A merge is still open in ${tree.folder}. Commit it first.`)
    }
  }

  const waiting = count(`${target}..${branch}`)

  if (waiting > 0) {
    if (!tree) {
      const folder = folderFor(branch)

      mkdirSync(path.dirname(folder), { recursive: true })

      inTurn(() => git(['worktree', 'add', '--quiet', folder, branch]))

      tree = { folder, branch, head: oid(local(branch)) }

      say(`Opened ${branch} in ${folder}`)
    }

    // Each round means that another task landed during the check, so this one is checked again on top of it.
    while (!landChecked(branch, tree, target, check)) say(`${target} moved during the check. Trying again.`)

    say(`Merged ${branch} into ${target}: ${plural(waiting, 'commit')}. Nothing was pushed.`)
  } else {
    say(`${target} already has everything from ${branch}.`)
  }

  inTurn(() => tidy(branch, tree, target))
}

const describe = ({ name, holder, tree }) => {
  const folder = tree?.missing ? 'its missing folder' : `the folder ${tree?.folder}`
  const only = tree && !tree.missing ? onlyCopyFiles(tree.folder) : []
  const saved = only.length > 0 ? `. ${plural(only.length, 'ignored item')} will move to ${KEPT}: ${only.slice(0, 4).join(', ')}` : ''

  return `  ${name}: all in ${holder}${tree ? `, with ${folder}` : ''}${saved}`
}

const clean = (names, { apply }) => {
  const trees = worktrees()
  const keep = []
  const remove = []
  const home = defaultBranch()

  for (const name of names) {
    if (!oid(local(name)) && !trees.some(tree => tree.folder === name)) {
      throw new Stop(`${name} is not a branch or a task folder here.`)
    }
  }

  const current = new Set([home, config('task.release'), ...openReleases()])
  const merged = [...current, `origin/${home}`].filter(ref => ref && oid(ref))

  const judge = (item, commit) => {
    const { branch, tree } = item
    const named = names.includes(branch) || names.includes(tree?.folder)
    const holder = merged.find(ref => contains(ref, commit))

    if (!holder) return `not merged, ${plural(count(commit, ...merged.map(ref => `^${ref}`)), 'commit')} only there`

    if (tree?.main) return 'checked out in the main folder'

    if (branch && !named && config(`branch.${branch}.taskstart`) === commit) return 'just started, nothing committed yet'

    const blockers = tree ? blockersOf(tree) : []

    if (blockers.length > 0) return blockers.join(', ')

    if (tree && !named && isRecent(tree)) return `used in the last ${RECENT_HOURS} hours`

    item.holder = holder
  }

  const items = [
    ...branches().filter(branch => !current.has(branch) && branch !== 'main' && branch !== 'master')
      .map(branch => ({ branch, name: branch, tree: trees.find(tree => tree.branch === branch) })),
    ...trees.filter(tree => !tree.main && !tree.branch).map(tree => ({ name: tree.folder, tree }))
  ].filter(item => names.length === 0 || names.includes(item.branch) || names.includes(item.tree?.folder))

  for (const item of items) {
    item.tip = item.branch ? oid(local(item.branch)) : item.tree.head

    const reason = judge(item, item.tip)

    if (reason) keep.push(`${item.name}: ${reason}`)
    else remove.push(item)
  }

  if (remove.length > 0) say(apply ? 'Removing:' : 'Finished, safe to remove:', ...remove.map(describe))

  if (keep.length > 0) say('Kept:', ...keep.map(line => `  ${line}`))

  if (items.length === 0) say('Nothing to clean.')

  if (!apply) return remove.length > 0 ? say('Nothing was removed. Run it again with --apply to remove the first list.') : undefined

  inTurn(() => {
    for (const item of remove) {
      if (item.tree) removeFolder(item.tree)

      if (item.branch) removeBranch(item.branch, item.tip)
    }
  })

  say(`Removed ${remove.length}.`)
}

/* ---------- entry ---------- */

const parse = args => {
  const words = []
  const options = {}

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]

    if (arg === '--apply') options.apply = true
    else if (arg === '--into' || arg === '--check') {
      options[arg.slice(2)] = args[index += 1]

      if (!args[index]) throw new Stop(`${arg} needs a value.`)
    } else if (arg.startsWith('-')) throw new Stop(`Unknown option ${arg}.\n\n${HELP}`)
    else words.push(arg)
  }

  return { words, options }
}

const main = () => {
  const [command, ...rest] = process.argv.slice(2)

  if (!command || ['help', '--help', '-h'].includes(command)) return say(HELP)

  const { words, options } = parse(rest)

  if (!tryGit(['rev-parse', '--git-dir']).ok) throw new Stop('Run this inside a repository.')

  const commands = {
    audit,
    release: () => release(words[0]),
    start: () => start(words[0], options),
    status,
    finish: () => finish(words[0], options),
    clean: () => clean(words, options)
  }

  if (!commands[command]) throw new Stop(`Unknown command ${command}.\n\n${HELP}`)

  commands[command]()
}

try {
  main()
} catch (error) {
  if (!(error instanceof Stop)) throw error

  console.error(error.message)

  process.exitCode = error.code
}
