import { parse } from 'yaml'

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const mapping = value => isRecord(value) ? value : {}
const nonempty = value => typeof value === 'string' && value.trim().length > 0

const readWorkflow = workflow => {
  try {
    return mapping(parse(workflow.content, { maxAliasCount: 100 }))
  } catch {
    throw new Error(`Cannot audit invalid workflow YAML: ${workflow.path}`)
  }
}

const changesetsSteps = job => (Array.isArray(job.steps) ? job.steps : []).filter(
  step => isRecord(step) && typeof step.uses === 'string' && step.uses.startsWith('changesets/action@')
)

const hasPullRequestPermission = (workflow, job) => {
  // Declaring job permissions replaces the workflow's entire permission mapping.
  const permissions = job.permissions ?? workflow.permissions

  return permissions === 'write-all' || mapping(permissions)['pull-requests'] === 'write'
}

const hasAutomationToken = (workflow, job, step, documentedToken) => {
  const environment = { ...mapping(workflow.env), ...mapping(job.env), ...mapping(step.env) }
  const token = environment.GITHUB_TOKEN ?? mapping(step.with)['github-token']

  if (typeof token !== 'string') return false

  const expression = token.trim().match(/^\$\{\{\s*([^}]+?)\s*\}\}$/u)?.[1]?.trim().replace(/\s*\|\|\s*/gu, ' || ')
  const fallback = `secrets.${documentedToken ?? 'CHANGESETS_TOKEN'} || github.token`

  return expression === fallback || (!documentedToken && expression === 'github.token')
}

const hasSafeConcurrency = (workflow, job) => {
  const configurations = [workflow.concurrency, job.concurrency].filter(value => value !== undefined)

  return configurations.length > 0 && configurations.every(value => {
    if (nonempty(value)) return true

    const concurrency = mapping(value)

    return nonempty(concurrency.group) &&
      (concurrency['cancel-in-progress'] === undefined || concurrency['cancel-in-progress'] === false)
  })
}

const hasTrigger = (workflow, event) => {
  const triggers = workflow.on

  return triggers === event || (Array.isArray(triggers) && triggers.includes(event)) ||
    Object.hasOwn(mapping(triggers), event)
}

const stepIssues = (workflow, job, step, documentedToken) => {
  const issues = []
  const inputs = mapping(step.with)

  if (!hasPullRequestPermission(workflow, job)) issues.push('release PR permission')

  if (!['version', 'version-script'].some(key => nonempty(inputs[key]))) issues.push('version command')

  if (!hasAutomationToken(workflow, job, step, documentedToken)) issues.push('documented automation token')

  if (['publish', 'publish-script'].some(key => nonempty(inputs[key]))) {
    if (!hasSafeConcurrency(workflow, job)) issues.push('non-cancelling publish concurrency')

    if (hasTrigger(workflow, 'push') && !hasTrigger(workflow, 'workflow_dispatch')) issues.push('manual publish retry')
  }

  return issues
}

export const getChangesetsIssues = (workflows, documentedToken) => {
  const issues = workflows.flatMap(file => {
    const workflow = readWorkflow(file)

    return Object.values(mapping(workflow.jobs)).flatMap(value => {
      const job = mapping(value)

      return changesetsSteps(job).flatMap(step => stepIssues(workflow, job, step, documentedToken))
    })
  })

  return [...new Set(issues)]
}
