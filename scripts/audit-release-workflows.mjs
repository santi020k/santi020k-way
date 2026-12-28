import { access, readdir, readFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parse } from 'yaml'

import { classifyReleaseFamilies } from './lib/release-families.mjs'

const projectDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const projectsDirectory = resolve(projectDirectory, '..')
const checkMode = process.argv.includes('--check')

const pathExists = async filePath => {
  try {
    await access(filePath)

    return true
  } catch {
    return false
  }
}

const readWorkflowFiles = async repositoryDirectory => {
  const workflowsDirectory = join(repositoryDirectory, '.github', 'workflows')

  if (!(await pathExists(workflowsDirectory))) return []

  const workflowNames = await readdir(workflowsDirectory)

  const workflowPaths = workflowNames
    .filter(
      workflowName => workflowName.endsWith('.yml') || workflowName.endsWith('.yaml')
    )
    .map(workflowName => join(workflowsDirectory, workflowName))

  return Promise.all(
    workflowPaths.map(async workflowPath => ({
      path: workflowPath,
      content: await readFile(workflowPath, 'utf8')
    }))
  )
}

const getDocumentedGitHubToken = async repositoryDirectory => {
  const environmentExamplePath = join(repositoryDirectory, '.env.example')

  if (!(await pathExists(environmentExamplePath))) return undefined

  const environmentExample = await readFile(environmentExamplePath, 'utf8')
  const tokenNames = ['CHANGESETS_TOKEN', 'GH_TOKEN', 'PA_TOKEN']

  return tokenNames.find(tokenName => environmentExample.includes(`${tokenName}=`))
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)

const changesetsSteps = workflow => {
  /** @type {unknown} */
  let document

  try {
    document = parse(workflow.content, { maxAliasCount: 100 })
  } catch {
    throw new Error(`Cannot audit invalid workflow YAML: ${workflow.path}`)
  }

  const jobs = isRecord(document) && isRecord(document.jobs) ? Object.values(document.jobs) : []

  return jobs.flatMap(job =>
    isRecord(job) && Array.isArray(job.steps) ?
      job.steps.filter(step => isRecord(step) &&
        typeof step.uses === 'string' && step.uses.startsWith('changesets/action@')) :
      [])
}

const getChangesetsIssues = (workflows, documentedGitHubToken) => {
  const changesetsWorkflows = workflows.map(workflow => ({
    ...workflow,
    steps: changesetsSteps(workflow)
  })).filter(workflow => workflow.steps.length > 0)

  if (changesetsWorkflows.length === 0) return []

  const expectedToken = documentedGitHubToken ?
    `secrets.${documentedGitHubToken} || github.token` :
    'GITHUB_TOKEN: ${{ github.token }}'

  const combinedChangesetsWorkflows = changesetsWorkflows
    .map(workflow => workflow.content)
    .join('\n')

  const publishingWorkflows = changesetsWorkflows.filter(workflow => workflow.content.includes('publish:'))
  const issues = []

  if (!combinedChangesetsWorkflows.includes('pull-requests: write')) {
    issues.push('release PR permission')
  }

  if (changesetsWorkflows.some(workflow => workflow.steps.some(step => {
    if (!isRecord(step) || !isRecord(step.with)) return true

    return !['version', 'version-script'].some(key => {
      const command = step.with[key]

      return typeof command === 'string' && command.trim().length > 0
    })
  }))) {
    issues.push('version command')
  }

  if (!combinedChangesetsWorkflows.includes(expectedToken)) {
    issues.push('documented automation token')
  }

  for (const publishingWorkflow of publishingWorkflows) {
    if (!publishingWorkflow.content.includes('cancel-in-progress: false')) {
      issues.push('non-cancelling publish concurrency')
    }

    if (
      /\bpush:\s*\n/.test(publishingWorkflow.content) &&
      !publishingWorkflow.content.includes('workflow_dispatch')
    ) {
      issues.push('manual publish retry')
    }
  }

  return [...new Set(issues)]
}

const directoryEntries = await readdir(projectsDirectory, {
  withFileTypes: true
})

const candidateDirectories = directoryEntries
  .filter(directoryEntry => directoryEntry.isDirectory())
  .map(directoryEntry => join(projectsDirectory, directoryEntry.name))

const gitChecks = await Promise.all(
  candidateDirectories.map(directory => pathExists(join(directory, '.git')))
)

const repositoryDirectories = candidateDirectories.filter((_, index) => gitChecks[index])

repositoryDirectories.sort((first, second) => basename(first).localeCompare(basename(second)))

const repositorySources = await Promise.all(
  repositoryDirectories.map(async repositoryDirectory => {
    const [workflows, documentedGitHubToken] = await Promise.all([
      readWorkflowFiles(repositoryDirectory),
      getDocumentedGitHubToken(repositoryDirectory)
    ])

    return { repositoryDirectory, workflows, documentedGitHubToken }
  })
)

const auditRows = []
let issueCount = 0

for (const { repositoryDirectory, workflows, documentedGitHubToken } of repositorySources) {
  const releaseFamily = classifyReleaseFamilies(workflows)

  const issues = getChangesetsIssues(workflows, documentedGitHubToken)

  issueCount += issues.length

  auditRows.push({
    repository: basename(repositoryDirectory),
    releaseFamily,
    issues: issues.length === 0 ? 'none' : issues.join(', ')
  })
}

console.log('| Repository | Release family | Missing safeguards |')

console.log('| --- | --- | --- |')

for (const auditRow of auditRows) {
  console.log(
    `| \`${auditRow.repository}\` | ${auditRow.releaseFamily} | ${auditRow.issues} |`
  )
}

if (checkMode && issueCount > 0) {
  console.error(`\nFound ${issueCount} missing Changesets safeguard(s).`)

  process.exitCode = 1
}
