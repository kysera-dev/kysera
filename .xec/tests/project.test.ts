import assert from 'node:assert/strict'
import { test } from 'node:test'
import { devNull } from 'node:os'
import { Command } from 'commander'
import { command as registerRelease } from '../commands/release.ts'
import { command as registerVerify } from '../commands/verify.ts'
import { verificationEnvironment, verificationPlan, verify } from '../lib/verify.ts'

test('local checks are offline, CI combines the same gates as individual jobs', () => {
  const local = verificationPlan()
  assert.equal(local.mode, 'local')
  assert.deepEqual(
    local.steps.map(step => step.name),
    ['command-types', 'readme-examples', 'automation-tests']
  )
  assert.ok(
    local.steps.every(
      step => (step.native || step.command === process.execPath) && step.timeoutMs > 0
    )
  )
  const ci = verificationPlan({ ci: true })
  assert.equal(ci.mode, 'ci')
  assert.deepEqual(
    ci.steps,
    ['quality', 'docs', 'tests'].flatMap(level => verificationPlan({ level }).steps)
  )
  assert.equal(new Set(ci.steps.map(step => step.name)).size, ci.steps.length)
  assert.throws(() => verificationPlan({ ci: true, level: 'local' }))
  for (const level of ['', 'unknown', '__proto__', 'constructor'])
    assert.throws(() => verificationPlan({ level }))
})

test('real Xec pipeline receives direct argv and stops on the first failing gate', async () => {
  const plan = verificationPlan({ ci: true })
  const seen: string[] = []
  await assert.rejects(
    verify(plan, {
      request: async () => new Response('', { status: 503 }),
      execute: async command => {
        assert.equal(command.shell, false)
        assert.equal(command.envMode, 'replace')
        assert.deepEqual(command.args, plan.steps[seen.length]?.args)
        seen.push(command.command)
        return { exitCode: 0, stdout: '', stderr: '' }
      }
    }),
    /dependency-audit.*503/
  )
  assert.deepEqual(seen, [process.execPath])
})

test('website verification checks the generated site before launching Chromium', async () => {
  const site = verificationPlan({ level: 'website' })
  const docs = verificationPlan({ level: 'docs' })
  const scripts = ['typecheck', 'check', 'build', 'test:browser']
  assert.deepEqual(
    site.steps.filter(step => !step.native).map(step => [step.command, ...step.args]),
    scripts.map(script => ['pnpm', '--dir', 'website', 'run', script])
  )
  assert.deepEqual(
    site.steps.map(step => step.name),
    [
      'website-typecheck',
      'website-check',
      'website-build',
      'website-routes',
      'website-test-browser'
    ]
  )
  assert.deepEqual(docs.steps.slice(0, site.steps.length), site.steps)
  const seen: string[] = []
  await assert.rejects(
    verify(site, {
      execute: async command => {
        assert.equal(command.shell, false)
        assert.equal(command.envMode, 'replace')
        const script = command.args?.at(-1)
        assert.ok(script)
        seen.push(script)
        return { exitCode: script === 'build' ? 1 : 0, stdout: '', stderr: '' }
      }
    }),
    /website-build/
  )
  assert.deepEqual(seen, ['typecheck', 'check', 'build'])
})

test('verification honors database discovery opt-outs without importing live database settings', () => {
  const flags = { TEST_POSTGRES: 'false', TEST_MYSQL: 'false', TEST_MSSQL: 'false' }
  const disabled = verificationEnvironment(flags)
  for (const name of Object.keys(flags)) assert.equal(disabled[name], 'false')
  const normal = verificationEnvironment({
    TEST_POSTGRES: 'true',
    TEST_MYSQL: '1',
    TEST_MSSQL: '',
    POSTGRES_PASSWORD: 'protected',
    MYSQL_HOST: 'internal'
  })
  assert.deepEqual(normal, verificationEnvironment({}))
})

test('verification children never inherit the CI session or credentials', () => {
  const env = verificationEnvironment({
    PATH: '/bin',
    CI: 'true',
    PLAYWRIGHT_BROWSERS_PATH: '/browser-cache',
    NPM_CONFIG_USERCONFIG: '/private/auth.ini',
    npm_config_userconfig: '/private/auth.ini',
    OMNITRON_REGISTRY_READ_PASSWORD: 'protected',
    NPM_TOKEN: 'protected',
    NODE_AUTH_TOKEN: 'protected',
    GITHUB_TOKEN: 'protected',
    GH_TOKEN: 'protected',
    NODE_OPTIONS: 'protected',
    PNPM_CONFIG_HOME: '/private'
  })
  assert.equal(env['PATH'], '/bin')
  assert.equal(env['PLAYWRIGHT_BROWSERS_PATH'], '/browser-cache')
  assert.equal(env['NPM_CONFIG_USERCONFIG'], devNull)
  assert.equal(env['npm_config_userconfig'], devNull)
  assert.doesNotMatch(JSON.stringify(env), /private|protected/)
})

test('the public commands reject extra positionals and bypass options', async () => {
  for (const args of [
    ['release', '0.10.4', '--skip-tests'],
    ['release', '0.10.4', '--force'],
    ['release', '0.10.4', '--registry-only'],
    ['release', '0.10.4', '--ship', '--skip-github'],
    ['release', '0.10.4', '--ship', '--prepare'],
    ['release', '0.10.4', '--skip-build'],
    ['release', '0.10.4', '--resume-from', '.', '--resume-from', 'elsewhere'],
    ['release', '0.10.4', 'extra'],
    ['verify', 'extra'],
    ['verify', '--level', 'quality', '--level', 'local'],
    ['verify', '--level', 'all']
  ]) {
    const program = new Command().exitOverride().configureOutput({ writeErr: () => {} })
    registerRelease(program)
    registerVerify(program)
    await assert.rejects(program.parseAsync(args, { from: 'user' }))
  }
})

test('a cancelled pipeline cannot start another check', async () => {
  const controller = new AbortController()
  let calls = 0
  await assert.rejects(
    verify(verificationPlan(), {
      signal: controller.signal,
      execute: async () => {
        calls++
        controller.abort()
        return { exitCode: 0, stdout: '', stderr: '' }
      }
    })
  )
  assert.equal(calls, 1)
})

test('snippet exclusions affect just one closed TypeScript block and can be audited', async () => {
  const { extractSnippets } = await import('../lib/docs.ts')
  const path = 'example.md'
  const census = { docPath: path, checked: 0, skipped: 0, failed: 0 }
  const skip = '<!-- doc-snippet: skip -->'
  const code = '```ts\nlet answer = 42\n```'
  const excluded: Parameters<typeof extractSnippets>[3] = []
  const accepted = extractSnippets([skip, '', code, code].join('\n'), path, census, excluded)
  assert.equal(accepted.length, 1)
  assert.equal(accepted[0]?.fenceLine, 6)
  assert.equal(excluded[0]?.fenceLine, 3)
  assert.deepEqual(census, { docPath: path, checked: 1, skipped: 1, failed: 0 })
  for (const input of [skip, skip + '\ntext', skip + '\n```bash\nls\n```', '```ts\nlet open']) {
    assert.throws(() => extractSnippets(input, path, census, []), /example\.md/)
  }
})
