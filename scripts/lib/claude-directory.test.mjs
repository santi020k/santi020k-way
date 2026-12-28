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
