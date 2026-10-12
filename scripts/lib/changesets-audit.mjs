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

const tokenExpression = token => typeof token === 'string' ?
  token.trim().match(/^\$\{\{\s*([^}]+?)\s*\}\}$/u)?.[1]?.trim()
    .replace(/secrets\[['"]([A-Za-z_][A-Za-z0-9_]*)['"]\]/gu, 'secrets.$1')
    .replace(/\s*\|\|\s*/gu, ' || ') :
  undefined

const isModernAction = step => {
  const major = /^changesets\/action@v(\d+)(?:\.|$)/u.exec(step.uses)?.[1]
  const inputs = mapping(step.with)

  return major !== undefined ?
    Number(major) >= 2 :
    Object.hasOwn(inputs, 'version-script') || Object.hasOwn(inputs, 'publish-script')
}

const hasAutomationToken = (workflow, job, step, documentedToken, modern) => {
  const environment = { ...mapping(workflow.env), ...mapping(job.env), ...mapping(step.env) }
  const inputs = mapping(step.with)
  const token = modern ? inputs['github-token'] ?? '${{ github.token }}' : environment.GITHUB_TOKEN || inputs['github-token']
  const expression = tokenExpression(token)

  // V2 takes the input and refuses a conflicting legacy environment token.
  if (modern && environment.GITHUB_TOKEN && tokenExpression(environment.GITHUB_TOKEN) !== expression) return false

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
  const modern = isModernAction(step)

  if (!hasPullRequestPermission(workflow, job)) issues.push('release PR permission')

  if (!nonempty(inputs[modern ? 'version-script' : 'version'])) issues.push('version command')

  if (!hasAutomationToken(workflow, job, step, documentedToken, modern)) issues.push('documented automation token')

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
