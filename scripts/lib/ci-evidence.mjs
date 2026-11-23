const workflowFile = 'deploy-website.yml'
const gateJob = 'validate / check'
const api = 'https://api.github.com'
const isRecord = value => typeof value === 'object' && value !== null

/** Every push to main validates through the deployment workflow's reusable check. */
export const isMainPushRun = (run, sha) => isRecord(run) &&
  Number.isSafeInteger(run.id) &&
  run.head_sha === sha &&
  run.path === `.github/workflows/${workflowFile}` &&
  run.event === 'push' &&
  run.head_branch === 'main'

/** The aggregate succeeds only when full verification and planning both succeeded. */
export const isPassedGate = (job, sha) => isRecord(job) &&
  job.name === gateJob &&
  job.head_sha === sha &&
  job.status === 'completed' &&
  job.conclusion === 'success'

export const findValidationEvidence = async ({ repository, sha, token, request = fetch }) => {
  if (!/^[\w.-]+\/[\w.-]+$/u.test(repository ?? '') || !/^[0-9a-f]{40}$/u.test(sha ?? '') || !token) return null

  const read = async path => {
    const response = await request(`${api}/repos/${repository}/actions/${path}`, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28'
      }
    })

    if (!response.ok) throw new Error(`GitHub returned ${response.status} for ${path.split('?')[0]}`)

    return response.json()
  }

  const runs = await read(`workflows/${workflowFile}/runs?head_sha=${sha}&event=push&branch=main&per_page=100`)

  for (const run of Array.isArray(runs?.workflow_runs) ? runs.workflow_runs : []) {
    if (!isMainPushRun(run, sha)) continue

    const jobs = await read(`runs/${run.id}/jobs?filter=latest&per_page=100`)
    const gate = (Array.isArray(jobs?.jobs) ? jobs.jobs : []).find(job => isPassedGate(job, sha))

    if (gate) return { run: run.id, url: typeof gate.html_url === 'string' ? gate.html_url : '' }
  }

  return null
}
