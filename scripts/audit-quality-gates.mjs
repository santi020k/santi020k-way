import { access, readdir, readFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { auditRepository } from '../.agents/skills/enforce-quality-gates/scripts/audit-eslint-commands.mjs'

const projectDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const projectsDirectory = resolve(projectDirectory, '..')
const policyMarker = '<!-- santi020k-quality-policy:start -->'

const pathExists = async filePath => {
  try {
    await access(filePath)

    return true
  } catch {
    return false
  }
}

const entries = await readdir(projectsDirectory, { withFileTypes: true })
const candidates = entries
  .filter(entry => entry.isDirectory())
  .map(entry => join(projectsDirectory, entry.name))

const gitChecks = await Promise.all(
  candidates.map(repository => pathExists(join(repository, '.git')))
)

const repositories = candidates.filter((_, index) => gitChecks[index])

repositories.sort((left, right) => basename(left).localeCompare(basename(right)))

const hasPolicyMarker = async repository => {
  const agentsPath = join(repository, 'AGENTS.md')

  return (await pathExists(agentsPath)) &&
    (await readFile(agentsPath, 'utf8')).includes(policyMarker)
}

const audits = await Promise.all(
  repositories.map(async repository => {
    const [hasPolicy, eslintFindings] = await Promise.all([
      hasPolicyMarker(repository),
      auditRepository(repository)
    ])

    return { repository, hasPolicy, eslintFindings }
  })
)

let issueCount = 0

console.log('| Repository | AGENTS.md | ESLint commands |')

console.log('| --- | --- | --- |')

for (const { repository, hasPolicy, eslintFindings } of audits) {
  issueCount += Number(!hasPolicy) + eslintFindings.length

  console.log(
    `| \`${basename(repository)}\` | ${hasPolicy ? 'ready' : 'missing policy'} | ${
      eslintFindings.length === 0 ?
        'ready' :
        `${eslintFindings.length} issue(s)`
    } |`
  )

  for (const finding of eslintFindings) {
    console.error(
      `${basename(repository)}/${finding.file} (${finding.location}): ${finding.issue}`
    )
  }
}

if (issueCount > 0) {
  console.error(`\nFound ${issueCount} quality gate issue(s).`)

  process.exitCode = 1
}
