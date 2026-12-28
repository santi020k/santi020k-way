import { access, readdir, readFile, realpath } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const projectsDirectory = resolve(projectDirectory, '..')
const checkMode = process.argv.includes('--check')
const excludedRepositories = new Set(['lumen-production-cleanup'])
const licenseReviewExceptions = new Set(['extensions'])
const marketplacePackageNames = new Set(['santi020k-theme'])

// Match the source boundaries used by the repository's package-policy audit.
const ignoredPackageDirectories = new Set([
  '.git',
  '.next',
  '.turbo',
  'build',
  'dist',
  'fixtures',
  'node_modules'
])

const pathExists = async filePath => {
  try {
    await access(filePath)

    return true
  } catch {
    return false
  }
}

const readJson = async filePath => JSON.parse(await readFile(filePath, 'utf8'))

const directoryEntries = await readdir(projectsDirectory, {
  withFileTypes: true
})

const candidateRepositories = directoryEntries
  .filter(entry => entry.isDirectory() && !excludedRepositories.has(entry.name))
  .map(entry => join(projectsDirectory, entry.name))

const canonicalGitPaths = await Promise.all(
  candidateRepositories.map(async repository => {
    const gitPath = join(repository, '.git')

    return (await pathExists(gitPath)) ? realpath(gitPath) : undefined
  })
)

const repositories = []
const seenGitDirectories = new Set()

for (const [index, repository] of candidateRepositories.entries()) {
  const canonicalGitPath = canonicalGitPaths[index]

  if (canonicalGitPath === undefined) continue

  if (seenGitDirectories.has(canonicalGitPath)) continue

  seenGitDirectories.add(canonicalGitPath)

  repositories.push(repository)
}

repositories.sort((left, right) => basename(left).localeCompare(basename(right)))

let issueCount = 0

console.log('| Repository | README | Root package | License |')

console.log('| --- | --- | --- | --- |')

const readOptionalFile = async filePath =>
  (await pathExists(filePath)) ? readFile(filePath, 'utf8') : undefined

const readOptionalJson = async filePath =>
  (await pathExists(filePath)) ? readJson(filePath) : undefined

const repositorySources = await Promise.all(
  repositories.map(async repository => {
    const licensePaths = ['LICENSE', 'LICENSE.md'].map(file => join(repository, file))

    const [readme, manifest, licenseChecks] = await Promise.all([
      readOptionalFile(join(repository, 'README.md')),
      readOptionalJson(join(repository, 'package.json')),
      Promise.all(licensePaths.map(pathExists))
    ])

    return { repository, readme, manifest, hasLicense: licenseChecks.some(Boolean) }
  })
)

for (const { repository, readme, manifest, hasLicense } of repositorySources) {
  const issues = []
  let readmeStatus

  if (readme === undefined) {
    readmeStatus = 'missing'

    issues.push('README')
  } else {
    const readmeIssues = []

    if (
      !/^#\s+\S/m.test(readme) &&
      !/<h1(?:\s[^>]*)?>.*<\/h1>/is.test(readme)
    ) {
      readmeIssues.push('H1')
    }

    if (
      !/^#{2,3}\s+(?:[^\n]*\s)?(?:License|Source availability)\s*$/im.test(
        readme
      )
    ) {
      readmeIssues.push('license section')
    }

    readmeStatus =
      readmeIssues.length === 0 ? 'ready' : `missing ${readmeIssues.join(', ')}`

    issues.push(...readmeIssues.map(issue => `README ${issue}`))
  }

  let packageStatus = 'not applicable'

  if (manifest !== undefined) {
    const packageIssues = []

    if (typeof manifest.private !== 'boolean')
      packageIssues.push('explicit private')

    if (!manifest.description) packageIssues.push('description')

    if (
      !manifest.license &&
      !licenseReviewExceptions.has(basename(repository))
    ) {
      packageIssues.push('license')
    }

    packageStatus =
      packageIssues.length === 0 ?
        'ready' :
        `missing ${packageIssues.join(', ')}`

    issues.push(...packageIssues.map(issue => `package ${issue}`))
  }

  const licenseException = licenseReviewExceptions.has(basename(repository))
  let licenseStatus = 'missing or owner decision required'

  if (hasLicense) licenseStatus = 'present'
  else if (licenseException) licenseStatus = 'upstream has no root license'

  if (!hasLicense && !licenseException) issues.push('license file')

  issueCount += issues.length

  console.log(
    `| \`${basename(repository)}\` | ${readmeStatus} | ${packageStatus} | ${licenseStatus} |`
  )
}

const collectPackageManifests = async directory => {
  if (!(await pathExists(directory))) return []

  const entries = await readdir(directory, { withFileTypes: true })

  const nestedManifests = await Promise.all(entries.map(entry => {
    const entryPath = join(directory, entry.name)

    if (entry.isDirectory()) {
      return ignoredPackageDirectories.has(entry.name) ?
        [] :
        collectPackageManifests(entryPath)
    }

    return entry.isFile() && entry.name === 'package.json' ? [entryPath] : []
  }))

  return nestedManifests.flat()
}

console.log('\n| npm package | Metadata |')

console.log('| --- | --- |')

const readPackageManifests = async repository => {
  const packageManifests = await collectPackageManifests(
    join(repository, 'packages')
  )

  return Promise.all(
    packageManifests.sort().map(async manifestPath => ({
      manifestPath,
      manifest: await readJson(manifestPath)
    }))
  )
}

const repositoryPackages = await Promise.all(repositories.map(readPackageManifests))

for (const packages of repositoryPackages) {
  for (const { manifestPath, manifest } of packages) {
    if (!manifest.name || manifest.private === true) continue

    if (marketplacePackageNames.has(manifest.name)) {
      console.log(`| \`${manifest.name}\` | marketplace manifest |`)

      continue
    }

    const missingFields = []

    if (!manifest.description) missingFields.push('description')

    if (!manifest.license) missingFields.push('license')

    if (!manifest.repository) missingFields.push('repository')

    if (!manifest.homepage) missingFields.push('homepage')

    if (!manifest.bugs) missingFields.push('bugs')

    if (!Array.isArray(manifest.files)) missingFields.push('files')

    if (
      manifest.name.startsWith('@') &&
      manifest.publishConfig?.access !== 'public'
    ) {
      missingFields.push('public access')
    }

    issueCount += missingFields.length

    const manifestLocation = relative(projectsDirectory, manifestPath)

    console.log(
      `| \`${manifest.name}\` | ${
        missingFields.length === 0 ?
          `ready (${manifestLocation})` :
          `missing ${missingFields.join(', ')}`
      } |`
    )
  }
}

if (checkMode && issueCount > 0) {
  console.error(`\nFound ${issueCount} repository presentation issue(s).`)

  process.exitCode = 1
}
