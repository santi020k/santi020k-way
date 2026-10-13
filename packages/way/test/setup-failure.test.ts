import assert from 'node:assert/strict'
import fs, { type FileHandle } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join, sep } from 'node:path'
import { test, type TestContext } from 'node:test'

import { applySetup, listBackups, planSetup } from '../dist/setup.js'

const fixture = async (t: TestContext) => {
  const home = await fs.mkdtemp(join(await fs.realpath(tmpdir()), 'way-setup-failure-'))
  const target = join(home, 'AGENTS.md')
  const before = 'Preserve my personal instructions.\n'

  await fs.writeFile(target, before)

  t.after(async () => {
    t.mock.restoreAll()

    syncBuiltinESMExports()

    await fs.rm(home, { recursive: true, force: true })
  })

  return { home, target, before, plan: await planSetup('codex', home) }
}

const interceptReceipt = (t: TestContext, home: string, intercept: (file: FileHandle) => void) => {
  const open = fs.open

  t.mock.method(fs, 'open', async (...args: Parameters<typeof fs.open>) => {
    const file = await open(...args)

    if (typeof args[0] === 'string' && args[0].startsWith(join(home, 'way', 'backups') + sep))
      intercept(file)

    return file
  })

  syncBuiltinESMExports()
}

await test('failed replacement removes its receipt and temporary file while preserving earlier backups', async t => {
  const { home, target, before, plan } = await fixture(t)
  const claude = await planSetup('claude', home)
  const previous = await applySetup('claude', home, claude.approval)
  const rename = fs.rename

  t.mock.method(fs, 'rename', async (...args: Parameters<typeof fs.rename>) => {
    if (args[1] === target) throw new Error('Injected replacement failure')

    await rename(...args)
  })

  syncBuiltinESMExports()

  await assert.rejects(applySetup('codex', home, plan.approval), /Injected replacement failure/u)

  assert.equal(await fs.readFile(target, 'utf8'), before)

  assert.deepEqual(await listBackups('codex', home), [])

  assert.equal((await listBackups('claude', home))[0]?.id, previous.backup)

  assert.ok(!(await fs.readdir(home)).some(name => name.startsWith('.way-')))
})

await test('the final overwrite check preserves an edit made after receipt creation and removes the aborted receipt', async t => {
  const { home, target, plan } = await fixture(t)
  const externalEdit = 'A newer instruction from another editor.\n'

  interceptReceipt(t, home, file => {
    const write = file.writeFile.bind(file)

    t.mock.method(file, 'writeFile', async (...args: Parameters<typeof file.writeFile>) => {
      await write(...args)

      await fs.writeFile(target, externalEdit)
    })
  })

  await assert.rejects(applySetup('codex', home, plan.approval), /Instructions changed during setup/u)

  assert.equal(await fs.readFile(target, 'utf8'), externalEdit)

  assert.deepEqual(await listBackups('codex', home), [])
})

await test('a partial receipt write is removed before it can poison backup discovery', async t => {
  const { home, target, before, plan } = await fixture(t)

  interceptReceipt(t, home, file => {
    const write = file.writeFile.bind(file)

    t.mock.method(file, 'writeFile', async () => {
      await write('{"incomplete":')

      throw new Error('Injected disk write failure')
    })
  })

  await assert.rejects(applySetup('codex', home, plan.approval), /Injected disk write failure/u)

  assert.equal(await fs.readFile(target, 'utf8'), before)

  assert.deepEqual(await listBackups('codex', home), [])
})

await test('a successful replacement retains its receipt without attempting cleanup of a moved temporary path', async t => {
  const { home, target, plan } = await fixture(t)
  const unlink = fs.unlink

  t.mock.method(fs, 'unlink', async (...args: Parameters<typeof fs.unlink>) => {
    if (typeof args[0] === 'string' && /^\.way-.*\.tmp$/u.test(basename(args[0])))
      throw new Error('Unexpected post-commit temporary cleanup')

    await unlink(...args)
  })

  syncBuiltinESMExports()

  const installed = await applySetup('codex', home, plan.approval)

  assert.equal(await fs.readFile(target, 'utf8'), plan.after)

  assert.equal((await listBackups('codex', home))[0]?.id, installed.backup)

  assert.equal((await listBackups('codex', home))[0]?.canRollback, true)
})

await test('failed receipt cleanup reports its identity and preserves the untouched target', async t => {
  const { home, target, before, plan } = await fixture(t)
  const unlink = fs.unlink
  const rename = fs.rename

  t.mock.method(fs, 'rename', async (...args: Parameters<typeof fs.rename>) => {
    if (args[1] === target) throw new Error('Injected replacement failure')

    await rename(...args)
  })

  t.mock.method(fs, 'unlink', async (...args: Parameters<typeof fs.unlink>) => {
    if (typeof args[0] === 'string' && args[0].startsWith(join(home, 'way', 'backups') + sep))
      throw new Error('Injected receipt cleanup failure')

    await unlink(...args)
  })

  syncBuiltinESMExports()

  await assert.rejects(applySetup('codex', home, plan.approval), (error: unknown) => {
    assert.ok(error instanceof AggregateError)

    assert.match(error.message, /Setup did not replace instructions, but backup [a-f\d-]+ could not be removed/u)

    assert.ok(!error.message.includes(before.trim()))

    return true
  })

  assert.equal(await fs.readFile(target, 'utf8'), before)

  const backups = await listBackups('codex', home)

  assert.equal(backups.length, 1)

  assert.equal(backups[0]?.canRollback, false)

  await assert.rejects(fs.stat(join(home, '.way-setup.lock')), { code: 'ENOENT' })
})

await test('exclusive receipt creation failure never removes a file owned by another operation', async t => {
  const { home, target, before, plan } = await fixture(t)
  const open = fs.open
  let occupied: string | undefined

  t.mock.method(fs, 'open', async (...args: Parameters<typeof fs.open>) => {
    if (typeof args[0] === 'string' && args[0].startsWith(join(home, 'way', 'backups') + sep)) {
      occupied = args[0]

      await fs.writeFile(occupied, 'Unrelated receipt content', { flag: 'wx' })
    }

    return open(...args)
  })

  syncBuiltinESMExports()

  await assert.rejects(applySetup('codex', home, plan.approval), { code: 'EEXIST' })

  assert.ok(occupied)

  assert.equal(await fs.readFile(occupied, 'utf8'), 'Unrelated receipt content')

  assert.equal(await fs.readFile(target, 'utf8'), before)
})
