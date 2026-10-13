import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import {
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  unlink,
  writeFile
} from 'node:fs/promises'
import { dirname, isAbsolute, join, parse, resolve, sep } from 'node:path'

import { z } from 'zod'

import { getStandard, readCatalog } from './catalog.js'

export type Agent = 'codex' | 'claude'

const start = '<!-- santi020k-way:start -->'
const end = '<!-- santi020k-way:end -->'
const maximumInstructionBytes = 1_048_576
// JSON can escape each original byte into six ASCII bytes, plus receipt metadata.
const maximumReceiptBytes = maximumInstructionBytes * 6 + 4096
const digest = (value: string) => createHash('sha256').update(value).digest('hex')

const receiptSchema = z.object({
  id: z.uuid(),
  agent: z.enum(['codex', 'claude']),
  before: z.string().refine(value => Buffer.byteLength(value) <= maximumInstructionBytes, 'Backup instructions exceed the supported 1 MiB size.').nullable(),
  afterHash: z.string().regex(/^[a-f0-9]{64}$/u),
  createdAt: z.iso.datetime(),
  mode: z.number().int().min(0).max(0o777)
})

export interface Plan {
  agent: Agent
  home: string
  target: string
  before: string | null
  after: string | null
  approval: string
  changed: boolean
  references: Record<string, string>
  mode: number
}

export interface BackupSummary {
  id: string
  createdAt: string
  canRollback: boolean
}

const missing = (error: unknown): boolean => error instanceof Error && 'code' in error && error.code === 'ENOENT'

const ensureSafePath = async (path: string): Promise<void> => {
  const absolute = resolve(path)
  const root = parse(absolute).root
  let current = root

  for (const part of absolute.slice(root.length).split(sep).filter(Boolean)) {
    current = join(current, part)

    try {
      const stat = await lstat(current)

      if (stat.isSymbolicLink())
        throw new Error(
          'Refusing a symlink in the setup path. Choose a physical directory.'
        )
    } catch (error) {
      if (!missing(error)) throw error
    }
  }
}

const decodeUtf8 = (bytes: Uint8Array): string => {
  try {
    // Preserve a UTF-8 BOM as content so setup and rollback round-trip every byte.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch (error) {
    throw new Error('Way files must contain valid UTF-8. No instruction write was performed.', { cause: error })
  }
}

const readReceipt = async (path: string, id: string): Promise<z.infer<typeof receiptSchema>> => {
  await ensureSafePath(path)

  const information = await lstat(path)

  if (!information.isFile() || information.size > maximumReceiptBytes)
    throw new Error('Backup receipt must be a regular file within the supported size.')

  try {
    const input: unknown = JSON.parse(decodeUtf8(await readFile(path)))
    const receipt = receiptSchema.parse(input)

    if (receipt.id !== id) throw new Error('Mismatched backup identity.')

    return receipt
  } catch {
    // Parser diagnostics can quote private instruction text. Never forward them.
    throw new Error(`Backup ${id} is invalid. Inspect its private receipt before retrying.`)
  }
}

const readTarget = async (
  path: string
): Promise<{ content: string | null, mode: number }> => {
  await ensureSafePath(path)

  try {
    const stat = await lstat(path)

    if (!stat.isFile())
      throw new Error('The instruction target must be a regular file.')

    if (stat.size > maximumInstructionBytes)
      throw new Error(
        'The existing instructions exceed the supported 1 MiB size.'
      )

    return { content: decodeUtf8(await readFile(path)), mode: stat.mode & 0o777 }
  } catch (error) {
    if (missing(error)) return { content: null, mode: 0o600 }

    throw error
  }
}

const managedContent = (text: string, block: string): string => {
  const starts = text.split(start).length - 1
  const ends = text.split(end).length - 1

  if (starts === 0 && ends === 0)
    return `${text}${text && !text.endsWith('\n') ? '\n' : ''}${text ? '\n' : ''}${block}\n`

  if (starts !== 1 || ends !== 1 || text.indexOf(start) >= text.indexOf(end))
    throw new Error(
      'Malformed or duplicate Way markers; review the existing file first.'
    )

  const old = text.slice(text.indexOf(start) + start.length, text.indexOf(end))

  const match = /^\n<!-- content-sha256: ([a-f0-9]{64}) -->\n([\s\S]*)$/u.exec(
    old
  )

  if (!match?.[1] || match[2] === undefined || digest(match[2]) !== match[1])
    throw new Error(
      'The managed instructions were edited. Move personal additions outside the Way block before updating.'
    )

  return (
    text.slice(0, text.indexOf(start)) +
    block +
    text.slice(text.indexOf(end) + end.length)
  )
}

const makePlan = (
  agent: Agent,
  home: string,
  before: string | null,
  after: string | null,
  references: Record<string, string>,
  mode: number
): Plan => {
  const target = join(home, agent === 'codex' ? 'AGENTS.md' : 'CLAUDE.md')

  return {
    agent,
    home,
    target,
    before,
    after,
    references,
    mode,
    changed: before !== after,
    approval: digest(
      JSON.stringify({ agent, home, before, after, references, mode })
    )
  }
}

export const planSetup = async (
  agent: Agent,
  directory: string
): Promise<Plan> => {
  if (!isAbsolute(directory))
    throw new Error('Agent home must be an absolute path.')

  const home = resolve(directory)

  const current = await readTarget(
    join(home, agent === 'codex' ? 'AGENTS.md' : 'CLAUDE.md')
  )

  const catalog = readCatalog()
  const referenceDirectory = join(home, 'way', 'versions', catalog.hash)

  const references = Object.fromEntries(
    catalog.entries.map(entry => [
      join(referenceDirectory, `${entry.id}.md`),
      entry.content
    ])
  )

  const body = `# The santi020k Way\n\n${getStandard('core', catalog).content}\n\n## Local references\n\n${catalog.entries
    .filter(entry => entry.id !== 'core')
    .map(
      entry => `- ${entry.title}: ${join(referenceDirectory, `${entry.id}.md`)}`
    )
    .join('\n')}\n`

  const block = `${start}\n<!-- content-sha256: ${digest(body)} -->\n${body}${end}`
  const after = managedContent(current.content ?? '', block)

  if (Buffer.byteLength(after) > maximumInstructionBytes)
    throw new Error(
      'The proposed instructions exceed the supported 1 MiB size. Shorten personal guidance before installing.'
    )

  return makePlan(
    agent, home, current.content, after, references, current.mode
  )
}

const atomicWrite = async (
  path: string,
  text: string,
  mode: number
): Promise<void> => {
  await ensureSafePath(path)

  const temp = join(dirname(path), `.way-${randomUUID()}.tmp`)
  const file = await open(temp, 'wx', mode)
  let committed = false

  try {
    try {
      await file.writeFile(text)

      // Creation applies the process umask; replacement must retain the original mode.
      await file.chmod(mode)
    } finally {
      await file.close()
    }

    await ensureSafePath(path)

    await rename(temp, path)

    committed = true
  } finally {
    // After rename the temporary path no longer belongs to this operation.
    if (!committed)
      await unlink(temp).catch((error: unknown) => {
        if (!missing(error)) throw error
      })
  }
}

const withLock = async <T>(
  home: string,
  action: () => Promise<T>
): Promise<T> => {
  if (!isAbsolute(home)) throw new Error('Agent home must be an absolute path.')

  await ensureSafePath(home)

  await mkdir(home, { recursive: true, mode: 0o700 })

  const lockPath = join(home, '.way-setup.lock')

  const lock = await open(
    lockPath, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600
  )

  try {
    return await action()
  } finally {
    await lock.close()

    await unlink(lockPath)
  }
}

export const applySetup = async (
  agent: Agent,
  home: string,
  approval: string
): Promise<{ changed: boolean, backup?: string }> => withLock(home, async () => {
  const plan = await planSetup(agent, home)

  if (approval !== plan.approval)
    throw new Error(
      'The preview changed. Run setup again and review the new approval hash.'
    )

  for (const [path, content] of Object.entries(plan.references)) {
    await ensureSafePath(path)

    await mkdir(dirname(path), { recursive: true, mode: 0o700 })

    try {
      await writeFile(path, content, { flag: 'wx', mode: 0o600 })
    } catch (error) {
      if (!(
        error instanceof Error &&
        'code' in error &&
        error.code === 'EEXIST'
      ))
        throw error

      const information = await lstat(path)

      if (!information.isFile() || information.size !== Buffer.byteLength(content))
        throw new Error(
          'An immutable reference is not a regular file with the expected size. Restore it before updating.', { cause: error }
        )

      if (!(await readFile(path)).equals(Buffer.from(content)))
        throw new Error(
          'An immutable reference was modified. Restore it before updating.', { cause: error }
        )
    }
  }

  if (!plan.changed) return { changed: false }

  const id = randomUUID()
  const backups = join(plan.home, 'way', 'backups')

  await ensureSafePath(backups)

  await mkdir(backups, { recursive: true, mode: 0o700 })

  const receipt = {
    id,
    agent,
    before: plan.before,
    afterHash: digest(plan.after ?? ''),
    mode: plan.mode,
    createdAt: new Date().toISOString()
  }

  const receiptPath = join(backups, `${id}.json`)
  const file = await open(receiptPath, 'wx', 0o600)

  try {
    try {
      await file.writeFile(JSON.stringify(receipt))
    } finally {
      await file.close()
    }

    const current = await readTarget(plan.target)

    if (current.content !== plan.before)
      throw new Error(
        'Instructions changed during setup. No target write was performed; review the new preview.'
      )

    await atomicWrite(plan.target, plan.after ?? '', plan.mode)
  } catch (error) {
    // atomicWrite cannot throw after committing the target. Keep crash recovery receipts,
    // but remove this operation's receipt when its instruction write never happened.
    try {
      await unlink(receiptPath)
    } catch (cleanupError) {
      if (!missing(cleanupError)) {
        const message = `Setup did not replace instructions, but backup ${id} could not be removed. ` +
          'Inspect its private receipt before retrying.'

        throw new AggregateError([error, cleanupError], message, { cause: cleanupError })
      }
    }

    throw error
  }

  return { changed: true, backup: id }
})

export const planRollback = async (
  agent: Agent,
  directory: string,
  id: string
): Promise<Plan> => {
  z.uuid().parse(id)

  if (!isAbsolute(directory))
    throw new Error('Agent home must be an absolute path.')

  const home = resolve(directory)
  const receiptPath = join(home, 'way', 'backups', `${id}.json`)
  const receipt = await readReceipt(receiptPath, id)

  if (receipt.agent !== agent)
    throw new Error('Backup does not match the requested agent.')

  const target = join(home, agent === 'codex' ? 'AGENTS.md' : 'CLAUDE.md')
  const current = await readTarget(target)

  if (current.content === null || digest(current.content) !== receipt.afterHash)
    throw new Error(
      'Instructions changed after installation. Rollback would overwrite later edits; review them first.'
    )

  return makePlan(
    agent, home, current.content, receipt.before, {}, receipt.mode
  )
}

export const applyRollback = async (
  agent: Agent,
  home: string,
  id: string,
  approval: string
): Promise<void> => {
  await withLock(home, async () => {
    const plan = await planRollback(agent, home, id)

    if (plan.approval !== approval)
      throw new Error('The rollback preview changed. Review a new preview.')

    if (plan.after === null) await unlink(plan.target)
    else await atomicWrite(plan.target, plan.after, plan.mode)
  })
}

export const listBackups = async (
  agent: Agent,
  directory: string
): Promise<BackupSummary[]> => {
  if (!isAbsolute(directory))
    throw new Error('Agent home must be an absolute path.')

  const home = resolve(directory)
  const backups = join(home, 'way', 'backups')

  await ensureSafePath(backups)

  const current = await readTarget(
    join(home, agent === 'codex' ? 'AGENTS.md' : 'CLAUDE.md')
  )

  const currentHash = current.content === null ? null : digest(current.content)
  let files: string[]

  try {
    files = await readdir(backups)
  } catch (error) {
    if (missing(error)) return []

    throw error
  }

  const summaries: BackupSummary[] = []

  for (const file of files) {
    if (!file.endsWith('.json')) continue

    const id = file.slice(0, -5)

    if (!z.uuid().safeParse(id).success) continue

    const receipt = await readReceipt(join(backups, file), id)

    if (receipt.agent !== agent) continue

    summaries.push({
      id,
      createdAt: receipt.createdAt,
      canRollback: currentHash === receipt.afterHash
    })
  }

  return summaries.sort((left, right) => {
    const chronology = Date.parse(right.createdAt) - Date.parse(left.createdAt)

    return chronology || left.id.localeCompare(right.id)
  })
}
