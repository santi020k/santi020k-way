import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)

const pkg = JSON.parse(
  await readFile(new URL('packages/way/package.json', root), 'utf8')
)

const catalog = JSON.parse(
  await readFile(new URL('packages/way/dist/data/catalog.json', root), 'utf8')
)

const output = new URL('packages/plugin/dist/', root)

const json = async (url, value) => {
  await mkdir(new URL('./', url), { recursive: true })

  await writeFile(url, `${JSON.stringify(value, null, 2)}\n`)
}

const writeMarketplace = (host, marketplace) => host === 'claude' ?
  json(new URL('.claude-plugin/marketplace.json', marketplace), {
    name: 'santi020k-way',
    owner: pkg.author,
    metadata: { description: pkg.description },
    plugins: [
      {
        name: 'santi020k-way',
        source: './santi020k-way',
        description: pkg.description
      }
    ]
  }) :
  json(new URL('.agents/plugins/marketplace.json', marketplace), {
    name: 'santi020k-way',
    interface: { displayName: 'The santi020k Way' },
    plugins: [
      {
        name: 'santi020k-way',
        source: { source: 'local', path: './santi020k-way' },
        policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
        category: 'Developer Tools'
      }
    ]
  })

const copySkill = async (skill, plugin) => {
  const folder = new URL(`skills/${skill}/`, plugin)
  const source = new URL(`skills/${skill}/`, root)

  await cp(source, folder, { recursive: true })

  // Skills that cite the standards carry their own copy, so they work without this repository.
  if (!(await readFile(new URL('SKILL.md', source), 'utf8')).includes('](references/')) return

  await mkdir(new URL('references/', folder), { recursive: true })

  await Promise.all(catalog.entries.map(entry => writeFile(
    new URL(`references/${entry.id}.md`, folder), entry.content
  )))
}

await rm(output, { recursive: true, force: true })

const skills = await readdir(new URL('skills/', root))

const buildHost = async host => {
  const marketplace = new URL(`${host}/`, output)
  const plugin = new URL('santi020k-way/', marketplace)

  const metadata = {
    name: 'santi020k-way',
    version: pkg.version,
    description: pkg.description,
    author: pkg.author,
    homepage: pkg.homepage,
    license: 'MIT'
  }

  await json(new URL('plugin.json', plugin), {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    ...metadata
  })

  await json(
    new URL(
      host === 'claude' ?
        '.claude-plugin/plugin.json' :
        '.codex-plugin/plugin.json', plugin
    ), {
      ...metadata,
      skills: './skills/',
      ...(host === 'codex' ?
        { interface: {
          displayName: 'The santi020k Way',
          shortDescription: 'Shared engineering standards',
          longDescription: pkg.description,
          developerName: 'Santiago Molina',
          category: 'Developer Tools',
          capabilities: ['Read engineering standards', 'Apply reusable workflows'],
          websiteURL: pkg.homepage,
          brandColor: '#6B469E',
          composerIcon: './assets/icon.png',
          logo: './assets/icon.png',
          defaultPrompt: ['Use the santi020k Way to review this repository and recommend applicable standards.']
        } } :
        {})
    }
  )

  await writeMarketplace(host, marketplace)

  await Promise.all(skills.map(skill => copySkill(skill, plugin)))

  if (host === 'claude') await cp(new URL('agents/', root), new URL('agents/', plugin), { recursive: true })

  const readme = await readFile(new URL('packages/plugin/README.md', root), 'utf8')

  await writeFile(new URL('README.md', plugin), readme.replaceAll('{{version}}', pkg.version))
  await cp(new URL('packages/plugin/icon.png', root), new URL('assets/icon.png', plugin))
  await cp(new URL('LICENSE', root), new URL('LICENSE', plugin))
}

await Promise.all(['codex', 'claude'].map(buildHost))
