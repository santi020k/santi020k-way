import { readFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

// A reminder at the shell boundary, in addition to the checked-in package guards.
// Limit it to the workspace containing this Way checkout.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const event = JSON.parse(readFileSync(0, 'utf8'))
const cwd = resolve(event.cwd ?? process.cwd())
const command = event.tool_input?.command ?? event.tool_input?.cmd

if ((cwd === root || cwd.startsWith(root + sep)) && typeof command === 'string') {
  const unsafe = command.split(/(?:&&|\|\||[;|\n])/u).some(part => {
    const words = part.replaceAll(/["']/gu, '').trim()

    if (/^(?:echo|printf|rg|grep|cat|git (?:log|show|diff))\s/u.test(words)) return false

    if (/\bgit\b.*\s--no-verify\b/u.test(words)) return true

    if (/(?:^|\s)--dry-run(?:\s|$)/u.test(words)) return false

    const worker = /\bwrangler\s+(?:(?:pages |versions )?deploy\b|versions upload\b|.*\s--remote\b)/u
    const publish = /\b(?:npm|pnpm|yarn|cargo|ovsx|vsce)\s+publish\b/u
    const quality = /\bquality\s+(?:release publish|deploy run)\b/u

    return worker.test(words) || publish.test(words) || quality.test(words)
  })

  if (unsafe) {
    const decision = JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: 'Use the approved project workflow. Keep checks enabled.'
      }
    })

    process.stdout.write(`${decision}\n`)
  }
}
