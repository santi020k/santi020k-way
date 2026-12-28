import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = new URL('../../packages/claude-directory/', import.meta.url)
const read = file => readFileSync(new URL(file, root), 'utf8')

test('the Claude directory edition contains only the three standalone skills and listing files', () => {
  const manifest = JSON.parse(read('.claude-plugin/plugin.json'))
  const skills = ['way-build', 'way-release', 'way-review']
  const files = readdirSync(root, { recursive: true, withFileTypes: true })
  const paths = files.filter(file => !file.isDirectory()).map(file => {
    assert.ok(file.isFile())

    return relative(fileURLToPath(root), join(file.parentPath, file.name)).replaceAll('\\', '/')
  })

  assert.equal(manifest.name, 'santi020k-way')
  assert.equal(manifest.skills, './skills/')

  for (const field of ['hooks', 'mcpServers', 'lspServers', 'userConfig']) assert.ok(!(field in manifest))

  assert.deepEqual(paths.sort(), [
    '.claude-plugin/icon.png', '.claude-plugin/plugin.json', 'LICENSE', 'README.md',
    ...skills.map(skill => `skills/${skill}/SKILL.md`)
  ].sort())

  for (const skill of skills) {
    const content = read(`skills/${skill}/SKILL.md`)

    assert.ok(content.startsWith(`---\nname: ${skill}\n`))
    assert.doesNotMatch(content, /\]\((?:\.\/)?references\//u)
  }
})

const skillNames = ['way-build', 'way-release', 'way-review']
const supportLink = '[GitHub Issues](https://github.com/santi020k/santi020k-way/issues)'

const listingTexts = () => [
  ['README.md', read('README.md').replace(supportLink, 'GitHub Issues')],
  ...skillNames.map(skill => [`skills/${skill}`, read(`skills/${skill}/SKILL.md`)])
]

const forbidden = [
  ['code blocks', /```|~~~/u],
  ['inline code', /`/u],
  ['package manager names', /\b(?:pnpm|npm|npx|yarn|bunx?|pip|brew|cargo|corepack|vitest)\b/iu],
  ['install steps', /\binstall/iu],
  ['shell commands', /(?:^|\s)(?:git|gh|node|curl|wget|sudo|claude|cd|ls|cat|echo|export)\s+[\w-]/mu],
  ['command flags', /(?:^|\s)--?[a-z][\w-]*(?:=|\s|$)/mu],
  ['shell prompts', /^\s*[$>%]\s+\S/mu],
  ['configuration or agent file names', /\b(?:agents|claude|contributing|settings|config|package|tsconfig)\.\w+\b/iu],
  ['file names with configuration extensions', /\b[\w-]+\.(?:json|jsonc|toml|ya?ml|md|env|ini|lock|rc|mjs|cjs|ts|tsx|js)\b/iu],
  ['dotfiles', /(?:^|\s)\.[a-z][\w.-]*/mu],
  ['credential examples', /\b(?:sk|ghp|gho|ghs|npm|xox[bp])[_-][a-z\d]{4,}|\b(?:api[_-]?key|token|password|secret)\s*[=:]/iu],
  ['URLs', /\bhttps?:\/\/|\bwww\./iu]
]

test('the Claude directory listing text stays conceptual and command-free', () => {
  for (const [name, text] of listingTexts()) {
    for (const [rule, pattern] of forbidden) assert.doesNotMatch(text, pattern, `${name} contains ${rule}`)
  }

  const readme = read('README.md')

  assert.equal(readme.match(/https?:\/\//gu)?.length, 1, 'README keeps exactly one URL')
  assert.ok(readme.includes(supportLink), 'README keeps the plain markdown support link')
})

test('the Claude directory manifest is version 0.3.1 and keeps URLs to its link fields', () => {
  const manifest = JSON.parse(read('.claude-plugin/plugin.json'))
  const readme = read('README.md')

  assert.equal(manifest.version, '0.3.1')
  assert.ok(readme.includes(`Version ${manifest.version}.`))
  assert.equal(manifest.license, 'MIT')

  const { author, homepage, ...rest } = manifest
  const { url, ...authorRest } = author

  for (const link of [url, homepage]) assert.match(link, /^https:\/\/[\w.-]+$/u)

  const text = JSON.stringify({ ...rest, author: authorRest })

  for (const [rule, pattern] of forbidden) {
    assert.doesNotMatch(text, pattern, `manifest contains ${rule}`)
  }
})

test('the Claude directory keeps its skills, examples, data disclosure, and MIT license', () => {
  const readme = read('README.md')

  for (const skill of skillNames) {
    assert.match(readme, new RegExp(`^\\| ${skill} +\\|`, 'mu'))
    assert.match(read(`skills/${skill}/SKILL.md`), /^description: .+\. Use when .+\.$/mu)
    assert.match(read(`skills/${skill}/SKILL.md`), /\bExample\b/u)
  }

  assert.match(readme, /^## Example prompts$/mu)
  assert.equal(readme.match(/^\d\. "Use way-/gmu)?.length, 3)
  assert.match(readme, /^## Data handling\n\nThe plugin collects, stores, and transmits nothing\./mu)
  assert.match(readme, /^## License\n\nMIT\./mu)
  assert.ok(read('LICENSE').startsWith('MIT License\n'))
})
