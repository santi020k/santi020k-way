import { parse } from 'yaml'

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const mapping = value => isRecord(value) ? value : {}
const lines = value => typeof value === 'string' ? value.split(/\r?\n/u).map(line => line.trim()).filter(Boolean) : []
const events = ['opened', 'reopened', 'edited', 'synchronize', 'labeled', 'unlabeled']
const types = ['feat', 'fix', 'docs', 'style', 'chore', 'refactor', 'perf', 'test', 'ci', 'build', 'revert']
const unconditional = value => value === undefined || value === true || value === 'true' || value === '${{ true }}'
const blocking = value => value === undefined || value === false || value === 'false'

const limitedPermissions = value => {
  const permissions = mapping(value)

  return permissions['pull-requests'] === 'read' && permissions.statuses === 'write' &&
    Object.entries(permissions).every(([name, access]) => ['pull-requests', 'statuses'].includes(name) || access === 'none')
}

const builtInToken = value => typeof value === 'string' &&
  /^\$\{\{\s*(?:secrets\.GITHUB_TOKEN|github\.token)\s*\}\}$/u.test(value.trim())

const safeStep = (value, environment) => {
  const step = mapping(value)
  const inputs = mapping(step.with)
  const configuredTypes = lines(inputs.types)
  const token = { ...environment, ...mapping(step.env) }.GITHUB_TOKEN

  return typeof step.uses === 'string' && /^amannn\/action-semantic-pull-request@\S+$/u.test(step.uses) &&
    !Object.hasOwn(step, 'run') && unconditional(step.if) && blocking(step['continue-on-error']) &&
    builtInToken(token) &&
    types.every(type => configuredTypes.includes(type)) && configuredTypes.every(type => types.includes(type)) &&
    blocking(inputs.requireScope) && inputs.subjectPattern === '^[a-z].*$' &&
    lines(inputs.ignoreLabels).includes('autorelease: pending')
}

export const isTitleWorkflowReady = content => {
  let workflow

  try {
    workflow = mapping(parse(content, { maxAliasCount: 100 }))
  } catch {
    return false
  }

  const target = mapping(mapping(workflow.on).pull_request_target)
  const triggers = target.types

  if (!Array.isArray(triggers) || !events.every(event => triggers.includes(event)) ||
    Object.keys(target).some(key => key !== 'types')) return false

  const jobs = Object.values(mapping(workflow.jobs))

  return jobs.length > 0 && jobs.every(value => {
    const job = mapping(value)
    const environment = { ...mapping(workflow.env), ...mapping(job.env) }

    return unconditional(job.if) && blocking(job['continue-on-error']) &&
      limitedPermissions(job.permissions ?? workflow.permissions) &&
      !Object.hasOwn(job, 'container') && !Object.hasOwn(job, 'services') &&
      Array.isArray(job.steps) && job.steps.length > 0 && job.steps.every(step => safeStep(step, environment))
  })
}
