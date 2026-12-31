import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { renderDashboard } from './dashboard.mjs'
import { inspectProject } from './diagnostics.mjs'

const usage = 'way doctor [--workspace DIR] [--compare FILE] [--save FILE] [--dashboard FILE] [--json] [--check]'
const stat = path => lstatSync(path, { throwIfNoEntry: false })

const repositories = workspace => {
  if (!workspace) return [process.cwd()]

  const root = resolve(workspace)

  if (!stat(root)?.isDirectory()) throw new Error('Choose a physical workspace directory.')

  const paths = readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules')
    .map(entry => join(root, entry.name))
    .filter(path => {
      const marker = stat(join(path, '.git'))

      return marker?.isDirectory() || marker?.isFile()
    })
    .sort()

  if (!paths.length) throw new Error('No Git repositories found directly inside this workspace.')

  return paths
}

const history = file => {
  const info = stat(file)
  const invalid = new Error('Expected a Way doctor v1 JSON report.')

  if (!info?.isFile() || info.size > 16 * 1024 * 1024) throw invalid

  let data

  try {
    data = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw invalid
  }
  if (data?.schema !== 1 || !Array.isArray(data.projects) || !data.projects.length ||
    typeof data.date !== 'string' || !Number.isFinite(Date.parse(data.date))) throw invalid

  const previous = new Map()

  for (const project of data.projects) {
    if (typeof project?.name !== 'string' || !Array.isArray(project.checks) || previous.has(project.name))
      throw invalid

    const checks = new Map()

    for (const check of project.checks) {
      if (typeof check?.id !== 'string' || checks.has(check.id) ||
        !['pass', 'review', 'skip'].includes(check.status)) throw invalid
      checks.set(check.id, check.status)
    }
    previous.set(project.name, checks)
  }

  return { date: new Date(data.date).toISOString(), previous }
}

const change = (status, before) => {
  if (status === 'review') return before === 'review' ? 'recurring' : 'new'
  if (status === 'pass' && before === 'review') return 'resolved'

  return null
}

function reportFor(paths, skills, baseline) {
  const prior = baseline && history(baseline)
  const summary = { pass: 0, review: 0, skip: 0, recurring: 0, new: 0, resolved: 0 }
  const reviews = new Map()
  const projects = paths.map(path => {
    const name = basename(path)
    const { kind, checks } = inspectProject(path, skills)
    const previous = prior?.previous.get(name)

    prior?.previous.delete(name)

    const findings = checks.map(check => {
      const trend = prior ? change(check.status, previous?.get(check.id)) : null

      summary[check.status]++
      if (trend) summary[trend]++
      if (check.status === 'review') {
        const group = reviews.get(check.id) ?? { id: check.id, label: check.label, count: 0, recurring: 0 }

        group.count++
        if (trend === 'recurring') group.recurring++
        reviews.set(check.id, group)
      }

      return { ...check, trend }
    })

    return { name, kind, checks: findings }
  })

  return {
    schema: 1,
    date: new Date().toISOString(),
    baseline: prior?.date ?? null,
    absent: prior?.previous.size ?? 0,
    summary,
    reviews: [...reviews.values()].sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)),
    projects
  }
}

const printable = value => value.replaceAll(/\p{Cc}|\p{Cf}/gu, '�')

const describe = report => {
  const { summary: counts } = report
  const lines = [`Way doctor · ${report.projects.length} projects · ${counts.pass} passed · ${counts.review} to review · ${counts.skip} skipped`]

  if (report.baseline)
    lines.push(`Since ${report.baseline} · ${counts.resolved} resolved · ${counts.new} new · ${counts.recurring} recurring · ${report.absent} absent projects`)

  if (report.projects.length > 1 && report.reviews.length)
    lines.push('Checks to review by project count', ...report.reviews.map(item => `  ${item.label} · ${item.count}`))

  for (const project of report.projects) {
    lines.push('', `${printable(project.name)} · ${project.kind}`)
    for (const check of project.checks) {
      lines.push(`  [${check.trend ?? check.status}] ${check.label} — ${check.detail}`)
      if (check.status === 'review') lines.push(`    ${check.action}`)
    }
  }

  return lines.join('\n')
}

export function runDoctor(args, skills = join(import.meta.dirname, 'skills')) {
  try {
    const pathOption = { type: 'string' }
    const toggle = { type: 'boolean' }
    const { values } = parseArgs({
      args,
      options: {
        workspace: pathOption, compare: pathOption, save: pathOption, dashboard: pathOption,
        json: toggle, check: toggle, help: toggle
      }
    })

    if (values.help) {
      process.stdout.write(`${usage  }\n`)

      return
    }

    if (Object.values(values).includes('')) throw new Error('Paths must not be empty.')

    const outputs = [values.save, values.dashboard].filter(Boolean).map(path => resolve(path))

    if (new Set(outputs).size !== outputs.length || outputs.some(path => stat(path)))
      throw new Error('Choose distinct, new files for reports. Existing files are never replaced.')

    const report = reportFor(repositories(values.workspace), skills, values.compare)
    const json = JSON.stringify(report, null, 2)
    const options = { mode: 0o600, flag: 'wx' }

    if (values.save) writeFileSync(values.save, `${json}\n`, options)
    if (values.dashboard) writeFileSync(values.dashboard, renderDashboard(report), options)
    process.stdout.write(`${values.json ? json : describe(report)  }\n`)
    if (values.check && report.summary.review) process.exitCode = 1
  } catch (error) {
    process.stderr.write(`${printable(error.message)  }\n${  usage  }\n`)
    process.exitCode = 2
  }
}
