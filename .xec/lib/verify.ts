import { devNull } from 'node:os'
import { fileURLToPath } from 'node:url'
import { Pipeline, type PipelineRunOptions } from '@xec-sh/ops/pipeline'

const root = fileURLToPath(new URL('../../', import.meta.url))
const minute = 60_000
export interface VerifyOptions {
  ci?: boolean
  level?: string
  dryRun?: boolean
}

interface Check {
  name: string
  command: string
  args: string[]
  timeoutMs: number
}

const node = (name: string, ...args: string[]): Check => ({
  name,
  command: process.execPath,
  args,
  timeoutMs: 3 * minute
})
const pnpm = (name: string, ...args: string[]): Check => ({
  name,
  command: 'pnpm',
  args,
  timeoutMs: 30 * minute
})
const types = node(
  'command-types',
  'node_modules/typescript/bin/tsc',
  '--project',
  '.xec/tsconfig.json',
  '--noEmit'
)
const readmes = node('readme-examples', '--import', 'tsx', 'scripts/check-readme-examples.ts')
const automation = node(
  'automation-tests',
  '--import',
  'tsx',
  '--test',
  '.xec/tests/project.test.ts'
)
// The browser suite serves the output of the same build checked by the route contract.
const website = ['typecheck', 'check', 'build', 'test:browser'].map(script =>
  pnpm(`website-${script.replace(':', '-')}`, '--dir', 'website', 'run', script)
)
const groups = {
  local: [types, readmes, automation],
  quality: [
    types,
    pnpm('dependency-audit', 'run', 'audit:deps'),
    pnpm('workspace-quality', 'exec', 'turbo', 'run', 'lint', 'typecheck')
  ],
  website,
  docs: [
    ...website,
    readmes,
    pnpm('website-snippets', 'run', 'docs:check-snippets'),
    pnpm('example-dependencies', 'exec', 'turbo', 'run', 'build', '--filter=./packages/*'),
    ...['blog-app-example', 'e-commerce-example', 'multi-tenant-saas-example'].map(name =>
      pnpm(name, '--filter', name, 'exec', 'tsc', '--noEmit')
    )
  ],
  tests: [
    automation,
    pnpm('release-tests', 'run', 'test:release'),
    pnpm('workspace-tests', 'run', 'test')
  ]
}

interface VerificationPlan {
  mode: 'ci' | 'local'
  level?: string
  steps: Check[]
}

export function verificationPlan({ ci, level }: VerifyOptions = {}): VerificationPlan {
  if (ci && level !== undefined) throw new Error('--ci and --level are mutually exclusive')
  const mode = ci ? 'ci' : 'local'
  if (level !== undefined && !Object.hasOwn(groups, level))
    throw new Error('Expected --level local, quality, website, docs or tests')
  const steps = ci
    ? [...groups.quality, ...groups.docs, ...groups.tests]
    : groups[(level ?? 'local') as keyof typeof groups]
  return { mode, ...(level === undefined ? {} : { level }), steps }
}

// A child gets the runtime environment it needs, never CI secrets or the runner's npm session.
export function verificationEnvironment(source: NodeJS.ProcessEnv): Record<string, string> {
  const env: Record<string, string> = {
    NPM_CONFIG_USERCONFIG: devNull,
    npm_config_userconfig: devNull,
    COREPACK_ENABLE_NETWORK: '0',
    TURBO_TELEMETRY_DISABLED: '1',
    NO_UPDATE_NOTIFIER: '1'
  }
  for (const name of [
    'PATH',
    'HOME',
    'LANG',
    'LC_ALL',
    'TMPDIR',
    'TEMP',
    'TMP',
    'USERPROFILE',
    'SystemRoot',
    'PATHEXT',
    'CI',
    'GITHUB_ACTIONS',
    'NO_COLOR',
    'NODE_ENV',
    'PNPM_HOME',
    'PLAYWRIGHT_BROWSERS_PATH',
    'VITEST_MAX_WORKERS'
  ]) {
    const value = source[name]
    if (value !== undefined) env[name] = value
  }
  // A local operator may disable service discovery on a shared machine.
  // Live database selection and credentials belong to the multi-db job.
  for (const name of ['TEST_POSTGRES', 'TEST_MYSQL', 'TEST_MSSQL']) {
    if (source[name] === 'false') env[name] = 'false'
  }
  return env
}

export async function verify(
  plan: VerificationPlan,
  options: Pick<PipelineRunOptions, 'execute' | 'signal'> = {}
): Promise<void> {
  const pipeline = Pipeline.create('kysera-verify')
  const env = verificationEnvironment(process.env)
  let previous: string | undefined
  for (const step of plan.steps) {
    pipeline.step(step.name, {
      run: {
        command: step.command,
        args: step.args,
        shell: false,
        cwd: root,
        envMode: 'replace',
        env
      },
      timeout: step.timeoutMs,
      dependsOn: previous ? [previous] : []
    })
    previous = step.name
  }
  const result = await pipeline.run(
    {},
    {
      ...options,
      concurrency: 1,
      onEvent(event) {
        if (event.type === 'step-start') process.stdout.write('[verify] ' + event.step + '\n')
        if (event.type === 'step-output') process[event.stream].write(event.text)
      }
    }
  )
  if (!result.success) {
    const error = result.steps.find(step => !step.success && !step.skipped)
    throw new Error(
      error
        ? `Verification stopped at ${error.name} (exit ${String(error.exitCode)}): ${error.error ?? 'failed'}`
        : 'Kysera verification did not finish'
    )
  }
}
