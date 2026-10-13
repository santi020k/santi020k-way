import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { build } from 'esbuild'

import { validatePluginListing } from './lib/plugin-listing.mjs'

const root = new URL('../', import.meta.url)

const pkg = JSON.parse(
  await readFile(new URL('packages/way/package.json', root), 'utf8')
)

const catalog = JSON.parse(
  await readFile(new URL('packages/way/dist/data/catalog.json', root), 'utf8')
)

const interfaceMetadata = JSON.parse(await readFile(new URL('packages/plugin/listing.json', root), 'utf8'))
const reviewCases = JSON.parse(await readFile(new URL('packages/plugin/review-cases.json', root), 'utf8'))

validatePluginListing(interfaceMetadata, reviewCases)

const output = new URL('packages/plugin/dist/', root)

const json = async (url, value) => {
  await mkdir(new URL('./', url), { recursive: true })

  await writeFile(url, `${JSON.stringify(value, null, 2)}\n`)
}

await rm(output, { recursive: true, force: true })

for (const edition of ['codex', 'claude', 'codex-remote', 'claude-remote']) {
  const host = edition.startsWith('claude') ? 'claude' : 'codex'
  const remote = edition.endsWith('-remote')
  const marketplace = new URL(`${edition}/`, output)
  const plugin = new URL('santi020k-way/', marketplace)

  await mkdir(new URL(remote ? 'assets/' : 'runtime/data/', plugin), { recursive: true })

  const metadata = {
    name: 'santi020k-way',
    version: pkg.version,
    description: pkg.description,
    author: pkg.author,
    homepage: pkg.homepage,
    repository: pkg.repository.url.replace(/^git\+/u, '').replace(/\.git$/u, ''),
    license: 'MIT'
  }

  const submissionMetadata = remote ?
    {
      review: { ['test_cases']: reviewCases, commerce: false },
      publication: {
        ['release_notes']: `Way ${pkg.version}: read-only catalog search and retrieval with source provenance, ` +
          'plus build, review, and release skills.'
      }
    } :
    {}

  await json(new URL('plugin.json', plugin), {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    ...metadata,
    skills: './skills/',
    extensions: { 'com.openai': { interface: interfaceMetadata, ...submissionMetadata } }
  })

  await json(new URL('mcp.json', plugin), {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
    mcpServers: {
      'santi020k-way': {
        ...(remote ?
          {
            type: 'streamable-http',
            url: 'https://way.santi020k.com/mcp',
            extensions: { 'com.openai': { auth: { type: 'none' } } }
          } :
          {
            type: 'stdio',
            command: 'node',
            args: ['./runtime/cli.mjs', 'mcp'],
            cwd: './'
          })
      }
    }
  })

  const localLaunch = host === 'claude' ?
    { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/runtime/cli.mjs', 'mcp'] } :
    { command: 'node', args: ['runtime/cli.mjs', 'mcp'], cwd: './' }

  const remoteLaunch = {
    type: host === 'claude' ? 'http' : 'streamable-http',
    url: 'https://way.santi020k.com/mcp'
  }

  const launch = remote ? remoteLaunch : localLaunch

  await json(new URL('.mcp.json', plugin), {
    mcpServers: { 'santi020k-way': launch }
  })

  await json(
    new URL(
      host === 'claude' ?
        '.claude-plugin/plugin.json' :
        '.codex-plugin/plugin.json', plugin
    ), {
      ...metadata,
      skills: './skills/',
      mcpServers: './.mcp.json',
      ...(host === 'codex' ?
        { interface: interfaceMetadata, extensions: { 'com.openai': submissionMetadata } } :
        {})
    }
  )

  if (host === 'claude')
    await json(new URL('.claude-plugin/marketplace.json', marketplace), {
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
    })
  else
    await json(new URL('.agents/plugins/marketplace.json', marketplace), {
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

  for (const skill of await readdir(new URL('skills/', root))) {
    const folder = new URL(`skills/${skill}/`, plugin)

    await mkdir(new URL('references/', folder), { recursive: true })

    await cp(
      new URL(`skills/${skill}/SKILL.md`, root), new URL('SKILL.md', folder)
    )

    for (const entry of catalog.entries)
      await writeFile(
        new URL(`references/${entry.id}.md`, folder), entry.content
      )
  }

  await mkdir(new URL('assets/', plugin), { recursive: true })

  await cp(new URL('apps/website/public/favicon.svg', root), new URL('assets/way.svg', plugin))

  await cp(new URL('packages/plugin/README.md', root), new URL('README.md', plugin))

  await cp(new URL('LICENSE', root), new URL('LICENSE', plugin))

  if (remote) continue

  await cp(
    new URL('packages/way/dist/data/catalog.json', root), new URL('runtime/data/catalog.json', plugin)
  )

  await build({
    entryPoints: [fileURLToPath(new URL('packages/way/src/cli.ts', root))],
    outfile: fileURLToPath(new URL('runtime/cli.mjs', plugin)),
    bundle: true,
    platform: 'node',
    target: 'node22.22.3',
    format: 'esm',
    banner: {
      js: 'import { createRequire as wayCreateRequire } from \'node:module\'; const require = wayCreateRequire(import.meta.url);'
    }
  })
}

// One repository root can be discovered by both native hosts.
const combined = new URL('marketplace/', output)

for (const host of ['codex', 'claude']) {
  await cp(new URL(`${host}/santi020k-way/`, output), new URL(`${host}/santi020k-way/`, combined), { recursive: true })

  const path = host === 'codex' ? '.agents/plugins/marketplace.json' : '.claude-plugin/marketplace.json'
  const manifest = JSON.parse(await readFile(new URL(`${host}/${path}`, output), 'utf8'))

  manifest.plugins[0].source = host === 'codex' ?
    { source: 'local', path: './codex/santi020k-way' } :
    './claude/santi020k-way'

  await json(new URL(path, combined), manifest)
}

await cp(new URL('packages/plugin/README.md', root), new URL('README.md', combined))
