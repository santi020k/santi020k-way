const lines = (...rows) => `${rows.join('\n')}\n`

const base = ['way-build', 'way-review', 'merge-into-release']

const editorconfig = lines(
  'root = true',
  '',
  '[*]',
  'charset = utf-8',
  'end_of_line = lf',
  'indent_size = 2',
  'indent_style = space',
  'insert_final_newline = true',
  'trim_trailing_whitespace = true',
  '',
  '[*.md]',
  'trim_trailing_whitespace = false'
)

const quality = kind => lines(
  `# Quality configuration for this ${kind}. Docs: https://way.santi020k.com/start/`,
  '# Keep build order, deployment targets and release gates here, not in the shared preset.',
  'version: 1',
  'extends: "@santi020k/way"',
  '# Enable automatic checks once the project scripts exist:',
  '# profile: recommended'
)

const workRules = [
  '- Read README.md and nearby instructions before changing files. Repository conventions win over Way defaults.',
  '- Use the package manager selected by the lockfile. Prefer the installed stack over new dependencies.',
  '- Treat every lint warning and type diagnostic as work. Never hide them with suppressions or `--quiet`.'
]

const baseChecks = '- Lint with `--max-warnings=0`, type-check, test and build with the project scripts.'
const reportChecks = '- Report each check you could not run, with the exact command and output.'

export const starters = {
  library: {
    skills: [...base, 'way-release', 'release-project'],
    agents: [
      '# Library guide',
      '',
      'This repository publishes a reusable package. Consumers depend on its public API,',
      'so stability and a small install footprint come first.',
      '',
      '## Working rules',
      '',
      ...workRules,
      '- Treat exports, types, defaults, peer ranges and supported runtimes as public API.',
      '- Use way-build for changes and add a test that goes through the public entry point.',
      '- Keep runtime dependencies minimal and justify each one in the pull request.',
      '- Update README examples whenever usage changes.',
      '',
      '## Checks before handoff',
      '',
      baseChecks,
      '- Run `npm pack --dry-run` and confirm the file list holds only what consumers need.',
      reportChecks,
      '',
      '## Releases',
      '',
      '- Record user-facing changes with a changeset. Breaking changes need a major version and migration notes.',
      '- Use release-project to check readiness and way-release for release policy.',
      '- Ask before publishing to npm, pushing tags or creating releases.'
    ],
    claude: [
      '- Before changing an exported symbol, search for its uses and state the public API impact in your plan.',
      '- Keep one behavior per commit, together with its test.',
      '- Never run `npm publish`, `changeset publish` or `git push --tags` without explicit approval.'
    ],
    files: {
      '.changeset/config.json': `${JSON.stringify({
        $schema: 'https://unpkg.com/@changesets/config@3.1.1/schema.json',
        changelog: '@changesets/cli/changelog',
        commit: false,
        fixed: [],
        linked: [],
        access: 'public',
        baseBranch: 'main',
        updateInternalDependencies: 'patch',
        ignore: []
      }, null, 2)}\n`,
      '.gitignore': lines('node_modules/', 'dist/', 'coverage/', '*.tgz')
    },
    next: 'Install Changesets with `pnpm add -D @changesets/cli`, then record each change with `pnpm changeset`.'
  },
  website: {
    skills: [...base, 'check-the-app', 'polish-design', 'bilingual-copy', 'release-project'],
    agents: [
      '# Website guide',
      '',
      'This repository is a website. Visitors judge it by speed, accessibility and content',
      'that renders correctly on every screen.',
      '',
      '## Working rules',
      '',
      ...workRules,
      '- Use way-build for changes and polish-design for visual work. Keep the existing branding and design tokens.',
      '- Meet WCAG 2.2 AA: semantic HTML, visible focus, keyboard access and text alternatives.',
      '- Respect reduced motion and every supported color theme.',
      '- Keep pages usable without client JavaScript where the framework allows it. Add no tracking without approval.',
      '- For localized copy, use bilingual-copy and keep every locale complete.',
      '',
      '## Checks before handoff',
      '',
      baseChecks,
      '- Use check-the-app on the built site. Compare desktop and phone captures before and after the change.',
      '- Run the browser and accessibility tests when the project has them.',
      reportChecks,
      '',
      '## Deployment',
      '',
      '- Deployment is continuous, so merged work may go live. Keep the main branch releasable.',
      '- Ask before deploying manually, changing DNS or editing production settings.'
    ],
    claude: [
      '- For UI work, name the before and after captures you compared at desktop and phone widths.',
      '- Check the longest translation and every theme before calling a screen done.',
      '- Never deploy, purge caches or change production configuration without explicit approval.'
    ],
    files: {
      '.gitignore': lines('node_modules/', 'dist/', '.astro/', '.wrangler/', 'test-results/', 'playwright-report/', '.env*', '!.env.example')
    },
    next: 'Ask your agent to run check-the-app at desktop and phone sizes to record a visual baseline.'
  },
  service: {
    skills: [...base, 'cloudflare-worker-d1', 'check-the-app', 'release-project'],
    agents: [
      '# Service guide',
      '',
      'This repository runs a backend service. Correct data and stable contracts matter',
      'more than the speed of a change.',
      '',
      '## Working rules',
      '',
      ...workRules,
      '- Treat request and response shapes, status codes and stored data as contracts. Version breaking changes.',
      '- Use way-build for changes and test the success, validation and failure paths.',
      '- Write migrations forward-only and safe to rerun. Never edit a migration that has been applied.',
      '- For Cloudflare Workers and D1, use cloudflare-worker-d1 with local bindings.',
      '- Keep secrets in ignored local files such as `.dev.vars`. Never commit or print credentials.',
      '',
      '## Checks before handoff',
      '',
      baseChecks,
      '- Apply migrations to a local database and exercise the changed endpoints.',
      '- Log errors without leaking personal data or secrets.',
      reportChecks,
      '',
      '## Releases and data',
      '',
      '- Use release-project to check deployment readiness. Describe the rollback before deploying.',
      '- Ask before deploying, migrating a remote database or changing live data.'
    ],
    claude: [
      '- Use local fixtures only. Never point commands at production bindings, databases or queues.',
      '- When a change touches stored data, state the migration and its rollback in your plan.',
      '- Do not read `.dev.vars`, `.env` or credential stores. Use only generic local values.'
    ],
    files: {
      '.dev.vars.example': lines('# Local development values. Copy to .dev.vars, which stays ignored.', '# EXAMPLE_API_URL=http://localhost:8787'),
      '.gitignore': lines('node_modules/', 'dist/', 'coverage/', '.wrangler/', '.dev.vars', '.env*', '!.env.example')
    },
    next: 'Copy `.dev.vars.example` to `.dev.vars` and fill in local values only. Never commit the copy.'
  },
  native: {
    skills: [...base, 'ios-simulator-check', 'mac-app-build', 'store-release', 'release-project'],
    agents: [
      '# Native app guide',
      '',
      'This repository ships a native app. Builds reach users through signed releases and',
      'store review, so every version must be reproducible and tested on real targets.',
      '',
      '## Working rules',
      '',
      ...workRules,
      '- Use way-build for changes. Keep platform conventions and the existing architecture.',
      '- Keep signing identities, provisioning profiles and API keys in the keychain or CI secrets, never in the repository.',
      '- Keep the marketing version and build number consistent with the release plan.',
      '- Support Dynamic Type, VoiceOver and reduced motion in new screens.',
      '',
      '## Checks before handoff',
      '',
      '- Build and test the shared scheme or Gradle tasks. Treat compiler warnings as work.',
      '- Use ios-simulator-check on an isolated simulator, or mac-app-build with a separate test profile.',
      '- Never test with a personal device profile or production accounts.',
      reportChecks,
      '',
      '## Releases',
      '',
      '- Native releases are tagged. Use release-project for readiness and store-release before submission.',
      '- Ask before uploading builds, submitting for review or changing store metadata.'
    ],
    claude: [
      '- Create a dedicated simulator or test profile for each session and remove it afterwards.',
      '- Report the device, OS version and build number you checked.',
      '- Never upload builds, submit to a store or change signing settings without explicit approval.'
    ],
    files: {
      '.gitignore': lines('DerivedData/', 'build/', '.build/', 'xcuserdata/', '*.xcuserstate', '*.ipa', '*.dSYM.zip', '.gradle/', 'local.properties')
    },
    next: 'Create a dedicated simulator for agent checks and record its name in AGENTS.md.'
  }
}

export const starterFiles = (type, skills) => {
  const starter = starters[type]
  const names = starter.skills
  const missing = names.filter(name => !skills.includes(name))

  if (missing.length) throw new Error(`Missing packaged skills for ${type}: ${missing.join(', ')}`)

  return {
    names,
    files: {
      'AGENTS.md': lines(...starter.agents, '', `Codex skills for this project are in \`.agents/skills\`: ${names.join(', ')}.`),
      'CLAUDE.md': lines(
        '# Claude Code guide',
        '',
        '@AGENTS.md',
        '',
        '## Claude Code notes',
        '',
        `- Project skills are in \`.claude/skills\`: ${names.join(', ')}.`,
        ...starter.claude
      ),
      'quality.yml': quality(type),
      '.editorconfig': editorconfig,
      ...starter.files
    }
  }
}
