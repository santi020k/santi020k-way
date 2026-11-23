import { appendFileSync } from 'node:fs'

import { findValidationEvidence } from './lib/ci-evidence.mjs'

const { GITHUB_OUTPUT: output, GITHUB_REPOSITORY: repository, GITHUB_SHA: sha, GITHUB_TOKEN: token } = process.env
let trusted = false

// Any uncertainty keeps release validation on; this lookup never fails the release by itself.
try {
  const evidence = await findValidationEvidence({ repository, sha, token })

  trusted = evidence !== null

  console.log(
    evidence ?
      `Run ${evidence.run} verified ${sha} on main: ${evidence.url}` :
      'No successful main validation was found for this commit; the release validates it again.'
  )
} catch (error) {
  const reason = error instanceof Error ? error.message : 'unknown error'

  console.log(`Could not confirm validation for this commit (${reason}); the release validates it again.`)
}

if (output) appendFileSync(output, `trusted=${trusted}\n`)
